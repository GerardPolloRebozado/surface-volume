import {
  Catch,
  HttpException,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { localizeMessage, resolveLocale } from './server-messages';

@Catch()
export class LocalizedExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<{
      headers?: { cookie?: string; 'accept-language'?: string };
    }>();
    const response = context.getResponse<{
      status: (code: number) => { json: (body: unknown) => void };
    }>();
    const locale = resolveLocale(request.headers ?? {});

    if (!(exception instanceof HttpException)) {
      response.status(500).json({
        statusCode: 500,
        message: localizeMessage('Internal server error', locale),
      });
      return;
    }

    const status = exception.getStatus();
    const body = exception.getResponse();
    if (typeof body === 'string') {
      response.status(status).json({
        statusCode: status,
        message: localizeMessage(body, locale),
      });
      return;
    }

    const payload = body as Record<string, unknown>;
    const message = payload.message;
    if (typeof message !== 'string' && !Array.isArray(message)) {
      // Structured bodies without a message (e.g. Terminus health responses:
      // { status, info, error, details }) pass through untouched; adding
      // fields would break their documented schemas.
      response.status(status).json(payload);
      return;
    }
    response.status(status).json({
      ...payload,
      statusCode:
        typeof payload.statusCode === 'number' ? payload.statusCode : status,
      message: localizeMessage(message as string | string[], locale),
    });
  }
}
