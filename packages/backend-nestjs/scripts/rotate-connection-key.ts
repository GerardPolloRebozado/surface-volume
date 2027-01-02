/**
 * Re-encrypts every `*_enc` column with the current CONNECTION_KEY.
 *
 *   pnpm --filter backend-nestjs run rotate:key            # apply
 *   ROTATE_DRY_RUN=1 pnpm --filter backend-nestjs run rotate:key
 *
 * Reads CONNECTION_KEY / CONNECTION_KEY_VERSION (the new key) and
 * CONNECTION_KEYS_PREVIOUS (version:key list of retired keys) from the
 * environment, the backend .env, then the root .env. Prints counts and row ids
 * only, never a value. Procedure: docs/security/encryption-at-rest.md.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConnectionCryptoService } from '../src/connections/connection-crypto.service';
import {
  planRotation,
  type EncryptedRow,
  type ReencryptedRow,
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

interface Column {
  table: string;
  load(prisma: PrismaClient): Promise<EncryptedRow[]>;
  save(prisma: PrismaClient, row: ReencryptedRow): Promise<number>;
}

const columns: Column[] = [
  {
    table: 'connections.credentials_enc',
    async load(prisma) {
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
      return rows.map((row) => ({
        id: row.id,
        blob: row.credentialsEnc,
        keyVersion: row.keyVersion,
        connection: {
          userId: row.userId,
          appId: row.appId,
          externalAccountId: row.externalAccountId,
        },
      }));
    },
    async save(prisma, row) {
      const result = await prisma.connection.updateMany({
        where: { id: row.id, keyVersion: row.previousVersion ?? undefined },
        data: {
          credentialsEnc: new Uint8Array(row.blob),
          keyVersion: row.keyVersion,
        },
      });
      return result.count;
    },
  },
  {
    table: 'workflow_triggers.webhook_secret_enc',
    async load(prisma) {
      const rows = await prisma.workflowTrigger.findMany({
        where: { webhookSecretEnc: { not: null } },
        select: { id: true, webhookSecretEnc: true, keyVersion: true },
      });
      return rows.map((row) => ({
        id: row.id,
        blob: row.webhookSecretEnc as Uint8Array,
        keyVersion: row.keyVersion,
      }));
    },
    async save(prisma, row) {
      const result = await prisma.workflowTrigger.updateMany({
        where: { id: row.id, keyVersion: row.previousVersion },
        data: {
          webhookSecretEnc: new Uint8Array(row.blob),
          keyVersion: row.keyVersion,
        },
      });
      return result.count;
    },
  },
  {
    table: 'oauth_states.code_verifier_enc',
    async load(prisma) {
      const rows = await prisma.oAuthState.findMany({
        where: { codeVerifierEnc: { not: null } },
        select: { state: true, codeVerifierEnc: true, keyVersion: true },
      });
      return rows.map((row) => ({
        id: row.state,
        blob: row.codeVerifierEnc as Uint8Array,
        keyVersion: row.keyVersion,
      }));
    },
    async save(prisma, row) {
      const result = await prisma.oAuthState.updateMany({
        where: { state: row.id, keyVersion: row.previousVersion },
        data: {
          codeVerifierEnc: new Uint8Array(row.blob),
          keyVersion: row.keyVersion,
        },
      });
      return result.count;
    },
  },
  {
    table: 'mfa_factors.secret_enc',
    async load(prisma) {
      const rows = await prisma.mfaFactor.findMany({
        select: { id: true, secretEnc: true, keyVersion: true },
      });
      return rows.map((row) => ({
        id: row.id,
        blob: row.secretEnc,
        keyVersion: row.keyVersion,
      }));
    },
    async save(prisma, row) {
      const result = await prisma.mfaFactor.updateMany({
        where: { id: row.id, keyVersion: row.previousVersion ?? undefined },
        data: {
          secretEnc: new Uint8Array(row.blob),
          keyVersion: row.keyVersion,
        },
      });
      return result.count;
    },
  },
];

async function main(): Promise<void> {
  const dryRun = process.env.ROTATE_DRY_RUN === '1';
  const crypto = new ConnectionCryptoService();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  let failures = 0;

  try {
    console.log(
      `target key version ${crypto.currentVersion()}${dryRun ? ' (dry run)' : ''}`,
    );
    for (const column of columns) {
      const plan = planRotation(await column.load(prisma), crypto);
      let written = 0;
      let skipped = 0;
      if (!dryRun) {
        for (const update of plan.updates) {
          if ((await column.save(prisma, update)) === 1) written += 1;
          else skipped += 1;
        }
      }
      console.log(
        `${column.table}: already current ${plan.current}, ` +
          `to re-encrypt ${plan.updates.length}, written ${written}, ` +
          `changed concurrently ${skipped}, unreadable ${plan.failures.length}`,
      );
      for (const failure of plan.failures) {
        console.log(`  unreadable ${failure.id}: ${failure.message}`);
      }
      failures += plan.failures.length;
    }
  } finally {
    await prisma.$disconnect();
  }

  if (failures > 0) process.exitCode = 1;
}

void main();
