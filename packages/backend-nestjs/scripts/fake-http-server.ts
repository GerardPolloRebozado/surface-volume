/**
 * Tiny HTTP server used by the observability seed.
 *
 *   pnpm --filter backend-nestjs exec ts-node -P tsconfig.json --transpile-only scripts/fake-http-server.ts
 *
 * Env:
 *   FAKE_SERVER_PORT=9999   Port to listen on
 *   FAKE_EVENT_RATE=0.5     Probability (0-1) that /events returns events
 *   FAKE_MAX_EVENTS=3       Max events per poll response
 */
import * as http from 'node:http';
import { randomUUID } from 'node:crypto';
import { URL } from 'node:url';

const port = Number(process.env.FAKE_SERVER_PORT ?? 9999);
const eventRate = Math.min(1, Math.max(0, Number(process.env.FAKE_EVENT_RATE ?? 0.5)));
const maxEvents = Math.max(1, Number(process.env.FAKE_MAX_EVENTS ?? 3));

let polls = 0;
let emitted = 0;
let receivedActions = 0;

function json(res: http.ServerResponse, status: number, body: unknown) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(data),
  });
  res.end(data);
}

async function readBody(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function makeEvents(stream: string): Array<{ id: string; data: Record<string, unknown> }> {
  if (Math.random() > eventRate) return [];
  const count = 1 + Math.floor(Math.random() * maxEvents);
  return Array.from({ length: count }, (_, i) => {
    const value = Math.floor(Math.random() * 100);
    const status = value >= 50 ? 'ok' : 'warn';
    return {
      id: `${stream}-${Date.now()}-${i}-${randomUUID().slice(0, 8)}`,
      data: {
        stream,
        value,
        status,
        message: `event ${i + 1} from ${stream}`,
        at: new Date().toISOString(),
      },
    };
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${port}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    return json(res, 200, { ok: true, polls, emitted, receivedActions });
  }

  if (req.method === 'GET' && url.pathname === '/events') {
    polls += 1;
    const stream = url.searchParams.get('stream') ?? 'default';
    const events = makeEvents(stream);
    emitted += events.length;
    console.log(`[poll] stream=${stream} events=${events.length} total_polls=${polls} total_emitted=${emitted}`);
    return json(res, 200, { events });
  }

  if (req.method === 'POST' && url.pathname === '/sink') {
    receivedActions += 1;
    const body = await readBody(req);
    console.log(`[action] #${receivedActions}`, JSON.stringify(body));
    return json(res, 200, { ok: true, receivedActions, receivedAt: new Date().toISOString() });
  }

  // Generic sink for any other POST so seeded actions have a target.
  if (req.method === 'POST') {
    receivedActions += 1;
    const body = await readBody(req);
    console.log(`[action:${url.pathname}] #${receivedActions}`, JSON.stringify(body));
    return json(res, 200, { ok: true, path: url.pathname, receivedActions });
  }

  json(res, 404, { error: 'not_found', path: url.pathname });
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Fake HTTP server listening on http://0.0.0.0:${port}`);
  console.log(`  GET  /events?stream=<id>  -> random events for polling triggers`);
  console.log(`  POST /sink                -> receives workflow action calls`);
  console.log(`  GET  /health              -> stats`);
  console.log(`Env: FAKE_EVENT_RATE=${eventRate} FAKE_MAX_EVENTS=${maxEvents}`);
});
