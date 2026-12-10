/**
 * OpenTelemetry tracing bootstrap.
 *
 * Loaded before the application with `node --import ./dist/instrumentation.js dist/server.js`,
 * because modules can only be instrumented if the hooks are in place before they are first
 * imported. Each request then produces a trace: the incoming HTTP request, the Express route,
 * every Prisma operation and the SQL it ran. A `traceparent` header from the caller is
 * honoured, so the trace continues one started upstream.
 *
 * Off unless an exporter is configured with the standard OpenTelemetry variables, e.g.
 *   OTEL_EXPORTER_OTLP_ENDPOINT=http://jaeger:4318   (see docker-compose.observability.yml)
 *   OTEL_TRACES_EXPORTER=console                     (print spans, for local debugging)
 * When off, nothing below is loaded.
 */
import { existsSync } from 'node:fs';
import { register } from 'node:module';

// Runs before the app's own config loading, so read apps/api/.env here too (local runs).
if (existsSync('.env')) process.loadEnvFile('.env');

const tracesExporter = process.env.OTEL_TRACES_EXPORTER;
const enabled =
  tracesExporter !== 'none' &&
  Boolean(
    tracesExporter ??
    process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ??
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
  );

if (enabled) {
  const [
    { NodeSDK },
    { HttpInstrumentation },
    { ExpressInstrumentation, ExpressLayerType },
    { PgInstrumentation },
    { PrismaInstrumentation },
  ] = await Promise.all([
    import('@opentelemetry/sdk-node'),
    import('@opentelemetry/instrumentation-http'),
    import('@opentelemetry/instrumentation-express'),
    import('@opentelemetry/instrumentation-pg'),
    import('@prisma/instrumentation'),
  ]);

  const instrumentations = [
    new HttpInstrumentation({
      // Probes and scrapes every few seconds would drown out real traffic.
      ignoreIncomingRequestHook: (request) =>
        request.url === '/api/health' || request.url === '/metrics',
    }),
    // Route and handler spans only; one span per middleware (helmet, body parser...) is noise.
    new ExpressInstrumentation({ ignoreLayersType: [ExpressLayerType.MIDDLEWARE] }),
    new PgInstrumentation(),
    new PrismaInstrumentation(),
  ];

  // ES modules can only be patched through a loader hook, registered before they load.
  // Limit it to the packages instrumented above (http, express, pg...): everything else,
  // our own code included, loads untouched.
  register('@opentelemetry/instrumentation/hook.mjs', import.meta.url, {
    data: {
      include: instrumentations.flatMap((instrumentation) =>
        instrumentation.getModuleDefinitions().map((definition) => definition.name),
      ),
    },
  });

  // Traces only: metrics are served by /metrics (Prometheus) and logs go to stdout (pino).
  process.env.OTEL_LOGS_EXPORTER ??= 'none';

  new NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME ?? 'employee-directory-api',
    instrumentations,
  }).start();
}
