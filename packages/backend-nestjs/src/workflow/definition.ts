export class DefinitionError extends Error {}

import { findAction, findApp, findTrigger } from '../apps';
import type { PlannerWindow } from './planner';
import { RETRY_LIMITS } from './retry-policy';
import type { WorkflowNode } from './workflow.types';

export interface ValidatedDefinition extends PlannerWindow {
  trigger: {
    id: string;
    appId: string;
    triggerKey: string;
    credentialId?: string;
    inputs: Record<string, unknown>;
  };
}

const NODE_TYPES = new Set([
  'action',
  'filter',
  'delay',
  'branch',
  'loop',
  'review',
]);
const RETRY_STRATEGIES = new Set(['stop', 'continue', 'retry']);
const RETRY_OPTION_KEYS = new Set([
  'strategy',
  'maxRetries',
  'baseDelayMs',
  'maxDelayMs',
  'multiplier',
]);

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new DefinitionError('definition must be an object');
  }
  return value as Record<string, unknown>;
}

function validateOnError(nodeId: string, value: unknown): void {
  if (value === undefined) return;
  const onError = object(value);
  for (const key of Object.keys(onError)) {
    if (!RETRY_OPTION_KEYS.has(key)) {
      throw new DefinitionError(
        `Node ${nodeId} has an unknown onError option ${key}`,
      );
    }
  }
  if (!RETRY_STRATEGIES.has(String(onError.strategy))) {
    throw new DefinitionError(
      `Node ${nodeId} needs an onError strategy of stop, continue or retry`,
    );
  }
  for (const key of [
    'maxRetries',
    'baseDelayMs',
    'maxDelayMs',
    'multiplier',
  ] as const) {
    const raw = onError[key];
    if (raw === undefined) continue;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      throw new DefinitionError(
        `Node ${nodeId} onError.${key} must be a number`,
      );
    }
    const { min, max } = RETRY_LIMITS[key];
    if (raw < min || raw > max) {
      throw new DefinitionError(
        `Node ${nodeId} onError.${key} must be between ${min} and ${max}`,
      );
    }
  }
  const base = onError.baseDelayMs;
  const cap = onError.maxDelayMs;
  if (typeof base === 'number' && typeof cap === 'number' && cap < base) {
    throw new DefinitionError(
      `Node ${nodeId} onError.maxDelayMs must be at least baseDelayMs`,
    );
  }
}

export function validateDefinition(value: unknown): ValidatedDefinition {
  const definition = object(value);
  const trigger = object(definition.trigger);
  if (
    typeof trigger.id !== 'string' ||
    typeof trigger.appId !== 'string' ||
    typeof trigger.triggerKey !== 'string' ||
    !trigger.id
  ) {
    throw new DefinitionError(
      'definition.trigger needs id, appId and triggerKey',
    );
  }

  if (!Array.isArray(definition.nodes) || !Array.isArray(definition.links)) {
    throw new DefinitionError(
      'definition.nodes and definition.links must be arrays',
    );
  }

  const nodes: WorkflowNode[] = [];
  const ids = new Set<string>([trigger.id]);
  for (const raw of definition.nodes) {
    const node = object(raw);
    if (typeof node.id !== 'string' || !node.id || ids.has(node.id)) {
      throw new DefinitionError('Every node needs a unique id');
    }
    if (typeof node.type !== 'string' || !NODE_TYPES.has(node.type)) {
      throw new DefinitionError(`Unknown node type ${node.type}`);
    }
    if (node.type === 'action') {
      if (
        typeof node.appId !== 'string' ||
        typeof node.actionKey !== 'string'
      ) {
        throw new DefinitionError(
          `Action ${node.id} needs appId and actionKey`,
        );
      }
    }
    validateOnError(node.id, node.onError);
    ids.add(node.id);
    nodes.push(node as unknown as WorkflowNode);
  }

  for (const raw of definition.links) {
    const link = object(raw);
    if (
      typeof link.from !== 'string' ||
      typeof link.to !== 'string' ||
      !ids.has(link.from) ||
      !ids.has(link.to)
    ) {
      throw new DefinitionError('Every link must point at a trigger or a node');
    }
  }

  const validated: ValidatedDefinition = {
    trigger: {
      id: trigger.id,
      appId: trigger.appId,
      triggerKey: trigger.triggerKey,
      credentialId:
        typeof trigger.credentialId === 'string'
          ? trigger.credentialId
          : undefined,
      inputs: object(trigger.inputs ?? {}),
    },
    nodes,
    links: definition.links as ValidatedDefinition['links'],
  };
  assertNoNestedConditions(validated);
  assertDeclaredKeyPaths(validated);
  return validated;
}

function assertNoNestedConditions(definition: ValidatedDefinition): void {
  const byId = new Map(definition.nodes.map((node) => [node.id, node]));
  for (const node of definition.nodes) {
    if (node.type !== 'branch') continue;
    const armEntries = definition.links
      .filter((link) => link.from === node.id && link.fromPath !== undefined)
      .map((link) => link.to);
    const seen = new Set<string>();
    const queue = [...armEntries];
    while (queue.length > 0) {
      const id = queue.shift() as string;
      if (seen.has(id)) continue;
      seen.add(id);
      const current = byId.get(id);
      if (current && (current.type === 'filter' || current.type === 'branch')) {
        throw new DefinitionError(
          `Node ${current.id} is a condition nested inside branch ${node.id}; conditions inside a branch path are not supported`,
        );
      }
      for (const link of definition.links) {
        if (link.from === id) queue.push(link.to);
      }
    }
  }
}

const keyPathExpression = /\{\{\s*([\w.-]+)\s*\}\}/g;

function collectTemplatePaths(value: unknown, into: string[]): void {
  if (typeof value === 'string') {
    for (const match of value.matchAll(keyPathExpression)) into.push(match[1]);
  } else if (Array.isArray(value)) {
    for (const item of value) collectTemplatePaths(item, into);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) collectTemplatePaths(item, into);
  }
}

function conditionPaths(groups: unknown, into: string[]): void {
  if (!Array.isArray(groups)) return;
  for (const group of groups) {
    if (!Array.isArray(group)) continue;
    for (const condition of group as Record<string, unknown>[]) {
      if (typeof condition?.left === 'string') into.push(condition.left);
      collectTemplatePaths(condition?.right, into);
    }
  }
}

function keyPathsOf(node: WorkflowNode): string[] {
  const paths: string[] = [];
  switch (node.type) {
    case 'action':
      collectTemplatePaths(node.inputs, paths);
      break;
    case 'filter':
      conditionPaths(node.conditions, paths);
      break;
    case 'branch':
      for (const path of node.paths ?? [])
        conditionPaths(path.conditions, paths);
      break;
    case 'loop':
      if (typeof node.items === 'string') paths.push(node.items);
      break;
    case 'review':
      collectTemplatePaths(node.inputs, paths);
      break;
  }
  return paths.map((path) => path.trim().replace(/^\{\{\s*|\s*\}\}$/g, ''));
}

function publishedKeys(node: WorkflowNode): string[] | undefined {
  if (node.type === 'loop') return ['loopItem'];
  if (node.type === 'review') return ['value', 'status', 'reviewId'];
  if (node.type !== 'action') return undefined;
  const action = findAction(node.appId, node.actionKey);
  if (!action) return undefined;
  if (action.instanceOutputs) {
    try {
      return action
        .instanceOutputs((node.inputs ?? {}) as Record<string, unknown>)
        .map((field) => field.key);
    } catch (error) {
      throw new DefinitionError(
        `Node ${node.id} declares invalid outputs: ${(error as Error).message}`,
      );
    }
  }
  return action.outputFields.map((field) => field.key);
}

function declaredKeys(definition: ValidatedDefinition): Map<string, string[]> {
  const declared = new Map<string, string[]>();
  const trigger = findTrigger(
    definition.trigger.appId,
    definition.trigger.triggerKey,
  );
  if (trigger) {
    declared.set(
      definition.trigger.id,
      trigger.outputFields.map((field) => field.key),
    );
  }
  for (const node of definition.nodes) {
    const keys = publishedKeys(node);
    if (keys) declared.set(node.id, keys);
  }
  return declared;
}

function reaches(
  links: ValidatedDefinition['links'],
  from: string,
  to: string,
): boolean {
  const seen = new Set<string>([from]);
  const queue = [from];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    if (current === to) return true;
    for (const link of links) {
      if (link.from === current && !seen.has(link.to)) {
        seen.add(link.to);
        queue.push(link.to);
      }
    }
  }
  return false;
}

function assertKeyPaths(
  definition: ValidatedDefinition,
  consumer: string,
  paths: string[],
  declared: Map<string, string[]>,
): void {
  for (const path of paths) {
    const [nodeId, key] = path.split('.');
    const keys = declared.get(nodeId);
    if (!keys) {
      throw new DefinitionError(
        `Node ${consumer} references unknown step ${nodeId} in "${path}"`,
      );
    }
    if (nodeId !== consumer && !reaches(definition.links, nodeId, consumer)) {
      throw new DefinitionError(
        `Node ${nodeId} is not available before ${consumer} in "${path}"`,
      );
    }
    if (key && !keys.includes(key)) {
      throw new DefinitionError(
        `Node ${nodeId} publishes ${keys.join(', ')}; "${path}" used by ${consumer} is not declared`,
      );
    }
  }
}

function assertDeclaredKeyPaths(definition: ValidatedDefinition): void {
  const declared = declaredKeys(definition);
  if (declared.size === 0) return;
  const triggerPaths: string[] = [];
  collectTemplatePaths(definition.trigger.inputs, triggerPaths);
  assertKeyPaths(definition, definition.trigger.id, triggerPaths, declared);
  for (const node of definition.nodes) {
    assertKeyPaths(definition, node.id, keyPathsOf(node), declared);
  }
}

export function assertRunnable(definition: ValidatedDefinition): void {
  if (!findTrigger(definition.trigger.appId, definition.trigger.triggerKey)) {
    throw new DefinitionError('The workflow trigger is not installed');
  }

  for (const node of definition.nodes) {
    if (node.type !== 'action') continue;
    if (!findAction(node.appId, node.actionKey)) {
      throw new DefinitionError(
        `Action ${node.appId}.${node.actionKey} is not installed`,
      );
    }
    const app = findApp(node.appId);
    if (app && app.auth.type !== 'none' && !node.credentialId) {
      throw new DefinitionError(`Action ${node.id} needs a connection`);
    }
  }

  const reachable = new Set<string>([definition.trigger.id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const link of definition.links) {
      if (reachable.has(link.from) && !reachable.has(link.to)) {
        reachable.add(link.to);
        changed = true;
      }
    }
  }
  for (const node of definition.nodes) {
    if (!reachable.has(node.id)) {
      throw new DefinitionError(
        `Node ${node.id} is not connected to the trigger`,
      );
    }
  }
}
