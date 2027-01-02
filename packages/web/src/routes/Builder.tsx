import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  MiniMap,
  Handle,
  Position,
  addEdge,
  useNodesState,
  useEdgesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'

import { Topbar } from '@/components/Topbar'
import { Icon } from '@/components/Icon'
import { I18nProvider } from '@/components/I18nProvider'
import { ServiceMark } from '@/components/ServiceMark'
import { Pill } from '@/components/Pill'
import type {
  AppCatalogueEntry,
  CatalogueField,
  Condition,
  ConnectionResource,
  RunDetail,
  WorkflowNode,
  WorkflowResource,
} from '@/data/contract'
import { isMessageKey, useI18n, type Locale, type Translate } from '@/i18n'
import { fetchRunById, previewAction, runWorkflow, saveWorkflow } from '@/lib/workflows'
import { browserApiUrl } from '@/lib/browser-api'

type RunTone = 'ok' | 'bad' | 'run'
type FieldMap = Record<string, string>

type Data = {
  name: string
  appId: string
  key: string
  credentialId: string
  inputs: FieldMap
  left: string
  op: Condition['op']
  right: string
  items: string
  forMs: string
  onErrorStrategy: 'stop' | 'continue' | 'retry'
  maxRetries: string
  baseDelayMs: string
  maxDelayMs: string
  multiplier: string
  onPatch?: (patch: Partial<Data>) => void
  onRemove?: () => void
  run?: RunTone
  [key: string]: unknown
}

type FlowNode = Node<Data>
const OPS: Condition['op'][] = ['eq', 'neq', 'gt', 'lt', 'contains', 'exists', 'not_exists', 'regex']

function newId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`
}

function inputStrings(inputs: Record<string, unknown> = {}): FieldMap {
  const out: FieldMap = {}
  for (const [key, value] of Object.entries(inputs)) {
    if (value === undefined || value === null) continue
    out[key] = Array.isArray(value) ? value.join(',') : String(value)
  }
  return out
}

function firstCondition(groups: Condition[][]): Condition | undefined {
  return groups[0]?.[0]
}

const emptyData = (): Data => ({
  name: '',
  appId: '',
  key: '',
  credentialId: '',
  inputs: {},
  left: '',
  op: 'gt',
  right: '',
  items: '',
  forMs: '1000',
  onErrorStrategy: 'stop',
  maxRetries: '',
  baseDelayMs: '',
  maxDelayMs: '',
  multiplier: '',
})

function initialNodes(workflow: WorkflowResource | null): FlowNode[] {
  const nodes: FlowNode[] = [
    {
      id: 'trigger',
      type: 'trigger',
      position: { x: 60, y: 180 },
      data: {
        ...emptyData(),
        appId: workflow?.trigger.appId ?? '',
        key: workflow?.trigger.triggerKey ?? '',
        credentialId: workflow?.trigger.credentialId ?? '',
        inputs: inputStrings(workflow?.trigger.inputs),
      },
    },
  ]

  for (const node of workflow?.nodes ?? []) {
    const data: Data = {
      ...emptyData(),
      name: node.name ?? '',
      onErrorStrategy: node.onError?.strategy ?? 'stop',
      maxRetries: node.onError?.maxRetries !== undefined ? String(node.onError.maxRetries) : '',
      baseDelayMs: node.onError?.baseDelayMs !== undefined ? String(node.onError.baseDelayMs) : '',
      maxDelayMs: node.onError?.maxDelayMs !== undefined ? String(node.onError.maxDelayMs) : '',
      multiplier: node.onError?.multiplier !== undefined ? String(node.onError.multiplier) : '',
    }
    const base = { id: node.id, position: { x: 400 + nodes.length * 290, y: 180 }, data }
    if (node.type === 'action') {
      nodes.push({
        ...base,
        type: 'action',
        data: {
          ...data,
          appId: node.appId,
          key: node.actionKey,
          credentialId: node.credentialId ?? '',
          inputs: inputStrings(node.inputs),
        },
      })
    } else if (node.type === 'branch') {
      const cond = firstCondition(node.paths[0]?.conditions ?? [])
      nodes.push({ ...base, type: 'branch', data: { ...data, left: cond?.left ?? '', op: cond?.op ?? 'gt', right: cond?.right ?? '' } })
    } else if (node.type === 'filter') {
      const cond = firstCondition(node.conditions)
      nodes.push({ ...base, type: 'filter', data: { ...data, left: cond?.left ?? '', op: cond?.op ?? 'gt', right: cond?.right ?? '' } })
    } else if (node.type === 'review') {
      nodes.push({ ...base, type: 'review', data: { ...data, inputs: inputStrings(node.inputs) } })
    } else if (node.type === 'loop') {
      nodes.push({ ...base, type: 'loop', data: { ...data, items: node.items } })
    } else if (node.type === 'delay') {
      nodes.push({ ...base, type: 'delay', data: { ...data, forMs: String(node.forMs ?? 1000) } })
    }
  }

  return nodes
}

function initialEdges(workflow: WorkflowResource | null): Edge[] {
  return (workflow?.links ?? []).map((link, index) => ({
    id: link.id || `edge-${index}`,
    source: link.from,
    target: link.to,
    sourceHandle: link.fromPath === 'yes' || link.fromPath === 'no' ? link.fromPath : 'out',
    targetHandle: 'in',
    type: 'smoothstep',
  }))
}

function kindLabel(t: Translate, kind: string | undefined): string {
  const key = `builder.kind.${kind ?? ''}`
  return isMessageKey(key) ? t(key) : ''
}

function Port({
  type,
  position,
  id,
  style,
}: {
  type: 'source' | 'target'
  position: Position
  id: string
  style: CSSProperties
}) {
  return <Handle type={type} position={position} id={id} className="port nodrag" style={style} />
}

function StatusIcon({ tone }: { tone?: RunTone }) {
  if (!tone) return null
  const name = tone === 'ok' ? 'check' : tone === 'bad' ? 'x' : 'dot'
  const className = tone === 'ok' ? 'tone-ok' : tone === 'bad' ? 'tone-bad' : 'text-faint'
  return <span className={className}><Icon name={name} size={13} /></span>
}

function TriggerCard({ data, selected }: NodeProps<Node<Data>>) {
  const { t } = useI18n()
  return (
    <div className="node-card px-3 pt-2.5 pb-2" data-selected={selected} data-run={data.run}>
      <Port type="source" position={Position.Right} id="out" style={{ right: -7, top: 21 }} />
      <div className="flex items-center gap-2">
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-[6px] bg-accent text-[10.5px] font-semibold text-on-accent">1</span>
        <ServiceMark id={data.appId} size={24} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-semibold leading-tight">{data.name || data.key || kindLabel(t, 'trigger')}</div>
          <div className="truncate text-[10.5px] text-mute">{kindLabel(t, 'trigger')} · {data.appId || t('common.noService')}</div>
        </div>
        <StatusIcon tone={data.run} />
      </div>
      <div className="mt-1 truncate font-mono text-[10.5px] text-faint">{data.key || t('builder.chooseTrigger')}</div>
    </div>
  )
}

function ActionCard({ id, data, selected }: NodeProps<Node<Data>>) {
  const { t } = useI18n()
  return (
    <div className="node-card px-3 pt-2.5 pb-2" data-selected={selected} data-run={data.run}>
      <Port type="target" position={Position.Left} id="in" style={{ left: -7, top: 21 }} />
      <Port type="source" position={Position.Right} id="out" style={{ right: -7, top: 21 }} />
      <div className="flex items-center gap-2">
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-[6px] bg-fill text-[10.5px] font-semibold text-mute">·</span>
        <ServiceMark id={data.appId} size={24} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-semibold leading-tight">{data.name || data.key || kindLabel(t, 'action')}</div>
          <div className="truncate text-[10.5px] text-mute">{kindLabel(t, 'action')} · {data.appId || t('common.noService')}</div>
        </div>
        <StatusIcon tone={data.run} />
        <button type="button" className="btn btn-ghost btn-icon btn-sm nodrag" onClick={() => data.onRemove?.()} aria-label={`${t('builder.removeStep')} ${data.name || id}`}>
          <Icon name="x" size={13} />
        </button>
      </div>
      <div className="mt-1 truncate font-mono text-[10.5px] text-faint">{Object.values(data.inputs).find(Boolean)?.toString().slice(0, 42) || data.key || t('common.notConfigured')}</div>
    </div>
  )
}

function ConditionCard({ id, data, selected }: NodeProps<Node<Data>>) {
  const { t } = useI18n()
  return (
    <div className="node-card px-3 pt-2.5 pb-2" data-selected={selected} data-run={data.run}>
      <Port type="target" position={Position.Left} id="in" style={{ left: -7, top: 21 }} />
      <div className="flex items-center gap-2">
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-[6px] bg-warn-soft text-[10.5px] font-semibold text-warn">?</span>
        <span className="grid h-6 w-6 place-items-center rounded-lg bg-warn-soft text-warn"><Icon name="split" size={13} /></span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-semibold leading-tight">{data.name || kindLabel(t, 'branch')}</div>
          <div className="truncate text-[10.5px] text-mute">{kindLabel(t, 'branch')}</div>
        </div>
        <StatusIcon tone={data.run} />
        <button type="button" className="btn btn-ghost btn-icon btn-sm nodrag" onClick={() => data.onRemove?.()} aria-label={`${t('builder.removeStep')} ${data.name || id}`}>
          <Icon name="x" size={13} />
        </button>
      </div>
      <div className="mt-1.5 space-y-0.5 font-mono text-[10.5px]">
        <div className="truncate"><span className="text-faint">{t('builder.if')} </span>{data.left || '…'}</div>
        <div className="truncate"><span className="text-faint">{data.op} </span>{data.right || '…'}</div>
      </div>
      <div className="mt-1.5 flex justify-between text-[9.5px] font-semibold">
        <span className="text-ok">{t('builder.yes')}</span>
        <span className="text-no">{t('builder.no')}</span>
      </div>
      <Port type="source" position={Position.Right} id="yes" style={{ right: -7, top: 58 }} />
      <Port type="source" position={Position.Right} id="no" style={{ right: -7, top: 84 }} />
    </div>
  )
}

function SimpleCard({ id, data, selected, kind, icon }: NodeProps<Node<Data>> & { kind: string; icon: 'filter' | 'refresh' | 'clock' | 'eye' }) {
  const { t } = useI18n()
  const tone = kind === 'loop' ? 'ok' : kind === 'filter' ? 'warn' : 'mute'
  const preview = kind === 'loop' ? data.items : kind === 'filter' ? `${data.left} ${data.op} ${data.right}` : kind === 'review' ? String(data.inputs?.value ?? '') : `${data.forMs} ms`
  return (
    <div className="node-card px-3 pt-2.5 pb-2" data-selected={selected} data-run={data.run}>
      <Port type="target" position={Position.Left} id="in" style={{ left: -7, top: 21 }} />
      <Port type="source" position={Position.Right} id="out" style={{ right: -7, top: 21 }} />
      <div className="flex items-center gap-2">
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-[6px] bg-fill text-[10.5px] font-semibold text-mute">·</span>
        <span className={`grid h-6 w-6 place-items-center rounded-lg ${tone === 'ok' ? 'bg-ok-soft text-ok' : tone === 'warn' ? 'bg-warn-soft text-warn' : 'bg-fill text-mute'}`}><Icon name={icon} size={13} /></span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-semibold leading-tight">{data.name || kindLabel(t, kind)}</div>
          <div className="truncate text-[10.5px] text-mute">{kindLabel(t, kind)}</div>
        </div>
        <StatusIcon tone={data.run} />
        <button type="button" className="btn btn-ghost btn-icon btn-sm nodrag" onClick={() => data.onRemove?.()} aria-label={`${t('builder.removeStep')} ${data.name || id}`}>
          <Icon name="x" size={13} />
        </button>
      </div>
      <div className="mt-1 truncate font-mono text-[10.5px] text-faint">{preview || t('common.notConfigured')}</div>
    </div>
  )
}

const FilterCard = (props: NodeProps<Node<Data>>) => <SimpleCard {...props} kind="filter" icon="filter" />
const LoopCard = (props: NodeProps<Node<Data>>) => <SimpleCard {...props} kind="loop" icon="refresh" />
const DelayCard = (props: NodeProps<Node<Data>>) => <SimpleCard {...props} kind="delay" icon="clock" />
const ReviewCard = (props: NodeProps<Node<Data>>) => <SimpleCard {...props} kind="review" icon="eye" />

const nodeTypes = {
  trigger: TriggerCard,
  action: ActionCard,
  branch: ConditionCard,
  filter: FilterCard,
  loop: LoopCard,
  delay: DelayCard,
  review: ReviewCard,
}

const INSTANCE_TYPES: Record<string, CatalogueField['type']> = { string: 'string', number: 'number', boolean: 'boolean', list: 'json' }

function instanceOutputs(raw: string | undefined): CatalogueField[] {
  const text = (raw ?? '').trim()
  if (!text || text.includes('{{')) return []
  let items: unknown[] = []
  if (text.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(text)
      if (Array.isArray(parsed)) items = parsed
    } catch {
      return []
    }
  } else {
    items = text.split(',').map((item) => item.trim()).filter(Boolean)
  }
  return items.flatMap((item): CatalogueField[] => {
    const field = typeof item === 'string' ? { key: item } : (item as { key?: unknown; type?: unknown; description?: unknown })
    if (!field || typeof field.key !== 'string' || !field.key) return []
    const type = typeof field.type === 'string' ? INSTANCE_TYPES[field.type] ?? 'string' : 'string'
    const label = typeof field.description === 'string' && field.description ? field.description : field.key
    return [{ key: field.key, label, type }]
  })
}

function outputsOf(app: AppCatalogueEntry | undefined, node: FlowNode | undefined): CatalogueField[] {
  if (!app || !node) return []
  if (node.type === 'trigger') return app.triggerOutputs[node.data.key] ?? []
  const fixed = app.actionOutputs[node.data.key] ?? []
  const from = app.actionInstanceOutputs?.[node.data.key]
  return from ? [...instanceOutputs(node.data.inputs[from]), ...fixed] : fixed
}

function fieldChoices(choices: unknown): [string, string][] {
  if (Array.isArray(choices)) {
    return choices.flatMap((choice: unknown) => {
      if (!choice || typeof choice !== 'object') return []
      const value = 'value' in choice && typeof choice.value === 'string' ? choice.value : ''
      const label = 'label' in choice && typeof choice.label === 'string' ? choice.label : value
      return value ? [[value, label]] : []
    })
  }
  if (choices && typeof choices === 'object') {
    return Object.entries(choices).map(([value, label]) => [value, typeof label === 'string' ? label : value])
  }
  return []
}

function FieldEditor({
  field,
  value,
  onChange,
  onFocus,
}: {
  field: CatalogueField
  value: string
  onChange: (value: string) => void
  onFocus: () => void
}) {
  const { t } = useI18n()
  const fieldId = useId()
  return (
    <div className="rounded-xl border border-line p-3">
      <div className="flex items-center gap-1.5">
        <label className="label flex-1" htmlFor={fieldId}>{field.label}</label>
        {field.required ? <span className="pill !py-0 !px-1.5 !text-[9.5px] !text-warn">{t('builder.required')}</span> : null}
        <span className="pill !py-0 !px-1.5 !text-[9.5px] font-mono">{field.type}</span>
      </div>
      {field.type === 'select' && fieldChoices(field.choices).length > 0 ? (
        <select id={fieldId} className="select mt-1.5 w-full" value={value} onChange={(event) => onChange(event.target.value)} onFocus={onFocus}>
          <option value="">{t('common.default')}</option>
          {fieldChoices(field.choices).map(([choiceValue, choiceLabel]) => <option key={choiceValue} value={choiceValue}>{choiceLabel}</option>)}
        </select>
      ) : field.type === 'boolean' ? (
        <label className="mt-1.5 flex items-center gap-2 text-[12px]" htmlFor={fieldId}>
          <input
            id={fieldId}
            type="checkbox"
            checked={value === '' ? field.default === true : value === 'true'}
            onChange={(event) => onChange(event.target.checked ? 'true' : 'false')}
            onFocus={onFocus}
          />
          <span>{field.label}</span>
        </label>
      ) : field.type === 'text' || field.type === 'json' ? (
        <textarea
          id={fieldId}
          className="input mt-1.5 w-full font-mono text-[12px]"
          rows={field.type === 'json' ? 4 : 3}
          value={value}
          placeholder={typeof field.default === 'string' ? field.default : ''}
          onChange={(event) => onChange(event.target.value)}
          onFocus={onFocus}
        />
      ) : (
        <input
          id={fieldId}
          className="input mt-1.5 w-full font-mono text-[12px]"
          type={field.secret ? 'password' : 'text'}
          value={value}
          placeholder={field.key === 'status' ? '{{ trigger.account }}' : ''}
          onChange={(event) => onChange(event.target.value)}
          onFocus={onFocus}
        />
      )}
      {field.helpText ? <span className="hint mt-1 block">{field.helpText}</span> : null}
      {value.includes('{{') ? <div className="ref mt-1.5">{value}</div> : null}
    </div>
  )
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

function BuilderInner({
  workflowId,
  workflow,
  apps,
  connections,
}: {
  workflowId: string
  workflow: WorkflowResource | null
  apps: AppCatalogueEntry[]
  connections: ConnectionResource[]
}) {
  const { t, plural, maybe } = useI18n()
  const [name, setName] = useState(workflow?.name ?? t('workflows.untitled'))
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(initialNodes(workflow))
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialEdges(workflow))
  const [selected, setSelected] = useState('trigger')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [outlineOpen, setOutlineOpen] = useState(true)
  const [configureOpen, setConfigureOpen] = useState(true)
  const [connectTarget, setConnectTarget] = useState('')
  const [connectPath, setConnectPath] = useState('out')
  const issuesButtonRef = useRef<HTMLButtonElement>(null)
  const issuesDialogRef = useRef<HTMLDivElement>(null)

  function persistConfigure(open: boolean) {
    setConfigureOpen(open)
    try {
      localStorage.setItem('area.configure-panel-collapsed', open ? '0' : '1')
    } catch {
      /* storage can be unavailable */
    }
    if (open) document.documentElement.removeAttribute('data-configure-collapsed')
    else document.documentElement.setAttribute('data-configure-collapsed', 'true')
  }

  useEffect(() => {
    try {
      if (localStorage.getItem('area.configure-panel-collapsed') === '1') setConfigureOpen(false)
    } catch {
      /* keep the panel open when storage cannot be read */
    }
  }, [])
  const [issuesOpen, setIssuesOpen] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [saved, setSaved] = useState(false)
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState('')
  const [messageAlert, setMessageAlert] = useState(false)
  const [runStatus, setRunStatus] = useState<Record<string, RunTone>>({})
  const [tab, setTab] = useState<'configure' | 'data' | 'output'>('configure')
  const [mappingTarget, setMappingTarget] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ nodeId: string; text: string; failed: boolean } | null>(null)
  const flow = useReactFlow()

  const activeConnections = useMemo(() => connections.filter((item) => item.status === 'active'), [connections])

  const patch = useCallback((id: string, data: Partial<Data>) => {
    setDirty(true)
    setNodes((current) => current.map((node) => (node.id === id ? { ...node, data: { ...node.data, ...data } } : node)))
  }, [setNodes])

  const removeNode = useCallback((id: string) => {
    setDirty(true)
    setNodes((current) => current.filter((node) => node.id !== id))
    setEdges((current) => current.filter((edge) => edge.source !== id && edge.target !== id))
  }, [setNodes, setEdges])

  const nodesWithData = useMemo(
    () =>
      nodes.map((node, index) => ({
        ...node,
        ariaLabel: node.data.name || kindLabel(t, node.type) || node.id,
        data: {
          ...node.data,
          name: node.data.name || (node.type === 'trigger' ? kindLabel(t, 'trigger') : t('builder.stepN', { n: index + 1 })),
          onPatch: (data: Partial<Data>) => patch(node.id, data),
          onRemove: () => removeNode(node.id),
          run: runStatus[node.id],
        },
      })),
    [nodes, patch, removeNode, runStatus, t],
  )

  const onConnect = useCallback((connection: Connection) => {
    setDirty(true)
    setEdges((current) => addEdge({ ...connection, type: 'smoothstep', sourceHandle: connection.sourceHandle ?? 'out' }, current))
  }, [setEdges])

  useEffect(() => {
    if (!issuesOpen) return
    const dialog = issuesDialogRef.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : issuesButtonRef.current
    const focusable = () =>
      [...(dialog?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [])]
    focusable()[0]?.focus()
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setIssuesOpen(false)
        return
      }
      if (event.key !== 'Tab') return
      const items = focusable()
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [issuesOpen])

  const issues = useMemo(() => {
    const found: { id: string; text: string }[] = []
    const trigger = nodes.find((node) => node.type === 'trigger')
    const appById = (id: string) => apps.find((app) => app.id === id)
    if (!trigger || !trigger.data.appId || !trigger.data.key) {
      found.push({ id: 'trigger', text: t('builder.issue.triggerMissing') })
    } else if (appById(trigger.data.appId)?.auth.type !== 'none' && !trigger.data.credentialId) {
      found.push({ id: 'trigger', text: t('builder.issue.triggerConnection') })
    }
    for (const node of nodes.filter((item) => item.type !== 'trigger')) {
      if (node.type === 'action' && (!node.data.appId || !node.data.key)) {
        found.push({ id: node.id, text: t('builder.issue.actionMissing') })
      } else if (node.type === 'action' && appById(node.data.appId)?.auth.type !== 'none' && !node.data.credentialId) {
        found.push({ id: node.id, text: t('builder.issue.actionConnection') })
      }
      if (node.type === 'branch') {
        const outgoing = edges.filter((edge) => edge.source === node.id)
        if (!outgoing.some((edge) => edge.sourceHandle === 'yes')) found.push({ id: node.id, text: t('builder.issue.yesPort') })
        if (!outgoing.some((edge) => edge.sourceHandle === 'no')) found.push({ id: node.id, text: t('builder.issue.noPort') })
      }
      if (node.type === 'review' && !(node.data.inputs?.value ?? '').trim()) {
        found.push({ id: node.id, text: t('builder.issue.reviewValue') })
      }
      if (!edges.some((edge) => edge.target === node.id)) {
        found.push({ id: node.id, text: t('builder.issue.unlinked') })
      }
    }
    if (nodes.filter((node) => node.type !== 'trigger').length === 0) {
      found.push({ id: 'trigger', text: t('builder.issue.noSteps') })
    }
    return found
  }, [nodes, edges, apps, t])

  function addNode(kind: 'action' | 'branch' | 'filter' | 'loop' | 'delay' | 'review') {
    const last = nodes[nodes.length - 1]
    const id = newId(kind)
    setDirty(true)
    setNodes((current) => [
      ...current,
      { id, type: kind, position: { x: (last?.position.x ?? 60) + 300, y: last?.position.y ?? 180 }, data: emptyData() },
    ])
    setSelected(id)
    setTab('configure')
    persistConfigure(true)
    setPaletteOpen(false)
  }

  const selectedNode = nodes.find((node) => node.id === selected)
  const selectedApp = apps.find((app) => app.id === selectedNode?.data.appId)
  const selectedFields = selectedNode?.type === 'trigger'
    ? selectedApp?.triggerFields[selectedNode.data.key] ?? []
    : selectedNode
      ? selectedApp?.actionFields[selectedNode.data.key] ?? []
      : []
  const selectedOutputs = outputsOf(selectedApp, selectedNode)
  const canPreview = selectedNode?.type === 'action' && selectedApp?.actionPreview?.[selectedNode.data.key] === true

  async function showPreview() {
    if (!selectedNode) return
    setPreview({ nodeId: selectedNode.id, text: '', failed: false })
    try {
      const result = await previewAction(selectedNode.data.appId, selectedNode.data.key, selectedNode.data.inputs)
      setPreview({ nodeId: selectedNode.id, text: JSON.stringify(result.request, null, 2), failed: false })
    } catch (error) {
      setPreview({ nodeId: selectedNode.id, text: (error as Error).message, failed: true })
    }
  }

  const upstream = useMemo(() => {
    if (!selected) return []
    const seen = new Set<string>([selected])
    let changed = true
    while (changed) {
      changed = false
      for (const edge of edges) {
        if (edge.target === selected && edge.source !== selected && !seen.has(edge.source)) {
          seen.add(edge.source)
          changed = true
        }
      }
    }
    return nodes.filter((node) => seen.has(node.id) && node.id !== selected)
  }, [nodes, edges, selected])

  function definition() {
    const trigger = nodes.find((node) => node.type === 'trigger')
    const data = trigger?.data
    const inputs: Record<string, unknown> = { ...(data?.inputs ?? {}) }
    inputs.intervalSec = Number(inputs.intervalSec) || 60
    if (data?.key === 'new_notification') {
      inputs.types = String(inputs.types || 'mention,status').split(',').map((value) => value.trim()).filter(Boolean)
    }

    const graphNodes: WorkflowNode[] = nodes
      .filter((node) => node.type !== 'trigger')
      .map((node) => {
        const item = node.data
        const onError =
          item.onErrorStrategy === 'stop'
            ? undefined
            : item.onErrorStrategy === 'continue'
              ? { strategy: 'continue' as const }
              : {
                  strategy: 'retry' as const,
                  ...(item.maxRetries.trim() ? { maxRetries: Number(item.maxRetries) } : {}),
                  ...(item.baseDelayMs.trim() ? { baseDelayMs: Number(item.baseDelayMs) } : {}),
                  ...(item.maxDelayMs.trim() ? { maxDelayMs: Number(item.maxDelayMs) } : {}),
                  ...(item.multiplier.trim() ? { multiplier: Number(item.multiplier) } : {}),
                }
        if (node.type === 'branch') {
          const condition: Condition = { left: item.left || 'value', op: item.op, right: item.right }
          return { id: node.id, name: item.name, onError, type: 'branch', paths: [{ name: 'yes', conditions: [[condition]] }, { name: 'no', conditions: [] }] }
        }
        if (node.type === 'filter') {
          return { id: node.id, name: item.name, onError, type: 'filter', conditions: [[{ left: item.left || 'value', op: item.op, right: item.right }]] }
        }
        if (node.type === 'review') return { id: node.id, name: item.name, onError, type: 'review', inputs: item.inputs }
        if (node.type === 'loop') return { id: node.id, name: item.name, onError, type: 'loop', items: item.items || 'trigger.items' }
        if (node.type === 'delay') return { id: node.id, name: item.name, onError, type: 'delay', forMs: Number(item.forMs) || 1000 }
        return { id: node.id, name: item.name, onError, type: 'action', appId: item.appId, actionKey: item.key, credentialId: item.credentialId || undefined, inputs: item.inputs }
      })

    return {
      trigger: {
        id: 'trigger',
        appId: data?.appId ?? '',
        triggerKey: data?.key ?? '',
        credentialId: data?.credentialId || undefined,
        inputs,
      },
      nodes: graphNodes,
      links: edges.map((edge, index) => ({
        id: `link-${index}`,
        from: edge.source,
        fromPath: edge.sourceHandle === 'yes' || edge.sourceHandle === 'no' ? edge.sourceHandle : undefined,
        to: edge.target,
      })),
    }
  }

  async function persist(): Promise<boolean> {
    setMessage('')
    setMessageAlert(false)
    try {
      await saveWorkflow(workflowId, { name: name.trim() || t('workflows.untitled'), definition: definition() })
      setDirty(false)
      setSaved(true)
      return true
    } catch (error) {
      setMessage((error as Error).message)
      setMessageAlert(true)
      return false
    }
  }

  async function enable() {
    if (issues.length > 0) {
      setIssuesOpen(true)
      setMessage(t('builder.fixIssues'))
      setMessageAlert(true)
      return
    }
    if (!(await persist())) return
    setRunning(true)
    try {
      const response = await fetch(browserApiUrl(`/workflows/${workflowId}/enable`), {
        method: 'POST',
        credentials: 'include',
      })
      if (!response.ok) throw new Error(await response.text())
      setMessage(t('builder.enabled'))
      window.setTimeout(() => { window.location.href = '/workflows' }, 500)
    } catch (error) {
      setMessage((error as Error).message)
      setMessageAlert(true)
      setRunning(false)
    }
  }

  async function run() {
    if (!(await persist())) return
    setRunning(true)
    setRunStatus({ trigger: 'run' })
    setMessage(t('builder.startingRun'))
    try {
      const result = await runWorkflow(workflowId)
      let detail: RunDetail | null = null
      for (let i = 0; i < 30; i += 1) {
        detail = await fetchRunById(result.runId)
        if (['succeeded', 'failed', 'cancelled'].includes(detail.status)) break
        await sleep(700)
      }
      const next: Record<string, RunTone> = {}
      for (const step of detail?.steps ?? []) {
        next[step.nodeId] = step.status === 'succeeded' ? 'ok' : step.status === 'failed' ? 'bad' : 'run'
      }
      setRunStatus(next)
      const finalStatus = detail?.status
      setMessage(t('builder.runResult', { status: finalStatus ? maybe(`status.run.${finalStatus}`, finalStatus) : t('builder.runUnknown') }))
      setMessageAlert(finalStatus === 'failed')
    } catch (error) {
      setMessage((error as Error).message)
      setMessageAlert(true)
    } finally {
      setRunning(false)
    }
  }

  function insertRef(tokenText: string) {
    if (!selectedNode) return
    const key = mappingTarget ?? Object.keys(selectedNode.data.inputs)[0] ?? 'status'
    patch(selectedNode.id, { inputs: { ...selectedNode.data.inputs, [key]: tokenText } })
    setTab('configure')
  }

  const stepOf = (id: string) => {
    const index = nodes.findIndex((node) => node.id === id)
    return id === 'trigger' ? '1' : String(index + 1)
  }

  return (
    <div className="flex h-full flex-col bg-win">
      <Topbar title={t('nav.builder')} subtitle={t('builder.subtitle')}>
        <a href="/workflows" className="btn btn-ghost btn-icon btn-sm" aria-label={t('builder.backToWorkflows')}>
          <Icon name="arrow-left" size={17} />
        </a>
        <input
          value={name}
          onChange={(event) => { setName(event.target.value); setDirty(true) }}
          className="w-[min(260px,100%)] min-w-0 rounded-lg border border-transparent bg-transparent px-2 py-1 text-[13.5px] font-semibold hover:border-line focus:border-line"
          aria-label={t('builder.workflowName')}
        />
        <span className="hidden items-center gap-1.5 text-[11px] text-mute xl:inline-flex">
          <span className={`h-1.5 w-1.5 rounded-full ${dirty ? 'bg-warn' : 'bg-ok'}`} />
          {dirty ? t('builder.unsaved') : t('builder.saved')}
        </span>
        <button
          ref={issuesButtonRef}
          type="button"
          className={`pill ${issues.length ? 'pill-warn' : 'pill-ok'}`}
          onClick={() => setIssuesOpen((value) => !value)}
          aria-expanded={issuesOpen}
          aria-haspopup="dialog"
          aria-label={issues.length ? plural('builder.issueCount', issues.length) : `${t('builder.valid')}: ${t('builder.workflowValid')}`}
        >
          <Icon name={issues.length ? 'alert' : 'check'} size={13} />
          {issues.length ? plural('builder.issueCount', issues.length) : t('builder.valid')}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={running}
          onClick={run}
          aria-label={running ? t('builder.running') : t('builder.testRun')}
        >
          <Icon name={running ? 'pause' : 'play'} size={14} />
          <span className="hidden md:inline">{running ? t('builder.running') : t('builder.testRun')}</span>
        </button>
        <button type="button" className="btn btn-accent btn-sm" onClick={persist}>
          <Icon name="check" size={14} />
          {t('builder.save')}
        </button>
        {issuesOpen ? (
          <div
            ref={issuesDialogRef}
            className="absolute right-3 top-[52px] z-50 w-[min(380px,calc(100vw-24px))] card p-2 rise"
            role="dialog"
            aria-modal="true"
            aria-labelledby="builder-issues-title"
          >
            <div className="flex items-center gap-2 px-2 py-1.5">
              <span id="builder-issues-title" className="flex-1 text-[12px] font-semibold">{issues.length ? plural('builder.issueCount', issues.length) : t('builder.workflowValid')}</span>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setIssuesOpen(false)} aria-label={t('common.close')}><Icon name="x" size={14} /></button>
            </div>
            <div className="scroll max-h-[50vh] space-y-0.5 overflow-auto">
              {issues.length === 0 ? <div className="px-2 py-4 text-[12px] text-mute">{t('builder.allConnected')}</div> : null}
              {issues.map((issue, index) => (
                <button
                  key={`${issue.id}-${index}`}
                  type="button"
                  className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-fill"
                  onClick={() => { setSelected(issue.id); persistConfigure(true); setIssuesOpen(false) }}
                >
                  <span className="mt-0.5 shrink-0 tone-warn"><Icon name="alert" size={14} /></span>
                  <span className="flex-1 text-[12px] leading-snug">{issue.text}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </Topbar>

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        <aside className={`${outlineOpen ? 'flex' : 'hidden'} max-h-[46%] w-full shrink-0 flex-col overflow-y-auto border-b border-line bg-card lg:max-h-none lg:w-[240px] lg:overflow-hidden lg:border-b-0 lg:border-r`} aria-label={t('builder.outline')}>
          <div className="flex items-center gap-2 px-3 pb-2 pt-3">
            <h2 className="flex-1 text-[12px] font-semibold">{t('builder.steps')}</h2>
            <span className="num text-[11px] text-faint">{nodes.length}</span>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setOutlineOpen(false)} aria-label={t('builder.hideOutline')}><Icon name="chevron-left" size={15} /></button>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setPaletteOpen(true)} aria-label={t('builder.addStep')}><Icon name="plus" size={15} /></button>
          </div>
          <div className="scroll flex-1 space-y-0.5 overflow-auto px-2 pb-3">
            {nodes.map((node, index) => (
              <button
                key={node.id}
                type="button"
                onClick={() => { setSelected(node.id); setTab('configure'); persistConfigure(true) }}
                aria-current={selected === node.id ? 'true' : undefined}
                className={`flex w-full items-center gap-2 rounded-lg py-[7px] pr-2 text-left ${selected === node.id ? 'bg-fill' : 'hover:bg-fill'}`}
                style={{ paddingLeft: 6 }}
              >
                <span aria-hidden="true" className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] text-[10px] font-semibold ${selected === node.id ? 'bg-accent text-on-accent' : 'bg-fill text-mute'}`}>{index + 1}</span>
                <ServiceMark id={node.data.appId} size={14} />
                <span className={`flex-1 truncate text-[12px] ${issues.some((issue) => issue.id === node.id) ? 'text-warn' : ''}`}>{node.data.name || kindLabel(t, node.type)}</span>
              </button>
            ))}
            <button type="button" onClick={() => setPaletteOpen(true)} className="ml-1.5 mt-1 flex w-[calc(100%-12px)] items-center gap-2 rounded-lg border border-dashed border-line px-2 py-[7px] text-left text-[12px] text-faint hover:border-accent hover:text-accent">
              <span className="grid h-[18px] w-[18px] place-items-center rounded-[5px] text-[10px]">+</span>
              {t('builder.addStep')}
            </button>
          </div>
          <div className="border-t border-line p-2.5 space-y-2">
            <p className="text-[10.5px] leading-relaxed text-faint">{t('builder.stepsHint')}</p>
            {selected && selected !== '' ? (
              <div className="space-y-1.5">
                <label className="block">
                  <span className="label">{t('builder.connectTo')}</span>
                  <select className="select mt-1 w-full" value={connectTarget} onChange={(event) => setConnectTarget(event.target.value)}>
                    <option value="">{t('builder.chooseOne')}</option>
                    {nodes.filter((node) => node.id !== selected && node.type !== 'trigger').map((node) => (
                      <option key={node.id} value={node.id}>{node.data.name || kindLabel(t, node.type)}</option>
                    ))}
                  </select>
                </label>
                {nodes.find((node) => node.id === selected)?.type === 'branch' ? (
                  <label className="block">
                    <span className="label">{t('builder.connectPath')}</span>
                    <select className="select mt-1 w-full" value={connectPath} onChange={(event) => setConnectPath(event.target.value)}>
                      <option value="yes">{t('builder.yes')}</option>
                      <option value="no">{t('builder.no')}</option>
                    </select>
                  </label>
                ) : null}
                <button
                  type="button"
                  className="btn btn-sm w-full"
                  disabled={!connectTarget}
                  onClick={() => {
                    const source = nodes.find((node) => node.id === selected)
                    const handle = source?.type === 'branch' ? (connectPath === 'no' ? 'no' : 'yes') : 'out'
                    onConnect({ source: selected, target: connectTarget, sourceHandle: handle, targetHandle: 'in' })
                    setConnectTarget('')
                  }}
                >
                  {t('builder.connect')}
                </button>
                {edges.filter((edge) => edge.source === selected).map((edge) => (
                  <button
                    key={edge.id}
                    type="button"
                    className="btn btn-ghost btn-sm w-full"
                    onClick={() => {
                      setDirty(true)
                      setEdges((current) => current.filter((item) => item.id !== edge.id))
                    }}
                  >
                    {t('builder.disconnect')} {nodes.find((node) => node.id === edge.target)?.data.name || edge.target}
                  </button>
                ))}
                {edges.filter((edge) => edge.target === selected).map((edge) => (
                  <button
                    key={edge.id}
                    type="button"
                    className="btn btn-ghost btn-sm w-full"
                    onClick={() => {
                      setDirty(true)
                      setEdges((current) => current.filter((item) => item.id !== edge.id))
                    }}
                  >
                    {t('builder.disconnect')} {nodes.find((node) => node.id === edge.source)?.data.name || edge.source}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </aside>

        <section className="relative flex min-w-0 flex-1 flex-col">
          <div className="canvas-bg relative min-h-0 flex-1 overflow-hidden">
            <ReactFlow
              nodes={nodesWithData}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_, node) => { setSelected(node.id); setTab('configure'); persistConfigure(true) }}
              nodeTypes={nodeTypes}
              nodesFocusable
              edgesFocusable
              fitView
              defaultEdgeOptions={{ type: 'smoothstep', style: { stroke: 'var(--line-strong)', strokeWidth: 1.8 } }}
            >
              <MiniMap nodeColor={() => 'var(--accent)'} maskColor="rgba(0,0,0,0.08)" />
            </ReactFlow>

            <div className="card absolute left-3 top-3 z-20 flex items-center gap-0.5 p-1" role="toolbar">
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setOutlineOpen((value) => !value)} aria-pressed={outlineOpen} aria-label={outlineOpen ? t('builder.hideOutline') : t('builder.showOutline')}><Icon name="list" size={15} /></button>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setPaletteOpen((value) => !value)} aria-label={t('builder.addStep')}><Icon name="plus" size={15} /></button>
              <span className="mx-0.5 h-4 w-px bg-line" />
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => flow.zoomOut()} aria-label={t('builder.zoomOut')}><Icon name="zoom-out" size={15} /></button>
              <button type="button" className="btn btn-ghost btn-sm num !px-1.5 text-[11px]" onClick={() => flow.setViewport({ x: 0, y: 0, zoom: 1 })} aria-label={`${t('builder.resetZoom')} 100%`}>100%</button>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => flow.zoomIn()} aria-label={t('builder.zoomIn')}><Icon name="zoom-in" size={15} /></button>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => flow.fitView()} aria-label={t('builder.fitView')}><Icon name="fit" size={15} /></button>
            </div>

            {paletteOpen ? (
              <div className="card absolute left-3 top-[64px] z-30 w-[220px] space-y-1.5 p-2 rise" style={{ boxShadow: 'var(--shadow-pop)' }}>
                <div className="px-1 pb-1 text-[11px] font-semibold text-mute">{t('builder.addAStep')}</div>
                {([
                  ['action', t('builder.kind.action'), 'bolt'],
                  ['branch', t('builder.palette.branch'), 'split'],
                  ['filter', t('builder.kind.filter'), 'filter'],
                  ['loop', t('builder.kind.loop'), 'refresh'],
                  ['delay', t('builder.kind.delay'), 'clock'],
                  ['review', t('builder.kind.review'), 'eye'],
                ] as const).map(([kind, label, icon]) => (
                  <button key={kind} type="button" onClick={() => addNode(kind)} className="flex w-full items-center gap-2 rounded-lg border border-line bg-fill px-2.5 py-2 text-left text-[12.5px] hover:border-accent hover:text-accent">
                    <Icon name={icon} size={15} />
                    {label}
                  </button>
                ))}
              </div>
            ) : null}

            {message ? (
              <div className="card absolute bottom-3 left-1/2 z-30 flex w-[min(660px,calc(100%-24px))] -translate-x-1/2 items-center gap-2.5 p-2.5 rise" style={{ boxShadow: 'var(--shadow-pop)' }} role="status">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                  <Icon name={messageAlert ? 'alert' : 'play'} size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] font-semibold">{t('builder.testRun')}</div>
                  <div className="truncate text-[11px] text-mute">{message}</div>
                </div>
                <div className="hidden items-center gap-1 sm:flex" aria-hidden="true">
                  {nodes.map((node) => (
                    <span key={node.id} className={`h-2 w-2 rounded-full ${runStatus[node.id] === 'ok' ? 'bg-ok' : runStatus[node.id] === 'bad' ? 'bg-bad' : 'bg-fill'}`} />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        <aside className={`flex shrink-0 flex-col overflow-y-auto border-t border-line bg-card lg:overflow-hidden lg:border-l lg:border-t-0 ${configureOpen ? 'max-h-[36%] w-full lg:max-h-none lg:w-[min(340px,100%)]' : 'h-11 w-full lg:h-auto lg:w-11'}`} aria-label={t('builder.configurePanel')}>
          <div className={`${configureOpen ? 'hidden' : 'flex'} configure-rail justify-center py-2`}>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => persistConfigure(true)} aria-expanded={false} aria-label={t('builder.expandPanel')}>
              <Icon name="chevron-left" size={16} />
            </button>
          </div>
          {configureOpen ? (
          !selectedNode ? (
            <div className="configure-body flex min-h-0 flex-1 flex-col">
              <div className="flex justify-end px-2 pt-2">
                <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => persistConfigure(false)} aria-expanded={true} aria-label={t('builder.collapsePanel')}>
                  <Icon name="chevron-right" size={16} />
                </button>
              </div>
              <div className="inspector-empty flex-1">
                <div>
                  <span className="mx-auto grid h-11 w-11 place-items-center rounded-xl text-mute" style={{ background: 'var(--fill)' }}><Icon name="list" size={20} /></span>
                  <p className="mx-auto mt-3 max-w-[24ch] text-[12.5px] text-mute">{t('builder.selectStep')}</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="configure-body flex min-h-0 flex-1 flex-col">
              <div className="border-b border-line px-4 pb-3 pt-4">
                <div className="flex items-start gap-2.5">
                  <ServiceMark id={selectedNode.data.appId} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-semibold">{selectedNode.data.name || kindLabel(t, selectedNode.type)}</div>
                    <div className="truncate text-[11px] text-mute">{kindLabel(t, selectedNode.type)} · {selectedApp?.name ?? (selectedNode.data.appId || t('common.noService'))}</div>
                  </div>
                  <div className="flex shrink-0 gap-0.5">
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => persistConfigure(false)} aria-expanded={true} aria-label={t('builder.collapsePanel')}><Icon name="chevron-right" size={15} /></button>
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setSelected('')} aria-label={t('builder.closePanel')}><Icon name="x" size={15} /></button>
                  </div>
                </div>
                <div className="seg mt-3 flex w-full" role="tablist">
                  {(['configure', 'data', 'output'] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      role="tab"
                      aria-selected={tab === value}
                      className="flex-1 justify-center"
                      onClick={() => setTab(value)}
                    >
                      {value === 'configure' ? t('builder.tab.configure') : value === 'data' ? t('builder.tab.data', { n: upstream.length }) : t('builder.tab.output')}
                    </button>
                  ))}
                </div>
              </div>

              {tab === 'configure' ? (
                <div className="scroll flex-1 space-y-4 overflow-auto px-4 py-4" role="tabpanel">
                  <label className="block">
                    <span className="label">{t('builder.name')}</span>
                    <input className="input mt-1" value={selectedNode.data.name} maxLength={60} onChange={(event) => patch(selectedNode.id, { name: event.target.value })} />
                  </label>

                  {(selectedNode.type === 'trigger' || selectedNode.type === 'action') ? (
                    <>
                      <label className="block">
                        <span className="label">{t('builder.service')}</span>
                        <select className="select mt-1" value={selectedNode.data.appId} onChange={(event) => { patch(selectedNode.id, { appId: event.target.value, key: '', credentialId: '', inputs: {} }); setMappingTarget(null) }}>
                          <option value="">{t('builder.chooseService')}</option>
                          {apps.filter((app) => Object.keys(selectedNode.type === 'trigger' ? app.triggers : app.actions).length > 0).map((app) => <option key={app.id} value={app.id}>{app.name}</option>)}
                        </select>
                      </label>
                      <label className="block">
                        <span className="label">{kindLabel(t, selectedNode.type)}</span>
                        <select className="select mt-1" value={selectedNode.data.key} onChange={(event) => { patch(selectedNode.id, { key: event.target.value, inputs: {} }); setMappingTarget(null) }}>
                          <option value="">{t('builder.chooseOne')}</option>
                          {Object.entries(selectedNode.type === 'trigger' ? selectedApp?.triggers ?? {} : selectedApp?.actions ?? {}).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                        </select>
                      </label>
                      {selectedApp && selectedApp.auth.type !== 'none' ? (
                        <label className="block">
                          <span className="label">{t('builder.connection')}</span>
                          <select className="select mt-1" value={selectedNode.data.credentialId} onChange={(event) => patch(selectedNode.id, { credentialId: event.target.value })}>
                            <option value="">{t('common.none')}</option>
                            {activeConnections.filter((item) => item.appId === selectedNode.data.appId).map((item) => <option key={item.id} value={item.id}>{item.account ?? item.appName}</option>)}
                          </select>
                        </label>
                      ) : null}
                      {selectedNode.type === 'trigger' ? (
                        <label className="block">
                          <span className="label">{t('builder.pollInterval')}</span>
                          <input className="input mt-1" type="number" min={15} value={selectedNode.data.inputs.intervalSec ?? '60'} onChange={(event) => patch(selectedNode.id, { inputs: { ...selectedNode.data.inputs, intervalSec: event.target.value } })} />
                        </label>
                      ) : null}
                      {selectedFields.map((field) => (
                        <FieldEditor
                          key={field.key}
                          field={field}
                          value={selectedNode.data.inputs[field.key] ?? ''}
                          onChange={(value) => patch(selectedNode.id, { inputs: { ...selectedNode.data.inputs, [field.key]: value } })}
                          onFocus={() => setMappingTarget(field.key)}
                        />
                      ))}
                      {canPreview ? (
                        <div className="space-y-2">
                          <button type="button" className="btn w-full" onClick={showPreview}>{t('builder.previewRequest')}</button>
                          <span className="hint block">{t('builder.previewHelp')}</span>
                          {preview && preview.nodeId === selectedNode.id ? (
                            <div className="rounded-lg border border-line" role="status">
                              <div className="flex items-center gap-2 px-2 py-1.5" style={{ background: 'var(--fill)' }}>
                                <span className="flex-1 text-[11.5px] font-semibold">{preview.failed ? t('builder.previewFailed') : t('builder.previewTitle')}</span>
                                <button type="button" className="text-[11px] underline" onClick={() => setPreview(null)}>{t('common.close')}</button>
                              </div>
                              <pre className={`scroll max-h-72 overflow-auto whitespace-pre-wrap break-words px-2 py-2 font-mono text-[11px] ${preview.failed ? 'err' : ''}`}>{preview.text || '…'}</pre>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </>
                  ) : null}

                  {(selectedNode.type === 'branch' || selectedNode.type === 'filter') ? (
                    <div className="space-y-3 rounded-xl p-3" style={{ background: 'var(--fill)' }}>
                      <div className="text-[12px] font-semibold">{t('builder.condition')}</div>
                      <label className="block">
                        <span className="label">{t('builder.leftValue')}</span>
                        <input className="input mt-1 font-mono text-[12px]" value={selectedNode.data.left} onChange={(event) => patch(selectedNode.id, { left: event.target.value })} placeholder="{{ trigger.statusContent }}" />
                      </label>
                      <label className="block">
                        <span className="label">{t('builder.operator')}</span>
                        <select className="select mt-1" value={selectedNode.data.op} onChange={(event) => patch(selectedNode.id, { op: event.target.value as Condition['op'] })}>
                          {OPS.map((op) => <option key={op} value={op}>{op}</option>)}
                        </select>
                      </label>
                      <label className="block">
                        <span className="label">{t('builder.rightValue')}</span>
                        <input className="input mt-1 font-mono text-[12px]" value={selectedNode.data.right} onChange={(event) => patch(selectedNode.id, { right: event.target.value })} />
                      </label>
                    </div>
                  ) : null}

                  {selectedNode.type === 'loop' ? (
                    <label className="block"><span className="label">{t('builder.itemsExpression')}</span><input className="input mt-1 font-mono text-[12px]" value={selectedNode.data.items} onChange={(event) => patch(selectedNode.id, { items: event.target.value })} /></label>
                  ) : null}
                  {selectedNode.type === 'delay' ? (
                    <label className="block"><span className="label">{t('builder.delayMs')}</span><input className="input mt-1" type="number" min={0} value={selectedNode.data.forMs} onChange={(event) => patch(selectedNode.id, { forMs: event.target.value })} /></label>
                  ) : null}
                  {selectedNode.type === 'review' ? (
                    <div className="space-y-3 rounded-xl p-3" style={{ background: 'var(--fill)' }}>
                      <div className="text-[12px] font-semibold">{t('builder.kind.review')}</div>
                      <label className="block">
                        <span className="label">{t('builder.reviewValue')}</span>
                        <input className="input mt-1 font-mono text-[12px]" value={selectedNode.data.inputs?.value ?? ''} onChange={(event) => patch(selectedNode.id, { inputs: { ...selectedNode.data.inputs, value: event.target.value } })} placeholder="{{ trigger.text }}" />
                      </label>
                      <label className="block">
                        <span className="label">{t('builder.timeoutMinutes')}</span>
                        <input className="input mt-1" type="number" min={1} value={selectedNode.data.inputs?.timeout_minutes ?? ''} onChange={(event) => patch(selectedNode.id, { inputs: { ...selectedNode.data.inputs, timeout_minutes: event.target.value } })} placeholder="60" />
                      </label>
                    </div>
                  ) : null}

                  {selectedNode.type !== 'trigger' ? (
                    <div className="space-y-3 rounded-xl p-3" style={{ background: 'var(--fill)' }}>
                      <div className="text-[12px] font-semibold">{t('builder.onError.title')}</div>
                      <label className="block">
                        <span className="label">{t('builder.onError.strategy')}</span>
                        <select
                          className="select mt-1"
                          value={selectedNode.data.onErrorStrategy}
                          onChange={(event) =>
                            patch(selectedNode.id, {
                              onErrorStrategy: event.target.value as 'stop' | 'continue' | 'retry',
                            })
                          }
                        >
                          <option value="stop">{t('builder.onError.stop')}</option>
                          <option value="continue">{t('builder.onError.continue')}</option>
                          <option value="retry">{t('builder.onError.retry')}</option>
                        </select>
                      </label>
                      {selectedNode.data.onErrorStrategy === 'retry' ? (
                        <div className="grid grid-cols-2 gap-2">
                          <label className="block">
                            <span className="label">{t('builder.onError.maxAttempts')}</span>
                            <input
                              className="input mt-1"
                              type="number"
                              min={1}
                              max={10}
                              placeholder="3"
                              value={selectedNode.data.maxRetries}
                              onChange={(event) => patch(selectedNode.id, { maxRetries: event.target.value })}
                            />
                          </label>
                          <label className="block">
                            <span className="label">{t('builder.onError.baseDelayMs')}</span>
                            <input
                              className="input mt-1"
                              type="number"
                              min={0}
                              max={60000}
                              placeholder="1000"
                              value={selectedNode.data.baseDelayMs}
                              onChange={(event) => patch(selectedNode.id, { baseDelayMs: event.target.value })}
                            />
                          </label>
                          <label className="block">
                            <span className="label">{t('builder.onError.maxDelayMs')}</span>
                            <input
                              className="input mt-1"
                              type="number"
                              min={0}
                              max={3600000}
                              placeholder="30000"
                              value={selectedNode.data.maxDelayMs}
                              onChange={(event) => patch(selectedNode.id, { maxDelayMs: event.target.value })}
                            />
                          </label>
                          <label className="block">
                            <span className="label">{t('builder.onError.multiplier')}</span>
                            <input
                              className="input mt-1"
                              type="number"
                              min={1}
                              max={10}
                              step="0.5"
                              placeholder="2"
                              value={selectedNode.data.multiplier}
                              onChange={(event) => patch(selectedNode.id, { multiplier: event.target.value })}
                            />
                          </label>
                        </div>
                      ) : null}
                      {selectedNode.data.onErrorStrategy === 'retry' ? (
                        <p className="text-[11.5px] text-mute">{t('builder.onError.hint')}</p>
                      ) : null}
                    </div>
                  ) : null}

                  {selectedNode.type !== 'trigger' ? (
                    <div className="border-t border-line pt-3">
                      <button type="button" className="btn btn-sm text-bad" onClick={() => removeNode(selectedNode.id)}><Icon name="trash" size={14} />{t('builder.deleteStep')}</button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {tab === 'data' ? (
                <div className="scroll flex-1 space-y-4 overflow-auto px-4 py-4" role="tabpanel">
                  <p className="text-[11.5px] leading-relaxed text-mute">{t('builder.mappingHelp')}</p>
                  {mappingTarget ? (
                    <div className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11.5px]" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                      <span className="flex-1">{t('builder.mappingInto')} <strong>{mappingTarget}</strong></span>
                      <button type="button" className="underline" onClick={() => setMappingTarget(null)}>{t('common.cancel')}</button>
                    </div>
                  ) : null}
                  {upstream.length === 0 ? <p className="rounded-lg border border-dashed border-line p-3 text-[11.5px] text-mute">{t('builder.noUpstream')}</p> : null}
                  {upstream.map((node) => {
                    const app = apps.find((item) => item.id === node.data.appId)
                    const outputs = outputsOf(app, node)
                    return (
                      <div key={node.id} className="overflow-hidden rounded-lg border border-line">
                        <div className="flex items-center gap-2 px-2 py-1.5" style={{ background: 'var(--fill)' }}>
                          <span className="grid h-[17px] w-[17px] place-items-center rounded-[5px] bg-card text-[9.5px] font-semibold">{stepOf(node.id)}</span>
                          <ServiceMark id={node.data.appId} size={13} />
                          <span className="flex-1 truncate text-[11.5px] font-semibold">{node.data.name || kindLabel(t, node.type)}</span>
                        </div>
                        {outputs.length === 0 ? <div className="border-t border-line px-2 py-2 text-[11px] text-faint">{t('builder.noDeclaredOutputs')}</div> : null}
                        {outputs.map((output) => (
                          <button
                            key={output.key}
                            type="button"
                            className="flex w-full items-center gap-1.5 border-t border-line px-2 py-1.5 text-left hover:bg-fill"
                            onClick={() => insertRef(`{{ ${node.id}.${output.key} }}`)}
                          >
                            <span className="flex-1 truncate text-[11.5px]">{output.label}</span>
                            <span className="pill !py-0 !px-1 !text-[9px] font-mono">{output.type}</span>
                            <span className="max-w-[76px] truncate font-mono text-[10px] text-faint">{output.key}</span>
                          </button>
                        ))}
                      </div>
                    )
                  })}
                </div>
              ) : null}

              {tab === 'output' ? (
                <div className="scroll flex-1 space-y-2 overflow-auto px-4 py-4" role="tabpanel">
                  <h3 className="text-[12px] font-semibold">{t('builder.outputs')}</h3>
                  <p className="text-[11px] leading-relaxed text-mute">{t('builder.outputsHint')}</p>
                  {selectedOutputs.length === 0 ? <p className="rounded-lg border border-dashed border-line p-3 text-[11.5px] text-mute">{t('builder.noOutputs')}</p> : null}
                  {selectedOutputs.map((output) => (
                    <div key={output.key} className="rounded-lg border border-line px-2.5 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="flex-1 truncate text-[11.5px] font-semibold">{output.label}</span>
                        <span className="pill !py-0 !px-1 !text-[9px] font-mono">{output.type}</span>
                      </div>
                      <code className="mt-1 block truncate font-mono text-[10px] text-faint">{`{{ ${selectedNode.id}.${output.key} }}`}</code>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          )) : null}
        </aside>
      </div>
    </div>
  )
}

export function BuilderRoute({
  locale,
  ...props
}: {
  locale: Locale
  workflowId: string
  workflow: WorkflowResource | null
  apps: AppCatalogueEntry[]
  connections: ConnectionResource[]
}) {
  return (
    <I18nProvider locale={locale}>
      <ReactFlowProvider>
        <BuilderInner {...props} />
      </ReactFlowProvider>
    </I18nProvider>
  )
}
