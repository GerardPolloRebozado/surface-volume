import type { CustomConnectorService } from '../custom-connectors/custom-connector.service';
import type { PrismaService } from '../prisma/prisma.service';
import {
  ConnectionCryptoService,
  CredentialKeyringError,
} from './connection-crypto.service';
import { ConnectionsService } from './connections.service';

const token = 'SECCRYPTO_PROBE_token_value';

describe('ConnectionsService.test with an unreadable credential', () => {
  const saved = { ...process.env };

  afterEach(() => {
    process.env = { ...saved };
  });

  function serviceWith(blob: Uint8Array, keyVersion: number) {
    const prisma = {
      connection: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'connection-1',
          userId: 'user-1',
          appId: 'mastodon',
          displayName: 'probe@mastodon.example',
          credentialsEnc: blob,
          keyVersion,
        }),
      },
    };
    const crypto = new ConnectionCryptoService();
    const service = new ConnectionsService(
      prisma as unknown as PrismaService,
      crypto,
      {} as CustomConnectorService,
    );
    const rejected = jest
      .spyOn(service, 'markCredentialRejected')
      .mockResolvedValue();
    return { service, rejected };
  }

  it('refuses a tampered blob without disabling the connection', async () => {
    process.env.CONNECTION_KEY = Buffer.alloc(32, 3).toString('base64');
    process.env.CONNECTION_KEY_VERSION = '1';
    const crypto = new ConnectionCryptoService();
    const blob = crypto.encrypt({
      instanceUrl: 'https://mastodon.example',
      accessToken: token,
    }).credentialsEnc;
    blob[blob.length - 1] ^= 0x01;

    const { service, rejected } = serviceWith(new Uint8Array(blob), 1);

    const result = await service.test('user-1', 'connection-1');

    expect(result).toEqual({
      ok: false,
      account: 'probe@mastodon.example',
      message:
        'Stored credentials failed the integrity check; verify the configured keys before reconnecting the account',
    });
    expect(rejected).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain(token);
  });

  it('reports a missing key without disabling the connection', async () => {
    process.env.CONNECTION_KEY = Buffer.alloc(32, 3).toString('base64');
    process.env.CONNECTION_KEY_VERSION = '2';
    const ctor = jest
      .spyOn(ConnectionCryptoService.prototype, 'decrypt')
      .mockImplementation(() => {
        throw new CredentialKeyringError(
          'No decryption key is configured for key version 1; restore it in CONNECTION_KEYS_PREVIOUS',
        );
      });

    try {
      const { service, rejected } = serviceWith(new Uint8Array(), 1);
      const result = await service.test('user-1', 'connection-1');

      expect(result).toEqual({
        ok: false,
        account: 'probe@mastodon.example',
        message:
          'No decryption key is configured for key version 1; restore it in CONNECTION_KEYS_PREVIOUS',
      });
      expect(rejected).not.toHaveBeenCalled();
    } finally {
      ctor.mockRestore();
    }
  });
});

describe('ConnectionsService scheduled refresh and provider revoke', () => {
  const saved = { ...process.env };
  const crypto = new ConnectionCryptoService();

  afterEach(() => {
    process.env = { ...saved };
    jest.restoreAllMocks();
  });

  function encryptedRow(appId: string, credentials: Record<string, string>) {
    const encrypted = crypto.encrypt(credentials);
    return {
      id: 'connection-1',
      userId: 'user-1',
      appId,
      displayName: 'Probe',
      externalAccountId: 'ada@example.com',
      authType: 'oauth2',
      status: 'active',
      credentialsEnc: new Uint8Array(encrypted.credentialsEnc),
      keyVersion: encrypted.keyVersion,
      expiresAt: new Date(Date.now() + 60_000),
    };
  }

  function serviceWith(prisma: Record<string, unknown>) {
    return new ConnectionsService(
      prisma as unknown as PrismaService,
      crypto,
      {} as CustomConnectorService,
    );
  }

  it('refreshes due connections ahead of expiry and stores the new token', async () => {
    process.env.CONNECTION_KEY = Buffer.alloc(32, 3).toString('base64');
    process.env.CONNECTION_KEY_VERSION = '1';
    process.env.SPOTIFY_CLIENT_ID = 'cid';
    const row = encryptedRow('spotify', {
      refreshToken: 'r1',
      accessToken: 'a1',
    });
    const update = jest.fn(
      async (_args: { data: Record<string, unknown> }) => {
        void _args;
        return {};
      },
    );
    const prisma = {
      connection: {
        findMany: jest.fn(async () => [row]),
        update,
      },
    };
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ access_token: 'a2', expires_in: 3600 }),
    } as Response);

    const result = await serviceWith(prisma).refreshDueConnections(new Date());

    expect(result).toEqual({ checked: 1, refreshed: 1, failed: 0 });
    const data = update.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.status).toBe('active');
    expect(data.lastError).toBeNull();
    expect(
      crypto.decrypt(
        data.credentialsEnc as Uint8Array,
        data.keyVersion as number,
      ),
    ).toEqual({ refreshToken: 'r1', accessToken: 'a2' });
  });

  it('marks the credential rejected when the provider refuses the refresh', async () => {
    process.env.CONNECTION_KEY = Buffer.alloc(32, 3).toString('base64');
    process.env.CONNECTION_KEY_VERSION = '1';
    process.env.SPOTIFY_CLIENT_ID = 'cid';
    const row = encryptedRow('spotify', {
      refreshToken: 'r1',
      accessToken: 'a1',
    });
    const prisma = {
      connection: {
        findMany: jest.fn(async () => [row]),
        update: jest.fn(async () => ({})),
      },
    };
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({}),
    } as Response);
    const service = serviceWith(prisma);
    const rejected = jest
      .spyOn(service, 'markCredentialRejected')
      .mockResolvedValue();

    const result = await service.refreshDueConnections(new Date());

    expect(result).toEqual({ checked: 1, refreshed: 0, failed: 1 });
    expect(rejected).toHaveBeenCalledWith(
      'connection-1',
      expect.stringContaining('rejected the refresh token'),
    );
  });

  it('revokes the provider token before locally revoking on disconnect', async () => {
    process.env.CONNECTION_KEY = Buffer.alloc(32, 3).toString('base64');
    process.env.CONNECTION_KEY_VERSION = '1';
    const row = encryptedRow('gmail', {
      refreshToken: 'r1',
      accessToken: 'a1',
    });
    const txUpdate = jest.fn(async () => ({}));
    const tx = {
      connection: { update: txUpdate },
      workflowTrigger: {
        findMany: jest.fn(async () => []),
        updateMany: jest.fn(async () => ({ count: 0 })),
      },
      workflowConnection: { findMany: jest.fn(async () => []) },
      workflow: { updateMany: jest.fn(async () => ({ count: 0 })) },
    };
    const prisma = {
      connection: {
        findFirst: jest.fn(async () => row),
      },
      $transaction: jest.fn(async (callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({}),
    } as Response);

    await serviceWith(prisma).revoke('user-1', 'connection-1');

    expect(String(fetchSpy.mock.calls[0][0])).toContain(
      'https://oauth2.googleapis.com/revoke',
    );
    expect(txUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'revoked' }),
      }),
    );
  });
});
