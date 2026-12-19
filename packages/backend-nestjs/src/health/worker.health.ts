import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import { Queue } from 'bullmq';
import { QUEUE } from '../queue/queue.constants';

const TIMEOUT_MS = 800;

@Injectable()
export class WorkerHealthIndicator {
  constructor(
    private readonly indicators: HealthIndicatorService,
    @InjectQueue(QUEUE) private readonly queue: Queue,
  ) {}

  pingCheck() {
    return this.indicators.check('hook_runner').attempt(async () => {
      try {
        const workers = await withTimeout(this.queue.getWorkers(), TIMEOUT_MS);
        if (!workers || workers.length === 0) {
          throw new Error('no_workers');
        }
        return { workers: workers.length };
      } catch (error) {
        if (error instanceof Error && error.message === 'no_workers') {
          throw error;
        }
        throw new Error('unreachable');
      }
    });
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
