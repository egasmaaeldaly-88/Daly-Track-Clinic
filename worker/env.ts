import type { Role } from '../shared';

export interface Env {
  DB: D1Database;
  CENTER_SLUG: string;
  ACCESS_CODE: string;
  SESSION_SECRET: string;
}
export interface Session {
  centerId: string;
  role: Role | null;
  staffId: string | null;
  exp: number; // epoch seconds
}
export interface AppEnv {
  Bindings: Env;
  Variables: { requestId: string; session: Session };
}
