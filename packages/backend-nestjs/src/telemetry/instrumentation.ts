import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';

/**
 * Loaded with `node --require` before Nest (see the Dockerfile entrypoint), so
 * Express, Prisma's driver and ioredis are patched before they are imported.
 * Exporters, resource attributes and the propagator are configured through the
 * standard OTEL_* environment variables (see deploy/app/docker-compose.yml).
 */
const sdk = new NodeSDK({
  instrumentations: [
    getNodeAutoInstrumentations({
      // Low-level and per-query/command spans drown out service-level traces.
      '@opentelemetry/instrumentation-fs': { enabled: false },
      '@opentelemetry/instrumentation-dns': { enabled: false },
      '@opentelemetry/instrumentation-net': { enabled: false },
      '@opentelemetry/instrumentation-ioredis': { enabled: false },
      '@opentelemetry/instrumentation-nestjs-core': { enabled: false },
      '@opentelemetry/instrumentation-express': {
        ignoreLayersType: ['middleware', 'router'] as never,
      },
      '@opentelemetry/instrumentation-http': {
        ignoreIncomingRequestHook: (req) =>
          /^\/(ping|health)/.test(req.url ?? ''),
      },
    }),
  ],
});

sdk.start();

export const otelSdk = sdk;

export async function shutdownTelemetry(): Promise<void> {
  await sdk.shutdown();
}
