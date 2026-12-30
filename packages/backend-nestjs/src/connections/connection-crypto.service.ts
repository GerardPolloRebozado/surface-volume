import { Injectable } from '@nestjs/common';
import {
  decryptJson,
  decryptText,
  encryptJson,
  encryptText,
} from './connection-cipher';

export class CredentialKeyringError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CredentialKeyringError';
  }
}

export class CredentialDecryptError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CredentialDecryptError';
  }
}

export type CredentialReadError =
  CredentialKeyringError | CredentialDecryptError;

export function isCredentialReadError(
  error: unknown,
): error is CredentialReadError {
  return (
    error instanceof CredentialKeyringError ||
    error instanceof CredentialDecryptError
  );
}

export interface ConnectionKeyring {
  currentVersion: number;
  keys: Map<number, Buffer>;
}

export interface ConnectionIdentity {
  userId: string;
  appId: string;
  externalAccountId: string;
}

export function connectionAad(identity: ConnectionIdentity): string {
  return `${identity.userId}\n${identity.appId}\n${identity.externalAccountId}`;
}

function parseKey(value: string, name: string): Buffer {
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32)
    throw new CredentialKeyringError(`${name} must be 32 bytes`);
  return key;
}

function parseVersion(value: string, name: string): number {
  const version = Number(value);
  if (!Number.isInteger(version) || version < 1) {
    throw new CredentialKeyringError(`${name} must be a positive integer`);
  }
  return version;
}

export function loadKeyring(env: NodeJS.ProcessEnv): ConnectionKeyring {
  const current = env.CONNECTION_KEY;
  if (!current) throw new CredentialKeyringError('CONNECTION_KEY is not set');

  const currentVersion = parseVersion(
    env.CONNECTION_KEY_VERSION ?? '1',
    'CONNECTION_KEY_VERSION',
  );
  const keys = new Map<number, Buffer>();

  for (const entry of (env.CONNECTION_KEYS_PREVIOUS ?? '').split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const separator = trimmed.indexOf(':');
    if (separator < 1) {
      throw new CredentialKeyringError(
        'CONNECTION_KEYS_PREVIOUS entries must be version:key',
      );
    }
    const version = parseVersion(
      trimmed.slice(0, separator),
      'CONNECTION_KEYS_PREVIOUS version',
    );
    keys.set(
      version,
      parseKey(trimmed.slice(separator + 1), 'CONNECTION_KEYS_PREVIOUS key'),
    );
  }

  keys.set(currentVersion, parseKey(current, 'CONNECTION_KEY'));
  return { currentVersion, keys };
}

@Injectable()
export class ConnectionCryptoService {
  private keyring(): ConnectionKeyring {
    return loadKeyring(process.env);
  }

  currentVersion(): number {
    return this.keyring().currentVersion;
  }

  encrypt(
    value: unknown,
    aad?: string,
  ): { credentialsEnc: Buffer; keyVersion: number } {
    const { currentVersion, keys } = this.keyring();
    return {
      credentialsEnc: encryptJson(
        keys.get(currentVersion) as Buffer,
        value,
        aad,
      ),
      keyVersion: currentVersion,
    };
  }

  decrypt(
    blob: Uint8Array,
    keyVersion?: number | null,
    aad?: string,
  ): Record<string, unknown> {
    const { currentVersion, keys } = this.keyring();
    const version = keyVersion ?? currentVersion;
    const key = keys.get(version);
    if (!key) {
      throw new CredentialKeyringError(
        `No decryption key is configured for key version ${version}; restore it in CONNECTION_KEYS_PREVIOUS`,
      );
    }

    try {
      return decryptJson(key, blob, aad);
    } catch {
      throw new CredentialDecryptError(
        'Stored credentials failed the integrity check; verify the configured keys before reconnecting the account',
      );
    }
  }

  encryptForConnection(
    identity: ConnectionIdentity,
    value: unknown,
  ): { credentialsEnc: Buffer; keyVersion: number } {
    return this.encrypt(value, connectionAad(identity));
  }

  decryptForConnection(
    identity: ConnectionIdentity,
    blob: Uint8Array,
    keyVersion?: number | null,
  ): Record<string, unknown> {
    try {
      return this.decrypt(blob, keyVersion, connectionAad(identity));
    } catch (error) {
      if (!(error instanceof CredentialDecryptError)) throw error;
      // Legacy rows were encrypted without AAD. They stay readable until
      // scripts/bind-connection-aad re-encrypts them; AAD-bound blobs
      // cannot be decrypted by the legacy path, so a bound ciphertext
      // copied to another row still fails.
      return this.decrypt(blob, keyVersion);
    }
  }

  isBoundToConnection(
    identity: ConnectionIdentity,
    blob: Uint8Array,
    keyVersion?: number | null,
  ): boolean {
    try {
      this.decrypt(blob, keyVersion, connectionAad(identity));
      return true;
    } catch (error) {
      if (error instanceof CredentialDecryptError) return false;
      throw error;
    }
  }

  encryptSecret(secret: string): {
    secretEnc: Uint8Array<ArrayBuffer>;
    keyVersion: number;
  } {
    const { currentVersion, keys } = this.keyring();
    return {
      secretEnc: new Uint8Array(
        encryptText(keys.get(currentVersion) as Buffer, secret),
      ),
      keyVersion: currentVersion,
    };
  }

  decryptSecret(blob: Uint8Array, keyVersion?: number | null): string {
    const { currentVersion, keys } = this.keyring();
    const version = keyVersion ?? currentVersion;
    const key = keys.get(version);
    if (!key) {
      throw new CredentialKeyringError(
        `No decryption key is configured for key version ${version}; restore it in CONNECTION_KEYS_PREVIOUS`,
      );
    }

    try {
      return decryptText(key, blob);
    } catch {
      throw new CredentialDecryptError(
        'Stored secret failed the integrity check; verify the configured keys',
      );
    }
  }
}
