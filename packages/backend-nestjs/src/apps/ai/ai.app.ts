import { createHash } from 'node:crypto';
import type { AppDefinition, VerifiedCredential } from '../../workflow';
import { classify } from './actions/classify';
import { extract } from './actions/extract';
import { aiRuntime } from './ai.runtime';

async function verifyCredential(
  credentials: Record<string, unknown>,
): Promise<VerifiedCredential> {
  const apiKey =
    typeof credentials.apiKey === 'string' ? credentials.apiKey : '';
  const runtime = aiRuntime();
  await runtime.model.verify(apiKey);
  const fingerprint = createHash('sha256')
    .update(apiKey)
    .digest('hex')
    .slice(0, 12);
  return {
    externalAccountId: `key-${fingerprint}`,
    displayName:
      runtime.model.provider === 'anthropic'
        ? 'Anthropic API key'
        : 'AI (deterministic, offline)',
  };
}

export const aiApp: AppDefinition = {
  id: 'ai',
  name: 'AI',
  auth: {
    type: 'api_key',
    fields: [
      {
        key: 'apiKey',
        label: 'Anthropic API key',
        type: 'string',
        required: true,
        secret: true,
        helpText:
          'Create one in the Claude Console under API keys. When the server runs the deterministic model, any value works and nothing leaves the machine.',
      },
    ],
  },
  verify: verifyCredential,
  triggers: {},
  actions: { [classify.key]: classify, [extract.key]: extract },
};
