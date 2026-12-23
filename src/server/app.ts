import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { currentUser } from './auth';
import { config } from './config';
import { authorize, HttpError, match, parse, readBody, type Ctx } from './http';
import './routes-customer';
import './routes-owner';
import './routes-public';
import './routes-staff';

const types: Record<string, string> = {
  '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.otf': 'font/otf', '.png': 'image/png',
};

function serveStatic(res: ServerResponse, path: string) {
  let file = join('public', normalize(path).replace(/^(\.\.[/\\])+/, ''));
  if (!existsSync(file) || !statSync(file).isFile()) {
    if (extname(path)) { res.writeHead(404).end('Not found'); return; }
    file = 'public/index.html';
  }
  const asset = /\/(fonts|images)\//.test(file);
  res.writeHead(200, {
    'Content-Type': types[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': asset ? 'public, max-age=604800' : 'no-cache',
  });
  createReadStream(file).pipe(res);
}

/** Browsers send Origin on cross-site writes; anything that does not match this host is rejected (CSRF). */
function checkOrigin(req: IncomingMessage) {
  const origin = req.headers.origin;
  if (!origin) return;
  const allowed = config.appOrigin ? origin === config.appOrigin : new URL(origin).host === req.headers.host;
  if (!allowed) throw new HttpError(403, 'Request blocked: unexpected origin');
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; script-src 'self' https://checkout.razorpay.com; style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data: https:; connect-src 'self' https://*.razorpay.com; frame-src https://*.razorpay.com");
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return serveStatic(res, url.pathname);
    const found = match(req.method ?? 'GET', url.pathname);
    if (!found) throw new HttpError(404, 'Not found');
    const webhook = url.pathname === '/api/payments/webhook';
    let raw: Buffer = Buffer.alloc(0);
    if (req.method !== 'GET') {
      if (!webhook) {
        checkOrigin(req);
        if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'JSON required');
      }
      raw = await readBody(req);
    }
    const user = await currentUser(req);
    authorize(user, found.route.roles);
    const ctx: Ctx = {
      req, res, url, params: found.params, user, raw,
      body(schema) {
        let data: unknown;
        try { data = JSON.parse(raw.toString() || '{}'); } catch { throw new HttpError(400, 'Invalid JSON'); }
        return parse(schema, data);
      },
    };
    const out = await found.route.handler(ctx);
    if (!res.headersSent) {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(out ?? { ok: true }));
    }
  } catch (error) {
    const known = error instanceof HttpError;
    const duplicate = (error as { code?: string }).code === '23505';
    const status = known ? error.status : duplicate ? 409 : 500;
    if (status === 500) console.error(error);
    if (res.headersSent) { res.end(); return; }
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: known ? error.message : duplicate ? 'That already exists' : 'Something went wrong. Please try again.' }));
  }
}
export const createApp = () => createServer((req, res) => void handle(req, res));
