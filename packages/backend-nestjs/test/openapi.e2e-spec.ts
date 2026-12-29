import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { OPENAPI_UI_PATH, setupOpenApi } from '../src/openapi';

type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

const MVP_ROUTES: ReadonlyArray<readonly [HttpMethod, string]> = [
  ['post', '/auth/sign-up'],
  ['post', '/auth/sign-in'],
  ['post', '/auth/refresh'],
  ['get', '/auth/me'],
  ['post', '/auth/email/verify'],
  ['get', '/auth/oidc/providers'],
  ['get', '/auth/oidc/providers/{id}'],
  ['post', '/auth/oidc/providers'],
  ['put', '/auth/oidc/providers/{id}'],
  ['delete', '/auth/oidc/providers/{id}'],
  ['get', '/auth/oidc/authorize'],
  ['get', '/auth/oidc/callback'],
  ['post', '/auth/oidc/callback'],
  ['post', '/auth/oidc/link'],
  ['get', '/auth/oidc/identities'],
  ['delete', '/auth/oidc/identities/{provider}'],
  ['get', '/apps'],
  ['get', '/about.json'],
  ['get', '/connections'],
  ['post', '/connections'],
  ['delete', '/connections/{id}'],
  ['get', '/workflows'],
  ['post', '/workflows'],
  ['get', '/workflows/{id}'],
  ['put', '/workflows/{id}'],
  ['delete', '/workflows/{id}'],
  ['post', '/workflows/{id}/enable'],
  ['post', '/workflows/{id}/disable'],
  ['get', '/runs'],
  ['get', '/workflows/{id}/runs'],
  ['get', '/health'],
  ['get', '/health/ready'],
  ['get', '/gdpr/export'],
  ['post', '/gdpr/erasure'],
  ['post', '/gdpr/retention'],
  ['get', '/templates'],
  ['post', '/templates/export'],
  ['post', '/templates/import'],
  ['get', '/templates/{id}'],
  ['get', '/templates/shared/{token}'],
  ['post', '/templates/shared/{token}/import'],
  ['patch', '/templates/{id}/visibility'],
  ['post', '/templates/{id}/use'],
];

describe('served OpenAPI document', () => {
  let app: INestApplication;
  let paths: Record<string, Record<string, unknown>>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupOpenApi(app);
    await app.init();

    const response = await request(app.getHttpServer())
      .get(`/${OPENAPI_UI_PATH}-json`)
      .expect(200);
    paths = response.body.paths;
  });

  afterAll(async () => {
    await app?.close();
  });

  it.each(MVP_ROUTES)('documents %s %s', (method, path) => {
    const documented = Object.keys(paths[path] ?? {});
    expect(documented).toContain(method);
  });

  it('serves /about.json without authentication', async () => {
    const response = await request(app.getHttpServer())
      .get('/about.json')
      .expect(200);
    expect(response.body.schema_version).toBe('1.0');
    expect(response.body.services).toEqual(expect.any(Array));
  });
});
