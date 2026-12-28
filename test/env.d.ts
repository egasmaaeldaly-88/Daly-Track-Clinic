declare namespace Cloudflare {
  interface Env extends Record<never, never> {
    DB: D1Database;
    CENTER_SLUG: string;
    ACCESS_CODE: string;
    SESSION_SECRET: string;
    TEST_MIGRATIONS: import('cloudflare:test').D1Migration[];
  }
}
