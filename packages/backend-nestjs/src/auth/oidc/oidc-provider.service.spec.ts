import { ConnectionCryptoService } from '../../connections/connection-crypto.service';
import { OidcProviderService } from './oidc-provider.service';

const crypto = new ConnectionCryptoService();
const SECRET = 'gh-secret-value';

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'provider-1',
    name: 'Example',
    issuer: 'https://issuer.example.com',
    clientId: 'client-1',
    clientSecret: null,
    clientSecretEnc: null,
    clientSecretKeyVersion: null,
    scopes: 'openid profile email',
    enabled: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function service(prisma: unknown): OidcProviderService {
  return new OidcProviderService(prisma as never, crypto);
}

describe('OidcProviderService client secret storage', () => {
  const saved = { ...process.env };

  beforeEach(() => {
    process.env.CONNECTION_KEY = Buffer.alloc(32, 7).toString('base64');
    process.env.CONNECTION_KEY_VERSION = '1';
    delete process.env.CONNECTION_KEYS_PREVIOUS;
  });

  afterEach(() => {
    process.env = { ...saved };
  });

  it('encrypts the secret on create and never writes plaintext', async () => {
    const create = jest.fn(
      async ({ data }: { data: Record<string, unknown> }) => row(data),
    );
    const prisma = {
      oidcProvider: {
        findFirst: jest.fn(async () => null),
        create,
      },
    };

    const record = await service(prisma).create({
      name: 'Example',
      issuer: 'https://issuer.example.com',
      clientId: 'client-1',
      clientSecret: SECRET,
    });

    const data = create.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.clientSecret).toBeNull();
    expect(data.clientSecretEnc).toBeInstanceOf(Uint8Array);
    expect(
      Buffer.from(data.clientSecretEnc as Uint8Array).includes(
        Buffer.from(SECRET),
      ),
    ).toBe(false);
    expect(data.clientSecretKeyVersion).toBe(1);
    expect(record.clientSecret).toBe(SECRET);
  });

  it('decrypts the stored secret when reading a provider', async () => {
    const encrypted = crypto.encryptSecret(SECRET);
    const prisma = {
      oidcProvider: {
        findUnique: jest.fn(async () =>
          row({
            clientSecretEnc: encrypted.secretEnc,
            clientSecretKeyVersion: encrypted.keyVersion,
          }),
        ),
      },
    };

    const record = await service(prisma).findById('provider-1');
    expect(record?.clientSecret).toBe(SECRET);
  });

  it('still reads a legacy plaintext row until it is backfilled', async () => {
    const prisma = {
      oidcProvider: {
        findUnique: jest.fn(async () => row({ clientSecret: 'legacy-secret' })),
      },
    };

    const record = await service(prisma).findById('provider-1');
    expect(record?.clientSecret).toBe('legacy-secret');
  });

  it('clears the encrypted secret when updated with null', async () => {
    const update = jest.fn(
      async ({ data }: { data: Record<string, unknown> }) => row(data),
    );
    const prisma = {
      oidcProvider: {
        findUnique: jest.fn(async () => row({ clientSecret: 'legacy-secret' })),
        update,
      },
    };

    const record = await service(prisma).update('provider-1', {
      clientSecret: null,
    });

    const data = update.mock.calls[0][0].data as Record<string, unknown>;
    expect(data).toEqual({
      clientSecret: null,
      clientSecretEnc: null,
      clientSecretKeyVersion: null,
    });
    expect(record.clientSecret).toBeNull();
  });

  it('re-encrypts when updated with a new secret', async () => {
    const update = jest.fn(
      async ({ data }: { data: Record<string, unknown> }) => row(data),
    );
    const prisma = {
      oidcProvider: {
        findUnique: jest.fn(async () => row()),
        update,
      },
    };

    const record = await service(prisma).update('provider-1', {
      clientSecret: 'new-secret',
    });

    expect(record.clientSecret).toBe('new-secret');
    const data = update.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.clientSecret).toBeNull();
    expect(
      Buffer.from(data.clientSecretEnc as Uint8Array).includes(
        Buffer.from('new-secret'),
      ),
    ).toBe(false);
  });
});
