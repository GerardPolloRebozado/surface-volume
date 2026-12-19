import type { ConnectionCryptoService } from './connection-crypto.service';

export interface EncryptedRow {
  id: string;
  blob: Uint8Array;
  keyVersion: number | null;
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
    if (row.keyVersion === target) {
      plan.current += 1;
      continue;
    }
    try {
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
