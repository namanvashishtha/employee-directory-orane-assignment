import { pino, type Logger } from 'pino';
import type { Env } from '../config/env';
import { activeTraceIds } from './telemetry';

export type { Logger };

export function createLogger(env: Pick<Env, 'LOG_LEVEL' | 'NODE_ENV'>): Logger {
  return pino({
    level: env.LOG_LEVEL,
    // Human-friendly logs locally; structured JSON (for log aggregation) everywhere else.
    ...(env.NODE_ENV === 'development'
      ? {
          transport: {
            target: 'pino-pretty',
            options: { singleLine: true, ignore: 'pid,hostname' },
          },
        }
      : {}),
    // With tracing on, every line carries trace_id/span_id, so a log line leads to its trace.
    mixin: activeTraceIds,
    redact: ['req.headers.authorization', 'req.headers.cookie'],
  });
}
