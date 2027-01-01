import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { OpenAPIObject } from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { OPENAPI_UI_PATH, setupOpenApi } from '../src/openapi';
import {
  collectRefs,
  isConcreteSchema,
  resolveSchema,
  schemaErrors,
} from './openapi-schema';
import {
  registeredRoutes,
  type HttpMethod,
  type RegisteredRoute,
} from './registered-routes';

type Operation = NonNullable<OpenAPIObject['paths'][string]['get']>;
type Response = Exclude<Operation['responses'][string], { $ref: string }>;

const ERROR_SCHEMA_REF = '#/components/schemas/ErrorResponseDto';

const CLIENT_ROUTES: ReadonlyArray<readonly [HttpMethod, string]> = [
  ['post', '/auth/sign-up'],
  ['post', '/auth/sign-in'],
  ['post', '/auth/refresh'],
  ['post', '/auth/sign-out'],
  ['get', '/auth/me'],
  ['post', '/auth/email/verify'],
  ['post', '/auth/email/verification'],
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
  ['post', '/apps/{appId}/actions/{actionKey}/preview'],
  ['get', '/about.json'],
  ['get', '/connections'],
  ['post', '/connections'],
  ['post', '/connections/{id}/test'],
  ['delete', '/connections/{id}'],
  ['delete', '/connections/{id}/credentials'],
  ['get', '/connections/oauth/authorize'],
  ['get', '/connections/oauth/callback'],
  ['get', '/custom-connectors'],
  ['post', '/custom-connectors'],
  ['get', '/custom-connectors/{id}'],
  ['put', '/custom-connectors/{id}'],
  ['delete', '/custom-connectors/{id}'],
  ['get', '/workflows'],
  ['post', '/workflows'],
  ['get', '/workflows/{id}'],
  ['put', '/workflows/{id}'],
  ['delete', '/workflows/{id}'],
  ['post', '/workflows/{id}/enable'],
  ['post', '/workflows/{id}/disable'],
  ['post', '/workflows/{id}/run'],
  ['get', '/workflows/{id}/runs'],
  ['get', '/runs'],
  ['get', '/runs/{id}'],
  ['get', '/dead-letters'],
  ['get', '/dead-letters/{id}'],
  ['post', '/dead-letters/{id}/replay'],
  ['get', '/admin/users'],
  ['get', '/admin/users/{id}'],
  ['post', '/admin/users/{id}/suspend'],
  ['post', '/admin/users/{id}/reactivate'],
  ['post', '/admin/users/{id}/role'],
  ['get', '/admin/apps'],
  ['post', '/admin/apps/{appId}/disable'],
  ['post', '/admin/apps/{appId}/enable'],
  ['post', '/admin/connections/{id}/disable'],
  ['post', '/admin/connections/{id}/enable'],
  ['get', '/admin/audit'],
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

const EXCLUDED_FROM_OPENAPI = [
  'post /internal/steps/{stepId}/claim',
  'post /internal/steps/{stepId}/result',
  'post /internal/triggers/{triggerId}/poll/claim',
  'post /internal/triggers/{triggerId}/poll/submit',
];

const SUCCESS_WITHOUT_BODY = [
  'post /auth/sign-up',
  'post /auth/email/verification',
];

const key = (method: string, path: string) => `${method} ${path}`;
const routeKey = (route: { method: string; path: string }) =>
  key(route.method, route.path);

describe('served OpenAPI document', () => {
  let app: INestApplication;
  let document: OpenAPIObject;
  let routes: RegisteredRoute[];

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
    document = response.body;
    routes = registeredRoutes(app);
  });

  afterAll(async () => {
    await app?.close();
  });

  const documentedKeys = () =>
    Object.entries(document.paths).flatMap(([path, item]) =>
      Object.keys(item).map((method) => key(method, path)),
    );
  const operationOf = (method: string, path: string): Operation | undefined =>
    document.paths[path]?.[method as HttpMethod];
  const documentedRoutes = () =>
    routes.filter((route) => !route.excludedFromOpenApi);

  describe('routes', () => {
    it('documents every registered route', () => {
      const documented = new Set(documentedKeys());
      const missing = documentedRoutes()
        .map(routeKey)
        .filter((route) => !documented.has(route));
      expect(missing).toEqual([]);
    });

    it('registers each method and path on one handler only', () => {
      const handlers = new Map<string, string[]>();
      for (const route of routes) {
        handlers.set(routeKey(route), [
          ...(handlers.get(routeKey(route)) ?? []),
          route.handler,
        ]);
      }
      const shadowed = [...handlers.entries()]
        .filter(([, owners]) => owners.length > 1)
        .map(([route, owners]) => `${route}: ${owners.join(', ')}`);
      expect(shadowed).toEqual([]);
    });

    it('documents no route that is not registered', () => {
      const registered = new Set(routes.map(routeKey));
      const phantom = documentedKeys().filter(
        (route) => !registered.has(route),
      );
      expect(phantom).toEqual([]);
    });

    it('hides only the runner-facing internal routes', () => {
      const hidden = routes
        .filter((route) => route.excludedFromOpenApi)
        .map(routeKey)
        .sort();
      expect(hidden).toEqual([...EXCLUDED_FROM_OPENAPI].sort());
    });

    it.each(CLIENT_ROUTES)('keeps %s %s for the clients', (method, path) => {
      expect(operationOf(method, path)).toBeDefined();
    });
  });

  describe('operations', () => {
    it('resolves every $ref', () => {
      const unresolved = collectRefs(document).filter((ref) => {
        try {
          resolveSchema(document, { $ref: ref });
          return false;
        } catch {
          return true;
        }
      });
      expect([...new Set(unresolved)]).toEqual([]);
    });

    it('summarises every operation', () => {
      const unsummarised = documentedRoutes()
        .filter((route) => !operationOf(route.method, route.path)?.summary)
        .map(routeKey);
      expect(unsummarised).toEqual([]);
    });

    it('declares every path parameter', () => {
      const undeclared = documentedRoutes().flatMap((route) => {
        const declared = (
          operationOf(route.method, route.path)?.parameters ?? []
        )
          .filter((parameter) => 'in' in parameter && parameter.in === 'path')
          .map((parameter) => ('name' in parameter ? parameter.name : ''));
        return [...route.path.matchAll(/\{([^}]+)\}/g)]
          .map((match) => match[1])
          .filter((name) => !declared.includes(name))
          .map((name) => `${routeKey(route)}: {${name}}`);
      });
      expect(undeclared).toEqual([]);
    });

    it('documents the status code each handler sends on success', () => {
      const mismatched = documentedRoutes().flatMap((route) => {
        const codes = Object.keys(
          operationOf(route.method, route.path)?.responses ?? {},
        );
        if (route.writesResponseItself) {
          return codes.some((code) => /^[23]/.test(code))
            ? []
            : [`${routeKey(route)}: no 2xx or 3xx response`];
        }
        return codes.includes(String(route.successStatus))
          ? []
          : [
              `${routeKey(route)}: sends ${route.successStatus}, documents ${codes.join(',')}`,
            ];
      });
      expect(mismatched).toEqual([]);
    });

    it('gives every success response a concrete schema', () => {
      const opaque = documentedRoutes().flatMap((route) => {
        const responses =
          operationOf(route.method, route.path)?.responses ?? {};
        return Object.entries(responses)
          .filter(([code]) => code.startsWith('2') && code !== '204')
          .flatMap(([code, response]) => {
            const schemas = Object.values((response as Response).content ?? {})
              .map((media) => media.schema)
              .filter((schema) => schema !== undefined);
            if (schemas.length === 0) {
              return SUCCESS_WITHOUT_BODY.includes(routeKey(route))
                ? []
                : [`${routeKey(route)} ${code}: no body schema`];
            }
            return schemas.every((schema) => isConcreteSchema(document, schema))
              ? []
              : [`${routeKey(route)} ${code}: opaque schema`];
          });
      });
      expect(opaque).toEqual([]);
    });

    it('gives every error response a concrete schema', () => {
      const untyped = documentedRoutes().flatMap((route) => {
        const responses =
          operationOf(route.method, route.path)?.responses ?? {};
        return Object.entries(responses)
          .filter(([code]) => /^[45]/.test(code))
          .filter(([, response]) => {
            const schema = (response as Response).content?.['application/json']
              ?.schema;
            return !schema || !isConcreteSchema(document, schema);
          })
          .map(([code]) => `${routeKey(route)} ${code}`);
      });
      expect(untyped).toEqual([]);
    });

    it('requires a bearer token exactly where the API does', () => {
      const wrong = documentedRoutes().flatMap((route) => {
        const operation = operationOf(route.method, route.path);
        const bearer = (operation?.security ?? []).some(
          (requirement) => 'bearer' in requirement,
        );
        const unauthorized = (operation?.responses?.['401'] as Response)
          ?.content?.['application/json']?.schema;
        if (route.isPublic) {
          return bearer
            ? [`${routeKey(route)}: public but documents bearer`]
            : [];
        }
        const problems: string[] = [];
        if (!bearer) problems.push(`${routeKey(route)}: no bearer security`);
        if (
          !unauthorized ||
          !('$ref' in unauthorized) ||
          unauthorized.$ref !== ERROR_SCHEMA_REF
        ) {
          problems.push(`${routeKey(route)}: no ErrorResponseDto 401`);
        }
        return problems;
      });
      expect(wrong).toEqual([]);
    });

    it('documents 400 on every route that validates its body or query', () => {
      const missing = documentedRoutes()
        .filter((route) => route.validatesInput)
        .filter(
          (route) => !operationOf(route.method, route.path)?.responses?.['400'],
        )
        .map(routeKey);
      expect(missing).toEqual([]);
    });

    it('documents 403 on every role-guarded route', () => {
      const missing = documentedRoutes()
        .filter((route) => route.guards.includes('RolesGuard'))
        .filter(
          (route) => !operationOf(route.method, route.path)?.responses?.['403'],
        )
        .map(routeKey);
      expect(missing).toEqual([]);
    });
  });

  describe('responses match the document', () => {
    const conformance = (
      method: string,
      path: string,
      response: request.Response,
    ): string[] => {
      const label = `${key(method, path)} → ${response.status}`;
      const documented = operationOf(method, path)?.responses?.[
        String(response.status)
      ] as Response | undefined;
      if (!documented) return [`${label}: status is not documented`];
      const mediaType = (response.type || 'application/json').split(';')[0];
      const content = documented.content ?? {};
      if (Object.keys(content).length === 0) {
        return response.text ? [`${label}: body is not documented`] : [];
      }
      const schema = content[mediaType]?.schema;
      if (!schema) return [`${label}: ${mediaType} is not documented`];
      const body =
        mediaType === 'application/json' ? response.body : response.text;
      return schemaErrors(document, schema, body).map(
        (error) => `${label}: ${error}`,
      );
    };

    const concretePath = (path: string) =>
      path.replace(/\{[^}]+\}/g, () => randomUUID());

    const call = (
      method: HttpMethod,
      path: string,
      token?: string,
      body?: object,
    ) => {
      const pending = request(app.getHttpServer())[method](path);
      if (token) pending.set('authorization', `Bearer ${token}`);
      return body ? pending.send(body) : pending;
    };

    let token: string;

    beforeAll(async () => {
      const suffix = randomUUID().slice(0, 8);
      const email = `openapi-${suffix}@example.test`;
      const password = `openapi-${randomUUID()}`;
      const signUp = await call('post', '/auth/sign-up', undefined, {
        email,
        username: `openapi-${suffix}`,
        password,
      });
      expect(conformance('post', '/auth/sign-up', signUp)).toEqual([]);
      const signIn = await call('post', '/auth/sign-in', undefined, {
        email,
        password,
      });
      expect(conformance('post', '/auth/sign-in', signIn)).toEqual([]);
      token = signIn.body.accessToken;
    });

    afterAll(async () => {
      if (!token) return;
      const erased = await call('post', '/gdpr/erasure', token);
      expect(conformance('post', '/gdpr/erasure', erased)).toEqual([]);
    });

    it('rejects anonymous calls to protected routes with the documented 401', async () => {
      const problems: string[] = [];
      for (const route of documentedRoutes().filter(
        (route) => !route.isPublic,
      )) {
        const response = await call(route.method, concretePath(route.path));
        if (response.status !== 401) {
          problems.push(
            `${routeKey(route)}: anonymous call got ${response.status}`,
          );
          continue;
        }
        problems.push(...conformance(route.method, route.path, response));
      }
      expect(problems).toEqual([]);
    });

    it('rejects a non-administrator with the documented 403', async () => {
      const problems: string[] = [];
      for (const route of documentedRoutes().filter((route) =>
        route.guards.includes('RolesGuard'),
      )) {
        const response = await call(
          route.method,
          concretePath(route.path),
          token,
          {},
        );
        problems.push(...conformance(route.method, route.path, response));
        if (response.status !== 403) {
          problems.push(`${routeKey(route)}: non-admin got ${response.status}`);
        }
      }
      expect(problems).toEqual([]);
    });

    it.each([
      '/auth/me',
      '/auth/oidc/providers',
      '/auth/oidc/identities',
      '/apps',
      '/about.json',
      '/connections',
      '/custom-connectors',
      '/workflows',
      '/runs',
      '/dead-letters',
      '/templates',
      '/gdpr/export',
      '/health',
      '/health/ready',
      '/',
      '/ping',
    ])('serves GET %s as documented', async (path) => {
      const response = await call('get', path, token);
      if (path !== '/health/ready') expect(response.status).toBe(200);
      expect(conformance('get', path, response)).toEqual([]);
    });

    it.each([
      ['get', '/workflows/{id}'],
      ['get', '/runs/{id}'],
      ['get', '/dead-letters/{id}'],
      ['get', '/custom-connectors/{id}'],
      ['get', '/templates/{id}'],
      ['post', '/workflows/{id}/run'],
      ['post', '/connections/{id}/test'],
      ['delete', '/connections/{id}'],
    ] as const)(
      'answers %s %s for an unknown id as documented',
      async (method, path) => {
        const response = await call(method, concretePath(path), token, {});
        expect(response.status).toBe(404);
        expect(conformance(method, path, response)).toEqual([]);
      },
    );

    it('serves the workflow lifecycle and its runs as documented', async () => {
      const problems: string[] = [];
      const created = await call('post', '/workflows', token, {
        name: 'OpenAPI conformance',
      });
      problems.push(...conformance('post', '/workflows', created));
      const id = created.body.id as string;

      const saved = await call('put', `/workflows/${id}`, token, {
        name: 'OpenAPI conformance',
        definition: {
          trigger: {
            id: 'trigger',
            appId: 'timer',
            triggerKey: 'every_interval',
            inputs: { interval_minutes: 30 },
          },
          nodes: [],
          links: [],
        },
      });
      problems.push(...conformance('put', '/workflows/{id}', saved));

      const started = await call('post', `/workflows/${id}/run`, token);
      problems.push(...conformance('post', '/workflows/{id}/run', started));
      const runId = started.body.runId as string;

      for (const [method, path, concrete] of [
        ['get', '/workflows/{id}', `/workflows/${id}`],
        ['get', '/workflows/{id}/runs', `/workflows/${id}/runs`],
        ['get', '/runs', '/runs'],
        ['get', '/runs/{id}', `/runs/${runId}`],
        ['post', '/workflows/{id}/disable', `/workflows/${id}/disable`],
        ['delete', '/workflows/{id}', `/workflows/${id}`],
      ] as const) {
        const response = await call(method, concrete, token);
        problems.push(...conformance(method, path, response));
        if (response.status >= 400) {
          problems.push(`${key(method, path)}: got ${response.status}`);
        }
        if (
          path === '/runs' &&
          !response.body.some((run: { id: string }) => run.id === runId)
        ) {
          problems.push('get /runs: the manual run is missing');
        }
      }
      expect(problems).toEqual([]);
    });

    it.each([
      ['post', '/auth/oidc/providers'],
      ['get', '/auth/oidc/providers/{id}'],
      ['put', '/auth/oidc/providers/{id}'],
      ['delete', '/auth/oidc/providers/{id}'],
      ['post', '/gdpr/retention'],
    ] as const)('reserves %s %s for administrators', async (method, path) => {
      const response = await call(method, concretePath(path), token, {});
      expect(response.status).toBe(403);
      expect(conformance(method, path, response)).toEqual([]);
    });

    it('serves /ping without authentication', async () => {
      const response = await call('get', '/ping');
      expect(response.status).toBe(200);
      expect(conformance('get', '/ping', response)).toEqual([]);
    });

    it.each([
      ['post', '/workflows', {}],
      ['post', '/workflows', { name: '' }],
      ['put', '/workflows/{id}', { name: 'x', definition: 'not an object' }],
      ['post', '/templates/export', { workflowId: 'not-a-uuid' }],
      ['post', '/custom-connectors', { slug: 'Bad Slug!', spec: {} }],
      ['get', '/templates?scope=everyone', undefined],
    ] as const)(
      'rejects an invalid %s %s with the documented 400',
      async (method, path, body) => {
        const [route, query] = path.split('?');
        const target = concretePath(route) + (query ? `?${query}` : '');
        const response = await call(method, target, token, body);
        expect(response.status).toBe(400);
        expect(conformance(method, route, response)).toEqual([]);
      },
    );

    it('rejects an invalid custom connector spec with the documented 400', async () => {
      const response = await call('post', '/custom-connectors', token, {
        slug: 'empty',
        spec: {
          name: 'Empty',
          auth: { type: 'none' },
          actions: [],
          triggers: [],
        },
      });
      expect(response.status).toBe(400);
      expect(conformance('post', '/custom-connectors', response)).toEqual([]);
    });

    it('serves /about.json without authentication', async () => {
      const response = await call('get', '/about.json').expect(200);
      expect(response.body.schema_version).toBe('1.0');
      expect(conformance('get', '/about.json', response)).toEqual([]);
    });
  });
});
