/**
 * Seeds fake users and HTTP-poll workflows for observability/load testing.
 *
 * Usage:
 *   pnpm --filter backend-nestjs run seed:observability
 *
 * Direct:
 *   pnpm --filter backend-nestjs exec ts-node -P tsconfig.json --transpile-only scripts/seed-observability.ts
 *
 * Parameters (env vars):
 *   SEED_USERS=5                  Number of users to create
 *   SEED_WORKFLOWS_PER_USER=4     Workflows per user
 *   SEED_FAKE_SERVER_URL=http://localhost:9999  Base URL of scripts/fake-http-server.ts
 *   SEED_INTERVAL_SEC=20          Poll interval seconds (min 15)
 *   SEED_CLEAN=0                  Set to 1 to delete previous seed data before seeding
 *   SEED_ENQUEUE=1                Set to 0 to skip Redis/BullMQ enqueue (DB only)
 *   SEED_PASSWORD=password123     Password for seeded users
 *   DATABASE_URL=...              Postgres connection (required)
 *   REDIS_HOST=localhost          Redis host for BullMQ enqueue
 *   REDIS_PORT=6379               Redis port for BullMQ enqueue
 *
 * The backend must set ALLOW_PRIVATE_EGRESS=1 so the plan egress guard allows
 * plain http:// URLs pointing at the fake server on the private compose network.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { PasswordHasher } from '@nestjs/authentication';
import { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function loadEnvFile(file: string) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    const raw = m[2].replace(/^['"]|['"]$/g, '');
    process.env[m[1]] = raw;
  }
}

// Load backend .env then root .env (do not override existing env vars).
loadEnvFile(resolve(__dirname, '../.env'));
loadEnvFile(resolve(__dirname, '../../../.env'));

type Json = Record<string, unknown>;

const USERS = intEnv('SEED_USERS', 5);
const WORKFLOWS_PER_USER = intEnv('SEED_WORKFLOWS_PER_USER', 4);
const FAKE_SERVER_URL = (process.env.SEED_FAKE_SERVER_URL ?? 'http://localhost:9999').replace(/\/$/, '');
const INTERVAL_SEC = Math.max(15, intEnv('SEED_INTERVAL_SEC', 20));
const CLEAN = process.env.SEED_CLEAN === '1';
const ENQUEUE = process.env.SEED_ENQUEUE !== '0';
const SEED_PASSWORD = process.env.SEED_PASSWORD ?? 'password123';
const SEED_DOMAIN = process.env.SEED_EMAIL_DOMAIN ?? 'example.com';
const SEED_USER_PREFIX = process.env.SEED_USER_PREFIX ?? 'user';

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a non-negative integer`);
  return n;
}

function slug(i: number): string {
  return String(i);
}

function makeDefinition(userIndex: number, wfIndex: number) {
  const stream = `u${userIndex}-w${wfIndex}`;
  const triggerId = 'trigger';
  const filterId = 'filter';
  const actionId = 'action';

  const trigger = {
    id: triggerId,
    appId: 'http',
    triggerKey: 'poll',
    inputs: {
      intervalSec: INTERVAL_SEC + (wfIndex % 3) * 5,
      calls: [
        {
          id: 'poll',
          method: 'GET',
          url: `${FAKE_SERVER_URL}/events?stream=${encodeURIComponent(stream)}`,
          outputs: { events: '$.events' },
        },
      ],
    },
  };

  const actionNode = {
    id: actionId,
    type: 'action',
    appId: 'http',
    actionKey: 'request',
    name: 'Send to sink',
    inputs: {
      calls: [
        {
          id: 'sink',
          method: 'POST',
          url: `${FAKE_SERVER_URL}/sink`,
          headers: { 'content-type': 'application/json' },
          body: {
            stream,
            user: userIndex,
            workflow: wfIndex,
            value: '{{trigger.value}}',
            status: '{{trigger.status}}',
            message: '{{trigger.message}}',
            at: '{{trigger.at}}',
          },
        },
      ],
    },
  };

  // Pattern 0: trigger -> filter (if value >= 50) -> action (then)
  // Pattern 1: trigger -> action (always)
  // Pattern 2: trigger -> filter (if status == ok) -> action
  // Pattern 3: trigger -> filter (if value < 50, warn path) -> action
  const pattern = wfIndex % 4;

  if (pattern === 1) {
    return {
      name: `seed-u${slug(userIndex)}-w${slug(wfIndex)}-simple`,
      definition: {
        trigger,
        nodes: [actionNode],
        links: [{ id: 'l1', from: triggerId, to: actionId }],
      },
    };
  }

  const condition =
    pattern === 0
      ? { left: 'trigger.value', op: 'gt', right: '49' }
      : pattern === 2
        ? { left: 'trigger.status', op: 'eq', right: 'ok' }
        : { left: 'trigger.value', op: 'lt', right: '50' };

  const filterNode = {
    id: filterId,
    type: 'filter',
    name: 'If condition',
    conditions: [[condition]],
  };

  const nameSuffix =
    pattern === 0 ? 'if-value-high' : pattern === 2 ? 'if-status-ok' : 'if-value-low';

  return {
    name: `seed-u${slug(userIndex)}-w${slug(wfIndex)}-${nameSuffix}`,
    definition: {
      trigger,
      nodes: [filterNode, actionNode],
      links: [
        { id: 'l1', from: triggerId, to: filterId },
        { id: 'l2', from: filterId, to: actionId },
      ],
    },
  };
}

async function enqueuePolls(
  triggers: Array<{ id: string; nextRunAt: Date }>,
): Promise<number> {
  const host = process.env.REDIS_HOST ?? 'localhost';
  const port = Number(process.env.REDIS_PORT ?? 6379);
  const connection = { host, port };
  const queue = new Queue('workflow', { connection });
  let enqueued = 0;
  try {
    for (const trigger of triggers) {
      const jobId = `poll:${trigger.id}:${trigger.nextRunAt.getTime()}`;
      const existing = await queue.getJob(jobId);
      if (existing) continue;
      await queue.add(
        'poll',
        { triggerId: trigger.id, dueAt: trigger.nextRunAt.toISOString() },
        {
          jobId,
          priority: 1,
          delay: Math.max(0, trigger.nextRunAt.getTime() - Date.now()),
          attempts: 2,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: { age: 3600, count: 1000 },
          removeOnFail: { age: 86400, count: 5000 },
        },
      );
      enqueued += 1;
    }
  } finally {
    await queue.close();
  }
  return enqueued;
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required');
  }

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter });

  try {
    console.log('Seed observability config:');
    console.log(`  users=${USERS} workflowsPerUser=${WORKFLOWS_PER_USER} total=${USERS * WORKFLOWS_PER_USER}`);
    console.log(`  fakeServer=${FAKE_SERVER_URL} intervalSec=${INTERVAL_SEC}`);
    console.log(`  clean=${CLEAN} enqueue=${ENQUEUE}`);

    if (CLEAN) {
      const users = await prisma.user.findMany({
        where: {
          email: { endsWith: `@${SEED_DOMAIN}` },
          username: { startsWith: SEED_USER_PREFIX },
        },
        select: { id: true, email: true },
      });
      if (users.length > 0) {
        await prisma.user.deleteMany({
          where: { id: { in: users.map((u) => u.id) } },
        });
        console.log(`Cleaned ${users.length} seeded users (cascade deletes workflows/runs).`);
      } else {
        console.log('No previous seeded users found.');
      }
    }

    const passwordHasher = new PasswordHasher();
    const passwordHash = await passwordHasher.hash(SEED_PASSWORD);
    const now = new Date();
    const createdTriggers: Array<{ id: string; nextRunAt: Date }> = [];
    let workflowCount = 0;

    for (let u = 1; u <= USERS; u++) {
      const email = `${SEED_USER_PREFIX}${slug(u)}@${SEED_DOMAIN}`;
      const username = `${SEED_USER_PREFIX}${slug(u)}`;

      const user = await prisma.user.upsert({
        where: { email },
        update: {
          username,
          passwordHash,
          status: 'active',
          emailVerifiedAt: now,
          tokenVersion: { increment: 0 },
        },
        create: {
          email,
          username,
          displayName: `User ${u}`,
          passwordHash,
          status: 'active',
          emailVerifiedAt: now,
          role: 'user',
          locale: 'en',
          timezone: 'UTC',
        },
      });

      for (let w = 1; w <= WORKFLOWS_PER_USER; w++) {
        const { name, definition } = makeDefinition(u, w);
        const dueAt = new Date(Date.now() + (w % 5) * 1000);
        const triggerDef = definition.trigger as Json;
        const intervalSec = Number((triggerDef.inputs as Json).intervalSec ?? INTERVAL_SEC);

        const workflow = await prisma.workflow.create({
          data: {
            userId: user.id,
            name,
            description: `Seeded observability workflow ${streamName(u, w)} (${FAKE_SERVER_URL})`,
            status: 'on',
          },
        });

        const version = await prisma.workflowVersion.create({
          data: {
            workflowId: workflow.id,
            version: 1,
            schemaVersion: 1,
            definition: definition as any,
            createdById: user.id,
          },
        });

        const trigger = await prisma.workflowTrigger.create({
          data: {
            workflowId: workflow.id,
            versionId: version.id,
            appId: 'http',
            triggerKey: 'poll',
            type: 'polling',
            inputs: triggerDef.inputs as any,
            intervalSec,
            enabled: true,
            nextRunAt: dueAt,
            consecutiveFailures: 0,
          },
        });

        await prisma.workflow.update({
          where: { id: workflow.id },
          data: {
            latestVersionId: version.id,
            activeVersionId: version.id,
          },
        });

        createdTriggers.push({ id: trigger.id, nextRunAt: dueAt });
        workflowCount += 1;
      }

      console.log(`Created user ${email} with ${WORKFLOWS_PER_USER} workflows`);
    }

    let enqueued = 0;
    if (ENQUEUE && createdTriggers.length > 0) {
      try {
        enqueued = await enqueuePolls(createdTriggers);
        console.log(`Enqueued ${enqueued} poll jobs to Redis/BullMQ.`);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        console.warn(`Could not enqueue to Redis (${msg}).`);
        console.warn('Triggers are in DB with nextRunAt set; schedule/repair will pick them up if backend is running.');
      }
    }

    console.log('');
    console.log('Seed complete.');
    console.log(`  users: ${USERS}`);
    console.log(`  workflows: ${workflowCount}`);
    console.log(`  triggers enqueued: ${enqueued}`);
    console.log(`  login: ${SEED_USER_PREFIX}1@${SEED_DOMAIN} / ${SEED_PASSWORD}`);
    console.log('');
    console.log('Next steps:');
    console.log(`  1. Start fake server:  pnpm --filter backend-nestjs run fake:http`);
    console.log('     If runners are in Docker, seed with SEED_FAKE_SERVER_URL=http://host.docker.internal:9999');
    console.log('     and ensure runner containers can resolve host.docker.internal.');
    console.log('  2. Start backend:      ALLOW_PRIVATE_EGRESS=1 POLL_CLAIM_CRON="*/15 * * * * *" pnpm --filter backend-nestjs run start:dev');
    console.log('     (ALLOW_PRIVATE_EGRESS=1 permits the fake server http:// URL; fast claim cron makes polling visible quickly)');
    console.log('  3. Start 3 runners:    docker compose -f deploy/app/docker-compose.yml up -d --scale runner=3');
    console.log('     or locally:         run 3 processes with different RUNNER_ID, same REDIS_URL/API_BASE_URL/INTERNAL_SERVICE_TOKEN');
    console.log('  4. Observability:      docker compose -f deploy/observability/docker-compose.yml up -d');
    console.log('     Grafana: http://localhost:3001  Prometheus: http://localhost:9090');
  } finally {
    await prisma.$disconnect();
  }
}

function streamName(u: number, w: number): string {
  return `u${u}-w${w}`;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
