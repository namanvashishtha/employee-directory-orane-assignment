import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/**
 * Settings that are secrets. Each can also be given as `<NAME>_FILE`: the path of a file
 * holding the value. That is how secret managers hand secrets to an application: Vault
 * Agent and the Secrets Store CSI driver render files, and Docker and Kubernetes mount
 * secrets as files. The value never has to sit in an environment variable, where it would
 * leak into `docker inspect`, crash reports and child processes.
 */
export const SECRET_SETTINGS = ['DATABASE_URL', 'DATABASE_PASSWORD'] as const;

const flag = (defaultValue: 'true' | 'false') =>
  z
    .enum(['true', 'false'], { error: 'must be true or false' })
    .default(defaultValue)
    .transform((value) => value === 'true');

const positiveInt = (defaultValue: number) =>
  z.coerce.number().int().positive().default(defaultValue);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z
      .string({ error: 'DATABASE_URL is required (see apps/api/.env.example)' })
      .min(1, { error: 'DATABASE_URL is required (see apps/api/.env.example)' }),
    /** Optional: kept out of DATABASE_URL so the URL itself is not a secret. */
    DATABASE_PASSWORD: z.string().min(1).optional(),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    /** Comma-separated list of origins allowed to call the API cross-origin. */
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    /**
     * Which proxies may set X-Forwarded-For (Express `trust proxy`): a hop count, true/false,
     * or addresses/subnets. Default false: the client is whoever opened the connection. Behind
     * exactly one reverse proxy (nginx in Docker), set 1, so the client is the address that
     * proxy saw and nobody can dodge the rate limit by sending their own X-Forwarded-For.
     */
    TRUST_PROXY: z.string().default('false').transform(parseTrustProxy),
    RATE_LIMIT_ENABLED: flag('true'),
    RATE_LIMIT_WINDOW_MS: positiveInt(60_000),
    /** Requests per client per window, all endpoints together. */
    RATE_LIMIT_MAX: positiveInt(600),
    /** Writes (POST/PUT) per client per window, on top of the overall limit. */
    RATE_LIMIT_WRITE_MAX: positiveInt(60),
  })
  .transform(({ DATABASE_PASSWORD, ...env }) => ({
    ...env,
    DATABASE_URL: withPassword(env.DATABASE_URL, DATABASE_PASSWORD),
  }));

export type Env = z.output<typeof envSchema>;

/**
 * Reads and validates configuration once at start-up, so a misconfigured
 * deployment fails immediately with a clear message instead of at first request.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (source === process.env && existsSync('.env')) process.loadEnvFile('.env');

  const result = envSchema.safeParse(resolveSecretFiles(source));
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

/** Replaces `<NAME>_FILE` settings with the contents of the file they point to. */
export function resolveSecretFiles(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const resolved: NodeJS.ProcessEnv = { ...source };
  for (const name of SECRET_SETTINGS) {
    const path = source[`${name}_FILE`];
    if (!path) continue;
    if (source[name]) throw new Error(`Set ${name} or ${name}_FILE, not both.`);
    try {
      // Secret files usually end with a newline (`echo value > file`); it is not part of the value.
      resolved[name] = readFileSync(path, 'utf8').replace(/\r?\n$/, '');
    } catch (error) {
      const reason = (error as NodeJS.ErrnoException).code ?? 'unreadable';
      throw new Error(`Cannot read ${name}_FILE (${path}): ${reason}`, { cause: error });
    }
  }
  return resolved;
}

/** Puts the password into a PostgreSQL URL (percent-encoded, so any character is safe). */
function withPassword(databaseUrl: string, password: string | undefined): string {
  if (password === undefined) return databaseUrl;
  const url = new URL(databaseUrl);
  url.password = encodeURIComponent(password);
  return url.toString();
}

function parseTrustProxy(value: string): boolean | number | string {
  const trimmed = value.trim();
  if (trimmed === 'true' || trimmed === 'false') return trimmed === 'true';
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}
