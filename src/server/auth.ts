import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { promisify } from 'node:util';
import { config } from './config';
import { db, type Queryable } from './db';
import { cookie, type User } from './http';

const derive = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
export const token = () => randomBytes(24).toString('base64url');
const sha = (v: string) => createHash('sha256').update(v).digest('hex');

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt, 64)).toString('hex')}`;
}
export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  const actual = await derive(password, Buffer.from(salt!, 'hex'), 64);
  return timingSafeEqual(actual, Buffer.from(hash!, 'hex'));
}
const cookieFlags = () => `Path=/; HttpOnly; SameSite=Lax${config.production ? '; Secure' : ''}`;

export async function startSession(res: ServerResponse, userId: number, q: Queryable = db) {
  const value = token();
  await q.query("INSERT INTO sessions(token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '14 days')", [sha(value), userId]);
  res.setHeader('Set-Cookie', `sid=${value}; Max-Age=1209600; ${cookieFlags()}`);
}
export async function endSession(req: IncomingMessage, res: ServerResponse) {
  const value = cookie(req, 'sid');
  if (value) await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha(value)]);
  res.setHeader('Set-Cookie', `sid=; Max-Age=0; ${cookieFlags()}`);
}
export async function currentUser(req: IncomingMessage): Promise<User | null> {
  const value = cookie(req, 'sid');
  if (!value) return null;
  const { rows } = await db.query<User>(`SELECT u.id, u.name, u.email, u.phone, r.name AS role FROM sessions s
    JOIN users u ON u.id = s.user_id JOIN roles r ON r.id = u.role_id
    WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active`, [sha(value)]);
  return rows[0] ?? null;
}
