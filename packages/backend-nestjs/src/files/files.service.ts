import {
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  FilePurpose,
  type File as FileRow,
} from '../generated/prisma/client.js';
import { FileStorage } from './file-storage';
import { setFilesRuntime, type StoredFileContent } from './files.runtime';
import type { CreateFileDto, FileResponseDto } from './files.dto';

export const SUPPORTED_MEDIA_TYPES = [
  'audio/wav',
  'audio/x-wav',
  'audio/mpeg',
  'audio/ogg',
  'audio/mp4',
  'audio/webm',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

const PURPOSES = Object.values(FilePurpose) as string[];

function positiveInteger(
  env: Record<string, string | undefined>,
  name: string,
  fallback: number,
): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  return value;
}

export function maxFileBytes(
  env: Record<string, string | undefined> = process.env,
): number {
  return positiveInteger(env, 'AI_FILE_MAX_BYTES', 5 * 1024 * 1024);
}

export function fileRetentionDays(
  env: Record<string, string | undefined> = process.env,
): number {
  return positiveInteger(env, 'AI_FILE_RETENTION_DAYS', 7);
}

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
  ) {
    setFilesRuntime({
      loadForAction: (userId, fileId) => this.loadForAction(userId, fileId),
    });
  }

  private toResponse(row: FileRow): FileResponseDto {
    return {
      id: row.id,
      filename: row.filename,
      mime: row.mime,
      sizeBytes: Number(row.sizeBytes),
      sha256: row.sha256,
      purpose: row.purpose,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }

  private decodeBase64(value: string): Buffer {
    const compact = value.replace(/\s+/g, '');
    const bytes = Buffer.from(compact, 'base64');
    if (bytes.length === 0 || bytes.toString('base64') !== compact) {
      throw new UnprocessableEntityException(
        'contentBase64 is not valid base64',
      );
    }
    return bytes;
  }

  async create(userId: string, dto: CreateFileDto): Promise<FileResponseDto> {
    const filename = dto.filename?.trim();
    if (!filename) {
      throw new UnprocessableEntityException('filename is required');
    }
    const mime = dto.mime?.trim().toLowerCase();
    if (!mime || !(SUPPORTED_MEDIA_TYPES as readonly string[]).includes(mime)) {
      throw new UnprocessableEntityException(
        `Unsupported media type ${dto.mime ?? ''}; supported types: ${SUPPORTED_MEDIA_TYPES.join(', ')}`,
      );
    }
    const purpose = dto.purpose ?? FilePurpose.ai_input;
    if (!PURPOSES.includes(purpose)) {
      throw new UnprocessableEntityException(
        `purpose must be one of: ${PURPOSES.join(', ')}`,
      );
    }
    if (typeof dto.contentBase64 !== 'string' || !dto.contentBase64.trim()) {
      throw new UnprocessableEntityException('contentBase64 is required');
    }
    const bytes = this.decodeBase64(dto.contentBase64);
    const limit = maxFileBytes();
    if (bytes.length > limit) {
      throw new UnprocessableEntityException(
        `File is ${bytes.length} bytes; the limit is ${limit} bytes (AI_FILE_MAX_BYTES)`,
      );
    }

    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const storageKey = `${userId}/${sha256.slice(0, 2)}/${sha256}`;
    await this.storage.putIfAbsent(storageKey, bytes);
    const row = await this.prisma.file.create({
      data: {
        userId,
        storageKey,
        filename,
        mime,
        sizeBytes: BigInt(bytes.length),
        sha256,
        purpose: purpose as FilePurpose,
        expiresAt: new Date(
          Date.now() + fileRetentionDays() * 24 * 60 * 60 * 1000,
        ),
      },
    });
    return this.toResponse(row);
  }

  async list(userId: string, purpose?: string): Promise<FileResponseDto[]> {
    const rows = await this.prisma.file.findMany({
      where: {
        userId,
        ...(purpose && PURPOSES.includes(purpose)
          ? { purpose: purpose as FilePurpose }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.toResponse(row));
  }

  private async own(userId: string, id: string): Promise<FileRow> {
    const row = await this.prisma.file.findFirst({ where: { id, userId } });
    if (!row) throw new NotFoundException('File not found');
    return row;
  }

  async get(userId: string, id: string): Promise<FileResponseDto> {
    return this.toResponse(await this.own(userId, id));
  }

  async loadForAction(
    userId: string,
    fileId: string,
  ): Promise<StoredFileContent> {
    const row = await this.own(userId, fileId);
    const bytes = await this.storage.read(row.storageKey);
    return {
      id: row.id,
      filename: row.filename,
      mime: row.mime,
      sizeBytes: Number(row.sizeBytes),
      sha256: row.sha256,
      bytes,
    };
  }

  async remove(userId: string, id: string): Promise<void> {
    const row = await this.own(userId, id);
    await this.prisma.file.delete({ where: { id: row.id } });
    const remaining = await this.prisma.file.count({
      where: { storageKey: row.storageKey },
    });
    if (remaining === 0) await this.storage.delete(row.storageKey);
  }

  async cleanupExpired(now: Date = new Date()): Promise<number> {
    const rows = await this.prisma.file.findMany({
      where: { expiresAt: { lt: now } },
      take: 100,
    });
    for (const row of rows) {
      await this.prisma.file.delete({ where: { id: row.id } });
      const remaining = await this.prisma.file.count({
        where: { storageKey: row.storageKey },
      });
      if (remaining === 0) await this.storage.delete(row.storageKey);
    }
    return rows.length;
  }

  @Cron('0 4 * * *')
  async scheduledCleanup(): Promise<void> {
    try {
      const removed = await this.cleanupExpired();
      if (removed > 0) this.logger.log(`Removed ${removed} expired file(s)`);
    } catch (error) {
      this.logger.error(
        `Expired file cleanup failed: ${(error as Error).message}`,
      );
    }
  }
}
