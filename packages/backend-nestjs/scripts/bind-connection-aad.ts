/**
 * Re-encrypts legacy connection credentials with row-bound AAD.
 *
 *   pnpm --filter backend-nestjs run connections:bind-aad            # apply
 *   CONNECTION_BIND_DRY_RUN=1 pnpm --filter backend-nestjs run connections:bind-aad
 *
 * Rows already bound to their (userId, appId, externalAccountId) identity
 * are counted as current; rows encrypted before AAD existed are re-encrypted
 * with the current CONNECTION_KEY and bound. Prints counts and row ids only,
 * never a value. Reads CONNECTION_KEY / CONNECTION_KEY_VERSION and
 * CONNECTION_KEYS_PREVIOUS from the environment, the backend .env, then the
 * root .env. Procedure: docs/security/encryption-at-rest.md.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConnectionCryptoService } from '../src/connections/connection-crypto.service';
import {
  planAadBinding,
  type BoundEncryptedRow,
} from '../src/connections/key-rotation';
import { PrismaClient } from '../src/generated/prisma/client';

function loadEnvFile(file: string): void {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
}

loadEnvFile(resolve(__dirname, '../.env'));
loadEnvFile(resolve(__dirname, '../../../.env'));

async function main(): Promise<void> {
  const dryRun = process.env.CONNECTION_BIND_DRY_RUN === '1';
  const crypto = new ConnectionCryptoService();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });

  try {
    const rows = await prisma.connection.findMany({
      select: {
        id: true,
        credentialsEnc: true,
        keyVersion: true,
        userId: true,
        appId: true,
        externalAccountId: true,
      },
    });
    const bound: BoundEncryptedRow[] = rows.map((row) => ({
      id: row.id,
      blob: row.credentialsEnc,
      keyVersion: row.keyVersion,
      connection: {
        userId: row.userId,
        appId: row.appId,
        externalAccountId: row.externalAccountId,
      },
    }));
    const plan = planAadBinding(bound, crypto);

    let written = 0;
    let skipped = 0;
    if (!dryRun) {
      for (const update of plan.updates) {
        const result = await prisma.connection.updateMany({
          where: { id: update.id, keyVersion: update.previousVersion ?? undefined },
          data: {
            credentialsEnc: new Uint8Array(update.blob),
            keyVersion: update.keyVersion,
          },
        });
        if (result.count === 1) written += 1;
        else skipped += 1;
      }
    }

    console.log(
      `connections.credentials_enc: already bound ${plan.current}, ` +
        `to bind ${plan.updates.length}, written ${written}, ` +
        `changed concurrently ${skipped}, unreadable ${plan.failures.length}` +
        `${dryRun ? ' (dry run)' : ''}`,
    );
    for (const failure of plan.failures) {
      console.log(`  unreadable ${failure.id}: ${failure.message}`);
    }
    if (plan.failures.length > 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
