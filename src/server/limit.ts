import type { IncomingMessage } from 'node:http';
import { config } from './config';
import { HttpError } from './http';

/** Fixed-window, in-memory limiter. */
const hits = new Map<string, { n: number; until: number }>();
export function limit(req: IncomingMessage, bucket: string, max: number, minutes: number) {
  const forwarded = config.trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',').pop()!.trim() : '';
  const key = `${bucket}:${forwarded || req.socket.remoteAddress}`;
  const now = Date.now();
  if (hits.size > 10_000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
  const entry = hits.get(key);
  if (!entry || entry.until < now) hits.set(key, { n: 1, until: now + minutes * 60_000 });
  else if (++entry.n > max) throw new HttpError(429, 'Too many attempts. Please wait a few minutes.');
}
