import {
  ConnectionCryptoService,
  CredentialDecryptError,
  CredentialKeyringError,
  isCredentialReadError,
  loadKeyring,
} from './connection-crypto.service';
import { planAadBinding, planRotation } from './key-rotation';

const oldKey = Buffer.alloc(32, 1).toString('base64');
const newKey = Buffer.alloc(32, 2).toString('base64');
const token = 'SECCRYPTO_PROBE_token_value';

function withEnv(env: Record<string, string | undefined>): void {
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
}

describe('ConnectionCryptoService', () => {
  const saved = { ...process.env };
  const crypto = new ConnectionCryptoService();

  afterEach(() => {
    process.env = { ...saved };
  });

  it('stores ciphertext that does not contain the token', () => {
    withEnv({ CONNECTION_KEY: oldKey, CONNECTION_KEY_VERSION: '1' });
    const { credentialsEnc, keyVersion } = crypto.encrypt({
      accessToken: token,
    });

    expect(keyVersion).toBe(1);
    expect(credentialsEnc.includes(Buffer.from(token))).toBe(false);
    expect(credentialsEnc.toString('base64')).not.toContain(token);
  });

  it('refuses a blob with one altered byte without echoing the token', () => {
    withEnv({ CONNECTION_KEY: oldKey, CONNECTION_KEY_VERSION: '1' });
    const blob = crypto.encrypt({ accessToken: token }).credentialsEnc;

    for (const index of [0, 12, 28, blob.length - 1]) {
      const tampered = Buffer.from(blob);
      tampered[index] ^= 0x01;
      let caught: unknown;
      try {
        crypto.decrypt(tampered, 1);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(CredentialDecryptError);
      expect((caught as Error).message).toBe(
        'Stored credentials failed the integrity check; verify the configured keys before reconnecting the account',
      );
      expect((caught as Error).message).not.toContain(token);
    }
  });

  it('decrypts a blob written with a previous key after rotation', () => {
    withEnv({ CONNECTION_KEY: oldKey, CONNECTION_KEY_VERSION: '1' });
    const old = crypto.encrypt({ accessToken: token });

    withEnv({
      CONNECTION_KEY: newKey,
      CONNECTION_KEY_VERSION: '2',
      CONNECTION_KEYS_PREVIOUS: `1:${oldKey}`,
    });

    expect(crypto.decrypt(old.credentialsEnc, old.keyVersion)).toEqual({
      accessToken: token,
    });
    expect(crypto.encrypt({ accessToken: token }).keyVersion).toBe(2);
  });

  it('reports a missing key as an operator keyring error, not a dead credential', () => {
    withEnv({ CONNECTION_KEY: oldKey, CONNECTION_KEY_VERSION: '1' });
    const old = crypto.encrypt({ accessToken: token });

    withEnv({
      CONNECTION_KEY: newKey,
      CONNECTION_KEY_VERSION: '2',
      CONNECTION_KEYS_PREVIOUS: undefined,
    });

    expect(() => crypto.decrypt(old.credentialsEnc, old.keyVersion)).toThrow(
      new CredentialKeyringError(
        'No decryption key is configured for key version 1; restore it in CONNECTION_KEYS_PREVIOUS',
      ),
    );
  });

  it('distinguishes keyring errors from integrity failures', () => {
    expect(isCredentialReadError(new CredentialKeyringError('missing'))).toBe(
      true,
    );
    expect(isCredentialReadError(new CredentialDecryptError('tampered'))).toBe(
      true,
    );
    expect(isCredentialReadError(new Error('provider 401'))).toBe(false);
  });

  it('does not decrypt a version-1 blob with the version-2 key', () => {
    withEnv({ CONNECTION_KEY: oldKey, CONNECTION_KEY_VERSION: '1' });
    const old = crypto.encrypt({ accessToken: token });

    withEnv({
      CONNECTION_KEY: newKey,
      CONNECTION_KEY_VERSION: '2',
      CONNECTION_KEYS_PREVIOUS: undefined,
    });

    expect(() => crypto.decrypt(old.credentialsEnc, 2)).toThrow(
      CredentialDecryptError,
    );
  });

  it('round-trips a text secret without storing it in plain sight', () => {
    withEnv({ CONNECTION_KEY: oldKey, CONNECTION_KEY_VERSION: '1' });
    const { secretEnc, keyVersion } = crypto.encryptSecret(token);

    expect(keyVersion).toBe(1);
    expect(Buffer.from(secretEnc).includes(Buffer.from(token))).toBe(false);
    expect(crypto.decryptSecret(secretEnc, keyVersion)).toBe(token);
  });

  it('decrypts a secret written with a previous key after rotation', () => {
    withEnv({ CONNECTION_KEY: oldKey, CONNECTION_KEY_VERSION: '1' });
    const old = crypto.encryptSecret(token);

    withEnv({
      CONNECTION_KEY: newKey,
      CONNECTION_KEY_VERSION: '2',
      CONNECTION_KEYS_PREVIOUS: `1:${oldKey}`,
    });

    expect(crypto.decryptSecret(old.secretEnc, old.keyVersion)).toBe(token);
  });

  it('refuses a tampered secret without echoing it', () => {
    withEnv({ CONNECTION_KEY: oldKey, CONNECTION_KEY_VERSION: '1' });
    const tampered = Buffer.from(crypto.encryptSecret(token).secretEnc);
    tampered[tampered.length - 1] ^= 0x01;

    let caught: unknown;
    try {
      crypto.decryptSecret(tampered, 1);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CredentialDecryptError);
    expect((caught as Error).message).not.toContain(token);
  });

  it('binds connection credentials to their row identity', () => {
    withEnv({ CONNECTION_KEY: oldKey, CONNECTION_KEY_VERSION: '1' });
    const identity = {
      userId: 'user-1',
      appId: 'slack',
      externalAccountId: 'team-1',
    };
    const { credentialsEnc, keyVersion } = crypto.encryptForConnection(
      identity,
      { accessToken: token },
    );

    expect(
      crypto.decryptForConnection(identity, credentialsEnc, keyVersion),
    ).toEqual({
      accessToken: token,
    });
    expect(
      crypto.isBoundToConnection(identity, credentialsEnc, keyVersion),
    ).toBe(true);
    const otherRow = { ...identity, userId: 'user-2' };
    expect(() =>
      crypto.decryptForConnection(otherRow, credentialsEnc, keyVersion),
    ).toThrow(CredentialDecryptError);
    expect(
      crypto.isBoundToConnection(otherRow, credentialsEnc, keyVersion),
    ).toBe(false);
  });

  it('still reads legacy unbound connection credentials', () => {
    withEnv({ CONNECTION_KEY: oldKey, CONNECTION_KEY_VERSION: '1' });
    const legacy = crypto.encrypt({ accessToken: token });
    const identity = {
      userId: 'user-1',
      appId: 'slack',
      externalAccountId: 'team-1',
    };

    expect(
      crypto.decryptForConnection(
        identity,
        legacy.credentialsEnc,
        legacy.keyVersion,
      ),
    ).toEqual({ accessToken: token });
    expect(
      crypto.isBoundToConnection(
        identity,
        legacy.credentialsEnc,
        legacy.keyVersion,
      ),
    ).toBe(false);
  });
});

describe('loadKeyring', () => {
  it('requires CONNECTION_KEY', () => {
    expect(() => loadKeyring({})).toThrow(CredentialKeyringError);
    expect(() => loadKeyring({})).toThrow('CONNECTION_KEY is not set');
  });

  it('rejects a short key', () => {
    expect(() =>
      loadKeyring({ CONNECTION_KEY: Buffer.alloc(16).toString('base64') }),
    ).toThrow(CredentialKeyringError);
    expect(() =>
      loadKeyring({ CONNECTION_KEY: Buffer.alloc(16).toString('base64') }),
    ).toThrow('CONNECTION_KEY must be 32 bytes');
  });

  it('rejects a malformed previous key entry', () => {
    expect(() =>
      loadKeyring({ CONNECTION_KEY: newKey, CONNECTION_KEYS_PREVIOUS: oldKey }),
    ).toThrow(CredentialKeyringError);
  });

  it('lets the current key win over a previous entry with the same version', () => {
    const ring = loadKeyring({
      CONNECTION_KEY: newKey,
      CONNECTION_KEY_VERSION: '2',
      CONNECTION_KEYS_PREVIOUS: `1:${oldKey}, 2:${oldKey}`,
    });

    expect(ring.currentVersion).toBe(2);
    expect(ring.keys.get(2)?.toString('base64')).toBe(newKey);
    expect(ring.keys.get(1)?.toString('base64')).toBe(oldKey);
  });
});

describe('planRotation', () => {
  const saved = { ...process.env };
  const crypto = new ConnectionCryptoService();

  afterEach(() => {
    process.env = { ...saved };
  });

  it('re-encrypts old rows with the current key and reports unreadable ones', () => {
    withEnv({ CONNECTION_KEY: oldKey, CONNECTION_KEY_VERSION: '1' });
    const old = crypto.encrypt({ accessToken: token }).credentialsEnc;
    const tampered = Buffer.from(old);
    tampered[tampered.length - 1] ^= 0x01;

    withEnv({
      CONNECTION_KEY: newKey,
      CONNECTION_KEY_VERSION: '2',
      CONNECTION_KEYS_PREVIOUS: `1:${oldKey}`,
    });
    const current = crypto.encrypt({ accessToken: token }).credentialsEnc;

    const plan = planRotation(
      [
        { id: 'old', blob: old, keyVersion: 1 },
        { id: 'current', blob: current, keyVersion: 2 },
        { id: 'tampered', blob: tampered, keyVersion: 1 },
      ],
      crypto,
    );

    expect(plan.current).toBe(1);
    expect(
      plan.updates.map((row) => [row.id, row.previousVersion, row.keyVersion]),
    ).toEqual([['old', 1, 2]]);
    expect(plan.failures).toEqual([
      {
        id: 'tampered',
        message:
          'Stored credentials failed the integrity check; verify the configured keys before reconnecting the account',
      },
    ]);

    withEnv({ CONNECTION_KEYS_PREVIOUS: undefined });
    expect(crypto.decrypt(plan.updates[0].blob, 2)).toEqual({
      accessToken: token,
    });
  });

  it('binds connection rows while rotating them', () => {
    const identity = {
      userId: 'user-1',
      appId: 'slack',
      externalAccountId: 'team-1',
    };
    withEnv({ CONNECTION_KEY: oldKey, CONNECTION_KEY_VERSION: '1' });
    const oldBound = crypto.encryptForConnection(identity, {
      accessToken: token,
    });
    const legacyCurrent = crypto.encrypt({ accessToken: token });

    withEnv({
      CONNECTION_KEY: newKey,
      CONNECTION_KEY_VERSION: '2',
      CONNECTION_KEYS_PREVIOUS: `1:${oldKey}`,
    });
    const boundCurrent = crypto.encryptForConnection(identity, {
      accessToken: token,
    });

    const plan = planRotation(
      [
        {
          id: 'old-bound',
          blob: oldBound.credentialsEnc,
          keyVersion: 1,
          connection: identity,
        },
        {
          id: 'legacy-current',
          blob: legacyCurrent.credentialsEnc,
          keyVersion: 1,
          connection: identity,
        },
        {
          id: 'bound-current',
          blob: boundCurrent.credentialsEnc,
          keyVersion: 2,
          connection: identity,
        },
      ],
      crypto,
    );

    expect(plan.current).toBe(1);
    expect(plan.failures).toEqual([]);
    expect(
      plan.updates.map((row) => [row.id, row.previousVersion, row.keyVersion]),
    ).toEqual([
      ['old-bound', 1, 2],
      ['legacy-current', 1, 2],
    ]);
    for (const update of plan.updates) {
      expect(
        crypto.decryptForConnection(identity, update.blob, update.keyVersion),
      ).toEqual({ accessToken: token });
      expect(() =>
        crypto.decryptForConnection(
          { ...identity, userId: 'user-2' },
          update.blob,
          update.keyVersion,
        ),
      ).toThrow(CredentialDecryptError);
    }
  });

  it('plans AAD binding for legacy rows at the current key', () => {
    withEnv({ CONNECTION_KEY: oldKey, CONNECTION_KEY_VERSION: '1' });
    const identity = {
      userId: 'user-1',
      appId: 'slack',
      externalAccountId: 'team-1',
    };
    const bound = crypto.encryptForConnection(identity, {
      accessToken: token,
    });
    const legacy = crypto.encrypt({ accessToken: token });
    const tampered = Buffer.from(legacy.credentialsEnc);
    tampered[tampered.length - 1] ^= 0x01;

    const plan = planAadBinding(
      [
        {
          id: 'bound',
          blob: bound.credentialsEnc,
          keyVersion: 1,
          connection: identity,
        },
        {
          id: 'legacy',
          blob: legacy.credentialsEnc,
          keyVersion: 1,
          connection: identity,
        },
        {
          id: 'tampered',
          blob: tampered,
          keyVersion: 1,
          connection: identity,
        },
      ],
      crypto,
    );

    expect(plan.current).toBe(1);
    expect(plan.updates.map((row) => row.id)).toEqual(['legacy']);
    expect(plan.failures.map((row) => row.id)).toEqual(['tampered']);
    expect(
      crypto.decryptForConnection(
        identity,
        plan.updates[0].blob,
        plan.updates[0].keyVersion,
      ),
    ).toEqual({ accessToken: token });
  });
});
