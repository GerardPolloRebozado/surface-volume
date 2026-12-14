import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AboutController } from './about.controller';
import { CATALOGUE_SCHEMA_VERSION } from './apps.dto';
import { apps } from './index';

describe('about controller', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AboutController],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('publishes a versioned catalogue without credentials', async () => {
    const response = await request(app.getHttpServer())
      .get('/about.json')
      .expect(200);

    expect(response.body.schema_version).toBe(CATALOGUE_SCHEMA_VERSION);
    expect(Number.isNaN(Date.parse(response.body.generated_at))).toBe(false);
    expect(response.body.services).toHaveLength(apps.length);

    const gmail = response.body.services.find(
      (service: { id: string }) => service.id === 'gmail',
    );
    expect(gmail.triggers.new_starred_email).toBe('New starred email');
    expect(gmail.actions.send_email).toBeDefined();
    expect(gmail.actionFields.send_email).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'to' })]),
    );
    expect(gmail.triggerOutputs.new_starred_email).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'message_id' })]),
    );

    const accessToken = gmail.auth.fields.find(
      (field: { key: string }) => field.key === 'accessToken',
    );
    expect(accessToken.secret).toBe(true);
    expect(accessToken).not.toHaveProperty('value');
  });
});
