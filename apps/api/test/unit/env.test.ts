import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/config/env';

const dir = mkdtempSync(join(tmpdir(), 'env-test-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function secretFile(name: string, contents: string): string {
  const path = join(dir, name);
  writeFileSync(path, contents);
  return path;
}

const BASE_URL = 'postgresql://app@db:5432/employee_directory';

describe('loadEnv', () => {
  it('applies defaults', () => {
    expect(loadEnv({ DATABASE_URL: BASE_URL })).toMatchObject({
      DATABASE_URL: BASE_URL,
      TRUST_PROXY: false,
      RATE_LIMIT_ENABLED: true,
      RATE_LIMIT_WINDOW_MS: 60_000,
      RATE_LIMIT_MAX: 600,
      RATE_LIMIT_WRITE_MAX: 60,
    });
  });

  it('reads secrets from *_FILE paths (Vault Agent, Kubernetes or Docker secrets)', () => {
    const env = loadEnv({
      DATABASE_URL_FILE: secretFile('url', 'postgresql://app:pw@db:5432/directory\n'),
    });
    expect(env.DATABASE_URL).toBe('postgresql://app:pw@db:5432/directory');
  });

  it('puts DATABASE_PASSWORD into the URL, percent-encoded', () => {
    const env = loadEnv({
      DATABASE_URL: BASE_URL,
      DATABASE_PASSWORD_FILE: secretFile('password', 'p@ss:w/rd%1\n'),
    });
    expect(env.DATABASE_URL).toBe(
      'postgresql://app:p%40ss%3Aw%2Frd%251@db:5432/employee_directory',
    );
    expect(decodeURIComponent(new URL(env.DATABASE_URL).password)).toBe('p@ss:w/rd%1');
  });

  it('refuses a secret given both directly and as a file, or a file it cannot read', () => {
    expect(() =>
      loadEnv({ DATABASE_URL: BASE_URL, DATABASE_URL_FILE: secretFile('dup', BASE_URL) }),
    ).toThrow('Set DATABASE_URL or DATABASE_URL_FILE, not both.');
    expect(() => loadEnv({ DATABASE_URL_FILE: join(dir, 'missing') })).toThrow(
      /Cannot read DATABASE_URL_FILE .*ENOENT/,
    );
  });

  it('parses TRUST_PROXY as a hop count, a boolean or a list of subnets', () => {
    const trust = (TRUST_PROXY: string) =>
      loadEnv({ DATABASE_URL: BASE_URL, TRUST_PROXY }).TRUST_PROXY;
    expect(trust('1')).toBe(1);
    expect(trust('false')).toBe(false);
    expect(trust('10.0.0.0/8, 127.0.0.1')).toBe('10.0.0.0/8, 127.0.0.1');
  });

  it('fails fast with a readable message', () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL is required/);
    expect(() => loadEnv({ DATABASE_URL: BASE_URL, RATE_LIMIT_ENABLED: 'yes' })).toThrow(
      /RATE_LIMIT_ENABLED/,
    );
  });
});
