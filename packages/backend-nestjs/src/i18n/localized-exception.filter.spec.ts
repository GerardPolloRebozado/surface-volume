import { HttpException, NotFoundException } from '@nestjs/common';
import { LocalizedExceptionFilter } from './localized-exception.filter';

function run(
  exception: unknown,
  headers: Record<string, string | undefined>,
): { status: number; body: Record<string, unknown> } {
  let status = 0;
  let body: Record<string, unknown> = {};
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ headers }),
      getResponse: () => ({
        status: (code: number) => {
          status = code;
          return {
            json: (payload: Record<string, unknown>) => {
              body = payload;
            },
          };
        },
      }),
    }),
  };
  new LocalizedExceptionFilter().catch(exception, host as never);
  return { status, body };
}

describe('LocalizedExceptionFilter', () => {
  it('localizes a known message from the area.lang cookie', () => {
    const { status, body } = run(new NotFoundException('Workflow not found'), {
      cookie: 'area.lang=fr',
    });
    expect(status).toBe(404);
    expect(body).toMatchObject({
      statusCode: 404,
      message: 'Workflow introuvable',
    });
  });

  it('localizes from Accept-Language when no cookie is present', () => {
    const { body } = run(new HttpException('Connection not found', 404), {
      'accept-language': 'es-ES,es;q=0.9',
    });
    expect(body.message).toBe('Conexión no encontrada');
  });

  it('leaves unknown messages unchanged in English', () => {
    const { body } = run(new HttpException('Something new', 422), {
      'accept-language': 'fr-FR',
    });
    expect(body.message).toBe('Something new');
  });

  it('passes structured bodies without a message through untouched', () => {
    const healthBody = {
      status: 'error',
      info: { database: { status: 'up' } },
      error: { hook_runner: { status: 'down' } },
      details: { database: { status: 'up' } },
    };
    const { status, body } = run(new HttpException(healthBody, 503), {
      cookie: 'area.lang=fr',
    });
    expect(status).toBe(503);
    expect(body).toEqual(healthBody);
    expect(body).not.toHaveProperty('statusCode');
  });

  it('maps unexpected errors to a localized 500 without leaking internals', () => {
    const { status, body } = run(new Error('boom with secrets'), {
      cookie: 'area.lang=ca',
    });
    expect(status).toBe(500);
    expect(body.message).toBe('Error intern del servidor');
    expect(JSON.stringify(body)).not.toContain('boom');
  });
});
