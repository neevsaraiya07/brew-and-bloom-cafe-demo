import type { IncomingMessage, ServerResponse } from 'node:http';
import { ZodError, type ZodTypeAny, type z } from 'zod';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export type Role = 'customer' | 'staff' | 'owner';
export type User = { id: number; name: string; email: string; phone: string; role: Role };
export type Ctx = {
  req: IncomingMessage; res: ServerResponse; url: URL; params: Record<string, string>;
  user: User | null; raw: Buffer;
  body<S extends ZodTypeAny>(schema: S): z.output<S>;
};
type Handler = (ctx: Ctx) => unknown | Promise<unknown>;
type Route = { method: string; pattern: RegExp; keys: string[]; roles?: Role[] | 'user'; handler: Handler };

export const routes: Route[] = [];
/** `access`: omit for public, 'user' for any signed-in account, or a list of roles. */
export function route(method: string, path: string, handler: Handler, access?: Route['roles']) {
  const keys: string[] = [];
  const pattern = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, pattern, keys, roles: access, handler });
}
export function match(method: string, path: string) {
  for (const r of routes) {
    const m = r.method === method && path.match(r.pattern);
    if (m) return { route: r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1]!)])) };
  }
  return null;
}
export function authorize(user: User | null, access: Route['roles']) {
  if (!access) return;
  if (!user) throw new HttpError(401, 'Please sign in to continue');
  if (access !== 'user' && !access.includes(user.role)) throw new HttpError(403, 'You do not have access to this');
}
export function parse<S extends ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const issue = (r.error as ZodError).issues[0]!;
  throw new HttpError(400, `${issue.path.join('.') || 'Request'}: ${issue.message}`);
}
export async function readBody(req: IncomingMessage, limit = 3_000_000) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, 'That upload is too large');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}
export function cookie(req: IncomingMessage, name: string) {
  return req.headers.cookie?.split(';').map((c) => c.trim().split('=')).find(([k]) => k === name)?.[1];
}
export const num = (v: string | undefined) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 2_147_483_647) throw new HttpError(404, 'Not found');
  return n;
};
