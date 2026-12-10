import type { Request, RequestHandler } from 'express';
import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

/**
 * Prometheus metrics, served at GET /metrics on the API port.
 *
 * /metrics sits outside /api on purpose: nginx (and the Vite dev proxy) only forward /api,
 * so browsers cannot reach it; Prometheus scrapes the API container directly
 * (see deploy/prometheus.yml).
 *
 * Request metrics are labelled with the route *template* (`/api/v1/employees/:id`), never
 * the raw URL, so label cardinality stays bounded whatever clients send.
 */
export interface Metrics {
  /** Times every request; mount first. */
  middleware: RequestHandler;
  /** Serves the metrics in the Prometheus text format. */
  handler: RequestHandler;
  registry: Registry;
}

const LABELS = ['method', 'route', 'status_code'] as const;

export function createMetrics(): Metrics {
  // A registry per app (not prom-client's global one), so tests can build many apps.
  const registry = new Registry();
  collectDefaultMetrics({ register: registry }); // CPU, memory, event-loop lag, GC, handles

  const requests = new Counter({
    name: 'http_requests_total',
    help: 'HTTP requests handled, by method, route template and status code.',
    labelNames: LABELS,
    registers: [registry],
  });
  const duration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request latency in seconds, by method, route template and status code.',
    labelNames: LABELS,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [registry],
  });

  const middleware: RequestHandler = (req, res, next) => {
    const stopTimer = duration.startTimer();
    const matched = trackMatchedRoute(req);
    res.on('finish', () => {
      const labels = {
        method: req.method,
        route: matched.route ?? 'unmatched',
        status_code: String(res.statusCode),
      };
      requests.inc(labels);
      stopTimer(labels);
    });
    next();
  };

  const handler: RequestHandler = async (_req, res) => {
    res.type(registry.contentType).send(await registry.metrics());
  };

  return { middleware, handler, registry };
}

/**
 * Records the full route template (mount path + route path) at the moment Express matches
 * a route. Reading `req.baseUrl` later is unreliable: Express resets it when an error leaves
 * a router, so a failed request would be labelled with only half its route.
 */
function trackMatchedRoute(req: Request): { route?: string } {
  const matched: { route?: string } = {};
  let current: unknown;
  Object.defineProperty(req, 'route', {
    configurable: true,
    enumerable: true,
    get: () => current,
    set(route: { path?: unknown } | undefined) {
      current = route;
      if (typeof route?.path === 'string') {
        matched.route = `${req.baseUrl}${route.path === '/' ? '' : route.path}` || '/';
      }
    },
  });
  return matched;
}
