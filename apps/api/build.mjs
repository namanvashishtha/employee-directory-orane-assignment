// Production build: bundles the API, its tracing bootstrap, the migrate step and the seed
// script into dist/ with esbuild.
// Third-party packages stay external (installed in node_modules); the workspace
// package @ed/shared ships TypeScript source, so it is bundled in.
import { readFileSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const external = Object.keys(pkg.dependencies).filter((name) => name !== '@ed/shared');

rmSync('dist', { recursive: true, force: true });

await build({
  entryPoints: {
    server: 'src/server.ts',
    instrumentation: 'src/instrumentation.ts',
    migrate: 'src/migrate.ts',
    seed: 'prisma/seed.ts',
  },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  sourcemap: true,
  external,
  logLevel: 'info',
});
