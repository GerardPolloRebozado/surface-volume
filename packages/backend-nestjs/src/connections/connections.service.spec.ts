import type { CustomConnectorService } from '../custom-connectors/custom-connector.service';
import type { PrismaService } from '../prisma/prisma.service';
import { ConnectionCryptoService } from './connection-crypto.service';
import { ConnectionsService } from './connections.service';

const token = 'SECCRYPTO_PROBE_token_value';

describe('ConnectionsService.test with a tampered blob', () => {
  const saved = { ...process.env };

  afterEach(() => {
    process.env = { ...saved };
  });

  it('refuses the credential and disables the connection', async () => {
    process.env.CONNECTION_KEY = Buffer.alloc(32, 3).toString('base64');
    process.env.CONNECTION_KEY_VERSION = '1';
    const crypto = new ConnectionCryptoService();
    const blob = crypto.encrypt({
      instanceUrl: 'https://mastodon.example',
      accessToken: token,
    }).credentialsEnc;
    blob[blob.length - 1] ^= 0x01;

    const prisma = {
      connection: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'connection-1',
          userId: 'user-1',
          appId: 'mastodon',
          displayName: 'probe@mastodon.example',
          credentialsEnc: new Uint8Array(blob),
          keyVersion: 1,
        }),
      },
    };
    const service = new ConnectionsService(
      prisma as unknown as PrismaService,
      crypto,
      {} as CustomConnectorService,
    );
    const rejected = jest
      .spyOn(service, 'markCredentialRejected')
      .mockResolvedValue();

    const result = await service.test('user-1', 'connection-1');

    expect(result).toEqual({
      ok: false,
      account: 'probe@mastodon.example',
      message:
        'Stored credentials failed the integrity check; reconnect the account',
    });
    expect(rejected).toHaveBeenCalledWith(
      'connection-1',
      'Stored credentials failed the integrity check; reconnect the account',
    );
    expect(JSON.stringify(result)).not.toContain(token);
  });
});
