import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { FileStorage } from './file-storage';
import { FilesService } from './files.service';

type Row = {
  id: string;
  userId: string;
  storageKey: string;
  filename: string;
  mime: string;
  sizeBytes: bigint;
  sha256: string;
  purpose: string;
  createdAt: Date;
  expiresAt: Date | null;
};

class FakePrisma {
  rows = new Map<string, Row>();
  private seq = 0;

  file = {
    create: async ({ data }: { data: Omit<Row, 'id' | 'createdAt'> }) => {
      this.seq += 1;
      const row: Row = {
        id: `file-${this.seq}`,
        createdAt: new Date(),
        ...data,
      };
      this.rows.set(row.id, row);
      return row;
    },
    findMany: async ({
      where,
    }: {
      where?: { userId?: string; purpose?: string; expiresAt?: { lt: Date } };
    }) =>
      [...this.rows.values()].filter(
        (row) =>
          (!where?.userId || row.userId === where.userId) &&
          (!where?.purpose || row.purpose === where.purpose) &&
          (!where?.expiresAt ||
            (row.expiresAt !== null && row.expiresAt < where.expiresAt.lt)),
      ),
    findFirst: async ({ where }: { where: { id: string; userId: string } }) => {
      const row = this.rows.get(where.id);
      return row && row.userId === where.userId ? row : null;
    },
    count: async ({ where }: { where: { storageKey: string } }) =>
      [...this.rows.values()].filter(
        (row) => row.storageKey === where.storageKey,
      ).length,
    delete: async ({ where }: { where: { id: string } }) => {
      this.rows.delete(where.id);
      return {};
    },
  };
}

const b64 = (text: string) => Buffer.from(text).toString('base64');

describe('FilesService', () => {
  const saved = { ...process.env };
  let dir: string;
  let prisma: FakePrisma;
  let service: FilesService;
  let storage: FileStorage;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'surface-files-'));
    process.env.FILE_STORAGE_DIR = dir;
    prisma = new FakePrisma();
    storage = new FileStorage();
    service = new FilesService(prisma as never, storage);
    delete process.env.AI_FILE_MAX_BYTES;
    delete process.env.AI_FILE_RETENTION_DAYS;
  });

  afterEach(async () => {
    process.env = { ...saved };
    await rm(dir, { recursive: true, force: true });
  });

  it('stores bytes content-addressed and returns metadata', async () => {
    const created = await service.create('user-1', {
      filename: 'voice.wav',
      mime: 'audio/wav',
      contentBase64: b64('fake audio bytes'),
    });

    const sha = createHash('sha256').update('fake audio bytes').digest('hex');
    expect(created.sha256).toBe(sha);
    expect(created.sizeBytes).toBe(Buffer.byteLength('fake audio bytes'));
    expect(created.purpose).toBe('ai_input');
    expect(created.expiresAt).not.toBeNull();
    const stored = await storage.read(
      created.id ? `user-1/${sha.slice(0, 2)}/${sha}` : '',
    );
    expect(stored.toString()).toBe('fake audio bytes');
  });

  it('rejects oversize uploads naming the limit', async () => {
    process.env.AI_FILE_MAX_BYTES = '4';
    await expect(
      service.create('user-1', {
        filename: 'a.wav',
        mime: 'audio/wav',
        contentBase64: b64('12345'),
      }),
    ).rejects.toThrow('the limit is 4 bytes (AI_FILE_MAX_BYTES)');
  });

  it('rejects unsupported media types and invalid base64', async () => {
    await expect(
      service.create('user-1', {
        filename: 'a.exe',
        mime: 'application/x-msdownload',
        contentBase64: b64('x'),
      }),
    ).rejects.toThrow(/Unsupported media type/);
    await expect(
      service.create('user-1', {
        filename: 'a.wav',
        mime: 'audio/wav',
        contentBase64: '!!!not-base64!!!',
      }),
    ).rejects.toThrow('not valid base64');
  });

  it('scopes reads and deletes to the owner', async () => {
    const created = await service.create('user-1', {
      filename: 'a.wav',
      mime: 'audio/wav',
      contentBase64: b64('bytes'),
    });
    await expect(service.get('user-2', created.id)).rejects.toThrow(
      'File not found',
    );
    await expect(service.remove('user-2', created.id)).rejects.toThrow(
      'File not found',
    );
    await service.remove('user-1', created.id);
    expect(prisma.rows.size).toBe(0);
  });

  it('keeps the blob until the last row sharing it is deleted', async () => {
    const first = await service.create('user-1', {
      filename: 'a.wav',
      mime: 'audio/wav',
      contentBase64: b64('shared bytes'),
    });
    const second = await service.create('user-1', {
      filename: 'copy.wav',
      mime: 'audio/wav',
      contentBase64: b64('shared bytes'),
    });
    expect(first.id).not.toBe(second.id);

    await service.remove('user-1', first.id);
    const stillThere = await service.loadForAction('user-1', second.id);
    expect(stillThere.bytes.toString()).toBe('shared bytes');

    await service.remove('user-1', second.id);
    await expect(
      storage.read(
        stillThere.id
          ? `user-1/${stillThere.sha256.slice(0, 2)}/${stillThere.sha256}`
          : '',
      ),
    ).rejects.toThrow();
  });

  it('cleans up expired files', async () => {
    const created = await service.create('user-1', {
      filename: 'old.wav',
      mime: 'audio/wav',
      contentBase64: b64('old bytes'),
    });
    const row = prisma.rows.get(created.id);
    if (row) row.expiresAt = new Date(Date.now() - 1000);

    const removed = await service.cleanupExpired(new Date());
    expect(removed).toBe(1);
    expect(prisma.rows.size).toBe(0);
  });
});
