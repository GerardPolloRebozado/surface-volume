import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { HealthCheckService, PrismaHealthIndicator } from '@nestjs/terminus';
import request from 'supertest';
import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';
import { RedisHealthIndicator } from './redis.health';

describe('health liveness', () => {
  let app: INestApplication;
  const previousSha = process.env.GIT_SHA;
  const previousVersion = process.env.GIT_VERSION;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: HealthCheckService, useValue: {} },
        { provide: PrismaHealthIndicator, useValue: {} },
        { provide: PrismaService, useValue: {} },
        { provide: RedisHealthIndicator, useValue: {} },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    if (previousSha === undefined) delete process.env.GIT_SHA;
    else process.env.GIT_SHA = previousSha;
    if (previousVersion === undefined) delete process.env.GIT_VERSION;
    else process.env.GIT_VERSION = previousVersion;
    await app?.close();
  });

  it('reports the image commit and version', async () => {
    process.env.GIT_SHA = 'abc1234';
    process.env.GIT_VERSION = 'v1.2.3';

    const response = await request(app.getHttpServer())
      .get('/health')
      .expect(200);

    expect(response.body).toEqual({
      status: 'ok',
      commit: 'abc1234',
      version: 'v1.2.3',
    });
  });

  it('reports unknown when the process was not stamped', async () => {
    process.env.GIT_SHA = '   ';
    delete process.env.GIT_VERSION;

    const response = await request(app.getHttpServer())
      .get('/health')
      .expect(200);

    expect(response.body).toEqual({
      status: 'ok',
      commit: 'unknown',
      version: 'unknown',
    });
  });
});
