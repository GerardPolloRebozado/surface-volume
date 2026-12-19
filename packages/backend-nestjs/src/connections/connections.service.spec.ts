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
