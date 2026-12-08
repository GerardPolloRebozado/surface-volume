import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import * as fs from 'fs';
import * as path from 'path';
import cookieParser from 'cookie-parser';
import { Logger, LoggerErrorInterceptor } from 'nestjs-pino';
import { TelemetryRouteInterceptor } from './telemetry/route.interceptor';
import { setupOpenApi } from './openapi';
import { corsOrigins } from './cors-origins';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });

  app.enableShutdownHooks();
  const logger = app.get(Logger);
  app.useLogger(logger);
  app.useGlobalInterceptors(
    new TelemetryRouteInterceptor(),
    new LoggerErrorInterceptor(),
  );

  app.use(cookieParser());
  app.use((req: any, _res: any, next: any) => {
    if (!req.headers.authorization && req.cookies?.access_token) {
      req.headers.authorization = `Bearer ${req.cookies.access_token}`;
    }
    next();
  });

  // CORS for KMP frontend (Android emulator + web)
  app.enableCors({
    origin: corsOrigins(process.env.WEB_URL),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });

  const document = setupOpenApi(app);

  const openapiPath = path.join(__dirname, '..', 'openapi.json');
  fs.writeFileSync(openapiPath, JSON.stringify(document, null, 2));

  const port = process.env.PORT ?? 8080;
  await app.listen(port);
  logger.log(`API running on http://localhost:${port}`);
  logger.log(`Ping endpoint: http://localhost:${port}/ping`);
  logger.log(`OpenAPI spec: http://localhost:${port}/api-json`);
  logger.log(`OpenAPI JSON written to ${openapiPath}`);
}
bootstrap();
