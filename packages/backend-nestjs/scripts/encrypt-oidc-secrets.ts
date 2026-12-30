/**
 * Backfills legacy plaintext OIDC provider secrets into encrypted storage.
 *
 *   pnpm --filter backend-nestjs run oidc:encrypt-secrets            # apply
 *   OIDC_ENCRYPT_DRY_RUN=1 pnpm --filter backend-nestjs run oidc:encrypt-secrets
 *
 * For every oidc_providers row that still has a plaintext client_secret,
 * encrypts it with the current CONNECTION_KEY, stores client_secret_enc +
 * client_secret_key_version, then nulls the plaintext column. Rows that
 * already have both values keep the encrypted copy after verifying it
 * decrypts to the plaintext. Prints row ids and counts only, never a value.
 * Reads DATABASE_URL and CONNECTION_KEY* from the environment, the backend
 * .env, then the root .env.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConnectionCryptoService } from '../src/connections/connection-crypto.service';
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
  const dryRun = process.env.OIDC_ENCRYPT_DRY_RUN === '1';
  const crypto = new ConnectionCryptoService();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  let failures = 0;

  try {
    const rows = await prisma.oidcProvider.findMany({
      where: { clientSecret: { not: null } },
      select: {
        id: true,
        clientSecret: true,
        clientSecretEnc: true,
        clientSecretKeyVersion: true,
      },
    });
    console.log(
      `oidc_providers.client_secret: ${rows.length} plaintext row(s)${dryRun ? ' (dry run)' : ''}`,
    );

    for (const row of rows) {
      const plain = row.clientSecret as string;
      try {
        if (row.clientSecretEnc) {
          const decrypted = crypto.decryptSecret(
            row.clientSecretEnc,
            row.clientSecretKeyVersion,
          );
          if (decrypted !== plain) {
            failures += 1;
            console.log(`  mismatch ${row.id}: encrypted copy differs, left untouched`);
            continue;
          }
        } else if (!dryRun) {
          const encrypted = crypto.encryptSecret(plain);
          const result = await prisma.oidcProvider.updateMany({
            where: { id: row.id, clientSecret: plain },
            data: {
              clientSecretEnc: encrypted.secretEnc,
              clientSecretKeyVersion: encrypted.keyVersion,
            },
          });
          if (result.count !== 1) {
            console.log(`  skipped ${row.id}: changed concurrently`);
            continue;
          }
        }

        if (!dryRun) {
          await prisma.oidcProvider.update({
            where: { id: row.id },
            data: { clientSecret: null },
          });
        }
        console.log(`  ${dryRun ? 'would encrypt' : 'encrypted'} ${row.id}`);
      } catch (error) {
        failures += 1;
        console.log(
          `  failed ${row.id}: ${error instanceof Error ? error.message : error}`,
        );
      }
    }

    const remaining = await prisma.oidcProvider.count({
      where: { clientSecret: { not: null } },
    });
    console.log(`plaintext rows remaining: ${remaining}`);
  } finally {
    await prisma.$disconnect();
  }

  if (failures > 0) process.exitCode = 1;
}

void main();
