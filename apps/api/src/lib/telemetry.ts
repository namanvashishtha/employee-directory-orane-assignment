import { ProxyTracerProvider, trace } from '@opentelemetry/api';

/*
 * The app talks to tracing only through `@opentelemetry/api`, which is a no-op until the
 * SDK is started (see src/instrumentation.ts). With tracing off, these cost nothing.
 */

/** Trace and span ids of the current request, added to every log line to link logs and traces. */
export function activeTraceIds(): { trace_id?: string; span_id?: string } {
  const span = trace.getActiveSpan();
  if (!span) return {};
  const { traceId, spanId } = span.spanContext();
  return { trace_id: traceId, span_id: spanId };
}

/** Tags the current request's span, e.g. with the request id that also appears in logs and audit events. */
export function setSpanAttribute(name: string, value: string): void {
  trace.getActiveSpan()?.setAttribute(name, value);
}

/** Sends any buffered spans before the process exits (graceful shutdown). */
export async function shutdownTracing(): Promise<void> {
  const provider = trace.getTracerProvider();
  const sdkProvider: unknown =
    provider instanceof ProxyTracerProvider ? provider.getDelegate() : provider;
  const shutdown = (sdkProvider as { shutdown?: () => Promise<void> }).shutdown;
  if (typeof shutdown === 'function') await shutdown.call(sdkProvider);
}
