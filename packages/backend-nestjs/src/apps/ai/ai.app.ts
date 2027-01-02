import { createHash } from 'node:crypto';
import type { AppDefinition, VerifiedCredential } from '../../workflow';
import { classify } from './actions/classify';
import { extract } from './actions/extract';
import { multimodal } from './actions/multimodal';
import { AI_PROVIDERS, providerChoices } from './ai.providers';
import { aiRuntime } from './ai.runtime';

function fingerprint(parts: (string | undefined)[]): string {
  return createHash('sha256')
    .update(parts.map((part) => part ?? '').join('\n'))
    .digest('hex')
    .slice(0, 12);
}

export async function verifyAiCredential(
  credentials: Record<string, unknown>,
): Promise<VerifiedCredential> {
  const connection = await aiRuntime().verify(credentials);
  if (!connection) {
    const apiKey =
      typeof credentials.apiKey === 'string' ? credentials.apiKey : '';
    return {
      externalAccountId: `key-${fingerprint([apiKey])}`,
      displayName: 'AI (deterministic, offline)',
    };
  }
  return {
    externalAccountId: `key-${fingerprint([
      connection.provider,
      connection.baseUrl,
      connection.model,
      connection.apiKey,
    ])}`,
    displayName: `${AI_PROVIDERS[connection.provider].label} · ${connection.model}`,
  };
}

export const aiApp: AppDefinition = {
  id: 'ai',
  name: 'AI',
  auth: {
    type: 'api_key',
    fields: [
      {
        key: 'provider',
        label: 'Provider',
        type: 'select',
        default: 'anthropic',
        choices: providerChoices,
        helpText:
          'The company that issued the key. Pick "Other (OpenAI-compatible)" for any service that speaks the OpenAI chat completions API.',
      },
      {
        key: 'apiKey',
        label: 'API key',
        type: 'string',
        required: true,
        secret: true,
        helpText:
          "Create one in your provider's console. When the server runs the deterministic model, any value works and nothing leaves the machine.",
      },
      {
        key: 'model',
        label: 'Model',
        type: 'string',
        helpText:
          'The model id exactly as your provider names it. Optional for Anthropic, where the server default is used.',
      },
      {
        key: 'baseUrl',
        label: 'Base URL',
        type: 'string',
        helpText:
          'Only for "Other (OpenAI-compatible)": the API root that ends before /chat/completions, for example https://example.com/v1. It must be a public https address.',
      },
    ],
  },
  verify: verifyAiCredential,
  triggers: {},
  actions: {
    [classify.key]: classify,
    [extract.key]: extract,
    [multimodal.key]: multimodal,
  },
};
