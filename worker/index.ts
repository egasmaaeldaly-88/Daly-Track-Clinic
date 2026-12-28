import { Hono } from 'hono';
import type { AppEnv } from './env';
import { ApiError, errorResponse, notFound } from './errors';
import { register } from './routes';

const app = new Hono<AppEnv>();

app.use('*', async (c, next) => {
  c.set('requestId', crypto.randomUUID());
  await next();
  c.res.headers.set('Cache-Control', 'no-store');
  c.res.headers.set('X-Content-Type-Options', 'nosniff');
});

// State-changing requests must come from this origin.
app.use('*', async (c, next) => {
  if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('Origin') !== new URL(c.req.url).origin) {
    throw new ApiError(403, 'BAD_ORIGIN', 'Origin not allowed');
  }
  await next();
});

register(app);

app.notFound((c) => errorResponse(c, notFound()));
app.onError((err, c) => {
  if (err instanceof ApiError) return errorResponse(c, err);
  console.error(c.get('requestId'), err.name); // no SQL or personal data in logs
  return errorResponse(c, new ApiError(500, 'INTERNAL', 'Unexpected error'));
});

export default app;
