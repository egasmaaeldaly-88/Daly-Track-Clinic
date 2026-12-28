import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations('migrations'),
          // Fake values used by tests only.
          ACCESS_CODE: 'test-only-access-code',
          SESSION_SECRET: 'test-only-session-secret-0123456789abcdef',
        },
      },
    })),
  ],
  test: { setupFiles: ['./test/setup.ts'] },
});
