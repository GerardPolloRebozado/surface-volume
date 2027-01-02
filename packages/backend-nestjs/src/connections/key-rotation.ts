import type {
  ConnectionCryptoService,
  ConnectionIdentity,
} from './connection-crypto.service';

export interface EncryptedRow {
  id: string;
  blob: Uint8Array;
  keyVersion: number | null;
  connection?: ConnectionIdentity;
}

export interface BoundEncryptedRow extends EncryptedRow {
  connection: ConnectionIdentity;
}

export interface ReencryptedRow {
  id: string;
  previousVersion: number | null;
  blob: Buffer;
  keyVersion: number;
}

export interface RotationFailure {
  id: string;
  message: string;
}

export interface RotationPlan {
  updates: ReencryptedRow[];
  current: number;
  failures: RotationFailure[];
}

export function planRotation(
  rows: EncryptedRow[],
  crypto: ConnectionCryptoService,
): RotationPlan {
  const target = crypto.currentVersion();
  const plan: RotationPlan = { updates: [], current: 0, failures: [] };

  for (const row of rows) {
    try {
      if (row.connection) {
        const bound = crypto.isBoundToConnection(
          row.connection,
          row.blob,
          row.keyVersion,
        );
        if (bound && row.keyVersion === target) {
          plan.current += 1;
          continue;
        }
        const value = crypto.decryptForConnection(
          row.connection,
          row.blob,
          row.keyVersion,
        );
        const encrypted = crypto.encryptForConnection(row.connection, value);
        plan.updates.push({
          id: row.id,
          previousVersion: row.keyVersion,
          blob: encrypted.credentialsEnc,
          keyVersion: encrypted.keyVersion,
        });
        continue;
      }

      if (row.keyVersion === target) {
        plan.current += 1;
        continue;
      }
      const value = crypto.decrypt(row.blob, row.keyVersion);
      const encrypted = crypto.encrypt(value);
      plan.updates.push({
        id: row.id,
        previousVersion: row.keyVersion,
        blob: encrypted.credentialsEnc,
        keyVersion: encrypted.keyVersion,
      });
    } catch (error) {
      plan.failures.push({
        id: row.id,
        message: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  return plan;
}

export function planAadBinding(
  rows: BoundEncryptedRow[],
  crypto: ConnectionCryptoService,
): RotationPlan {
  const plan: RotationPlan = {
    updates: [],
    current: 0,
    failures: [],
  };

  for (const row of rows) {
    try {
      if (
        crypto.isBoundToConnection(row.connection, row.blob, row.keyVersion)
      ) {
        plan.current += 1;
        continue;
      }
      const value = crypto.decryptForConnection(
        row.connection,
        row.blob,
        row.keyVersion,
      );
      const encrypted = crypto.encryptForConnection(row.connection, value);
      plan.updates.push({
        id: row.id,
        previousVersion: row.keyVersion,
        blob: encrypted.credentialsEnc,
        keyVersion: encrypted.keyVersion,
      });
    } catch (error) {
      plan.failures.push({
        id: row.id,
        message: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  return plan;
}
