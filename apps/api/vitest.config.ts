import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['test/unit/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'integration',
          include: ['test/integration/**/*.test.ts'],
          // Creates the test database if needed and applies migrations once.
          globalSetup: ['test/helpers/global-setup.ts'],
          // Points every test worker at the test database.
          setupFiles: ['test/helpers/setup-env.ts'],
          // Integration files share one database, so run them one at a time.
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
