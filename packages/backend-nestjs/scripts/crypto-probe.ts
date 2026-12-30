/**
 * SEC-CRYPTO evidence probe. Driven by scripts/verify-crypto.sh at the repo
 * root; see docs/security/encryption-at-rest.md.
 *
 *   crypto-probe.ts seed            store a marker token the way the API does
 *   crypto-probe.ts seed-second     store a second row for the swap check
 *   crypto-probe.ts run             sign in, save a workflow, run it, wait
 *   crypto-probe.ts test            POST /connections/:id/test
 *   crypto-probe.ts check           decrypt the stored row with the env keyring
 *   crypto-probe.ts check-second    decrypt the second row with its identity
 *
 * Env: DATABASE_URL, CONNECTION_KEY[_VERSION], CONNECTION_KEYS_PREVIOUS,
 * SECCRYPTO_MARK (the synthetic token), SECCRYPTO_API (API base URL),
 * SECCRYPTO_INSTANCE (Mastodon base URL that will answer 401).
 * The marker is synthetic: it is never a working credential.
 */
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import { ConnectionCryptoService } from '../src/connections/connection-crypto.service';
import { PrismaClient } from '../src/generated/prisma/client';

const email = 'seccrypto-probe@example.com';
const password = 'seccrypto-probe-password';
const appId = 'mastodon';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

function prismaClient(): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: required('DATABASE_URL') }),
  });
}

async function probeConnection(prisma: PrismaClient) {
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  return prisma.connection.findFirstOrThrow({
    where: { userId: user.id, appId },
  });
}

async function seed(): Promise<void> {
  const mark = required('SECCRYPTO_MARK');
  const instanceUrl = required('SECCRYPTO_INSTANCE');
  const prisma = prismaClient();
  const crypto = new ConnectionCryptoService();
  try {
    const user = await prisma.user.create({
      data: {
        email,
        username: 'seccrypto-probe',
        passwordHash: await new PasswordHasher().hash(password),
        emailVerifiedAt: new Date(),
        status: 'active',
      },
    });
    const credentials = { instanceUrl, accessToken: mark };
    const encrypted = crypto.encryptForConnection(
      {
        userId: user.id,
        appId,
        externalAccountId: 'seccrypto-probe',
      },
      credentials,
    );
    const connection = await prisma.connection.create({
      data: {
        userId: user.id,
        appId,
        displayName: 'seccrypto-probe display name',
        externalAccountId: 'seccrypto-probe',
        authType: 'api_key',
        credentialsEnc: new Uint8Array(encrypted.credentialsEnc),
        keyVersion: encrypted.keyVersion,
      },
    });

    await prisma.$executeRawUnsafe(
      'create schema if not exists seccrypto_baseline',
    );
    await prisma.$executeRawUnsafe(
      'create table if not exists seccrypto_baseline.connections ' +
        '(id uuid primary key, app_id text, credentials jsonb)',
    );
    await prisma.$executeRawUnsafe(
      'insert into seccrypto_baseline.connections values ($1::uuid, $2, $3::jsonb)',
      connection.id,
      appId,
      JSON.stringify(credentials),
    );

    console.log(
      `connection ${connection.id} key_version ${encrypted.keyVersion}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

async function api<T>(
  method: string,
  path: string,
  token?: string,
  body?: unknown,
): Promise<{ status: number; body: T }> {
  const response = await fetch(`${required('SECCRYPTO_API')}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : undefined) as T,
  };
}

async function signIn(): Promise<string> {
  const response = await api<{ accessToken: string }>(
    'POST',
    '/auth/sign-in',
    undefined,
    {
      email,
      password,
    },
  );
  if (response.status !== 200)
    throw new Error(`sign-in returned ${response.status}`);
  return response.body.accessToken;
}

interface RunStepView {
  nodeId: string;
  status: string;
  errorKind?: string | null;
  error?: unknown;
  errorMessage?: string | null;
}

async function run(): Promise<void> {
  const prisma = prismaClient();
  const connection = await probeConnection(prisma).finally(() =>
    prisma.$disconnect(),
  );
  const token = await signIn();

  const created = await api<{ id: string }>('POST', '/workflows', token, {
    name: 'SEC-CRYPTO probe',
    description: 'Posts with the stored credential; the provider answers 401',
  });
  await api('PUT', `/workflows/${created.body.id}`, token, {
    name: 'SEC-CRYPTO probe',
    description: 'Posts with the stored credential; the provider answers 401',
    definition: {
      trigger: {
        id: 'trigger',
        appId: 'timer',
        triggerKey: 'every_interval',
        inputs: { interval_minutes: 60 },
      },
      nodes: [
        {
          id: 'post',
          type: 'action',
          appId,
          actionKey: 'post_status',
          credentialId: connection.id,
          inputs: { status: 'SEC-CRYPTO probe', visibility: 'direct' },
        },
      ],
      links: [{ id: 'l1', from: 'trigger', to: 'post' }],
    },
  });
  const started = await api<{ runId: string }>(
    'POST',
    `/workflows/${created.body.id}/run`,
    token,
  );
  if (started.status >= 300) {
    throw new Error(
      `run returned ${started.status}: ${JSON.stringify(started.body)}`,
    );
  }

  for (let attempt = 0; attempt < 60; attempt += 1) {
    const detail = await api<{ status: string; steps: RunStepView[] }>(
      'GET',
      `/runs/${started.body.runId}`,
      token,
    );
    if (!['queued', 'running'].includes(detail.body.status)) {
      console.log(`run ${started.body.runId} status ${detail.body.status}`);
      for (const step of detail.body.steps) {
        console.log(
          `  step ${step.nodeId} ${step.status} ${step.errorKind ?? ''} ${
            step.errorMessage ?? (step.error ? JSON.stringify(step.error) : '')
          }`.trimEnd(),
        );
      }
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('run did not finish within 30 s');
}

async function test(): Promise<void> {
  const prisma = prismaClient();
  const connection = await probeConnection(prisma).finally(() =>
    prisma.$disconnect(),
  );
  const token = await signIn();
  const response = await api<unknown>(
    'POST',
    `/connections/${connection.id}/test`,
    token,
  );
  console.log(
    `POST /connections/:id/test -> ${response.status} ${JSON.stringify(response.body)}`,
  );
}

async function seedSecond(): Promise<void> {
  const mark = required('SECCRYPTO_MARK');
  const instanceUrl = required('SECCRYPTO_INSTANCE');
  const prisma = prismaClient();
  const crypto = new ConnectionCryptoService();
  try {
    const user = await prisma.user.create({
      data: {
        email: 'seccrypto-probe-2@example.com',
        username: 'seccrypto-probe-2',
        passwordHash: await new PasswordHasher().hash(password),
        emailVerifiedAt: new Date(),
        status: 'active',
      },
    });
    const credentials = { instanceUrl, accessToken: mark };
    const encrypted = crypto.encryptForConnection(
      {
        userId: user.id,
        appId,
        externalAccountId: 'seccrypto-probe-2',
      },
      credentials,
    );
    const connection = await prisma.connection.create({
      data: {
        userId: user.id,
        appId,
        displayName: 'seccrypto-probe second display name',
        externalAccountId: 'seccrypto-probe-2',
        authType: 'api_key',
        credentialsEnc: new Uint8Array(encrypted.credentialsEnc),
        keyVersion: encrypted.keyVersion,
      },
    });
    console.log(
      `connection ${connection.id} key_version ${encrypted.keyVersion}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

async function checkRow(connection: {
  credentialsEnc: Uint8Array;
  keyVersion: number;
  userId: string;
  appId: string;
  externalAccountId: string;
}): Promise<void> {
  const mark = required('SECCRYPTO_MARK');
  try {
    const value = new ConnectionCryptoService().decryptForConnection(
      {
        userId: connection.userId,
        appId: connection.appId,
        externalAccountId: connection.externalAccountId,
      },
      connection.credentialsEnc,
      connection.keyVersion,
    );
    console.log(
      `key_version ${connection.keyVersion}, decrypts with the configured keyring: ` +
        `${value.accessToken === mark ? 'token matches the marker' : 'token differs'}`,
    );
  } catch (error) {
    console.log(
      `refused: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
  }
}

async function check(): Promise<void> {
  const prisma = prismaClient();
  try {
    await checkRow(await probeConnection(prisma));
  } finally {
    await prisma.$disconnect();
  }
}

async function checkSecond(): Promise<void> {
  const prisma = prismaClient();
  try {
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: 'seccrypto-probe-2@example.com' },
    });
    const connection = await prisma.connection.findFirstOrThrow({
      where: { userId: user.id, appId },
    });
    await checkRow(connection);
  } finally {
    await prisma.$disconnect();
  }
}

const commands: Record<string, () => Promise<void>> = {
  seed,
  'seed-second': seedSecond,
  run,
  test,
  check,
  'check-second': checkSecond,
};
const command = commands[process.argv[2] ?? ''];
if (!command) {
  console.error(`usage: crypto-probe.ts ${Object.keys(commands).join('|')}`);
  process.exit(2);
}
command().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
