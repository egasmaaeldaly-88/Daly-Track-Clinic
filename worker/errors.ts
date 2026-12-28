import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ErrorCode } from '../shared';
import type { AppEnv } from './env';

export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: ErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}
export const notFound = () => new ApiError(404, 'NOT_FOUND', 'Not found');

export const errorResponse = (c: Context<AppEnv>, e: ApiError) =>
  c.json(
    { error: { code: e.code, message: e.message, fields: e.fields, requestId: c.get('requestId') } },
    e.status,
  );
