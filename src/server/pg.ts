/**
 * Minimal PostgreSQL wire-protocol client (parameterised queries, SCRAM auth, TLS, pooling).
 * It exposes the same `query(sql, params) -> { rows, rowCount }` shape as node-postgres,
 * so it can be swapped for the `pg` package without touching the callers.
 */
import net from 'node:net';
import tls from 'node:tls';
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';

export type Result<T = any> = { rows: T[]; rowCount: number };
export type Queryable = { query<T = any>(sql: string, params?: unknown[]): Promise<Result<T>> };

const i32 = (n: number) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
const i16 = (n: number) => { const b = Buffer.alloc(2); b.writeInt16BE(n); return b; };
const cstr = (s: string) => Buffer.from(s + '\0');
const msg = (type: string, ...parts: Buffer[]) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from(type), i32(body.length + 4), body]);
};
const hmac = (key: Buffer, data: string) => createHmac('sha256', key).update(data).digest();

export class PgError extends Error {
  code: string;
  constructor(fields: Record<string, string>) { super(fields.M); this.code = fields.C ?? ''; }
}

function decode(oid: number, v: string): unknown {
  if (oid === 20 || oid === 21 || oid === 23 || oid === 1700 || oid === 701) return Number(v);
  if (oid === 16) return v === 't';
  if (oid === 114 || oid === 3802) return JSON.parse(v);
  if (oid === 1184) return new Date(v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).toISOString();
  return v;
}
function encode(v: unknown): Buffer | null {
  if (v === null || v === undefined) return null;
  if (Buffer.isBuffer(v)) return Buffer.from('\\x' + v.toString('hex'));
  if (v instanceof Date) return Buffer.from(v.toISOString());
  if (typeof v === 'object') return Buffer.from(JSON.stringify(v));
  return Buffer.from(String(v));
}

class Connection {
  private sock!: net.Socket;
  private buf: Buffer = Buffer.alloc(0);
  private waiter: ((type: string, body: Buffer) => void) | null = null;
  private fail: ((e: Error) => void) | null = null;
  dead = false;

  static async open(url: string): Promise<Connection> {
    const c = new Connection();
    await c.connect(new URL(url));
    return c;
  }

  private attach(sock: net.Socket) {
    this.sock = sock;
    sock.on('data', (d: Buffer) => { this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d; this.drain(); });
    const die = (e?: Error) => { this.dead = true; this.fail?.(e ?? new Error('Database connection closed')); this.fail = this.waiter = null; };
    sock.on('error', die);
    sock.on('close', () => die());
  }
  private drain() {
    while (this.waiter && this.buf.length >= 5) {
      const len = this.buf.readInt32BE(1);
      if (this.buf.length < len + 1) return;
      const type = String.fromCharCode(this.buf[0]!);
      const body = this.buf.subarray(5, len + 1);
      this.buf = this.buf.subarray(len + 1);
      this.waiter(type, body);
    }
  }
  /** Send bytes and handle replies until ReadyForQuery. */
  private exchange(out: Buffer, on: (type: string, body: Buffer) => void): Promise<void> {
    if (this.dead) return Promise.reject(new Error('Database connection closed'));
    return new Promise((resolve, reject) => {
      let error: Error | null = null;
      this.fail = reject;
      this.waiter = (type, body) => {
        try {
          if (type === 'E') {
            const f: Record<string, string> = {};
            for (const part of body.toString().split('\0')) if (part) f[part[0]!] = part.slice(1);
            error = new PgError(f);
          } else if (type === 'Z') {
            this.waiter = this.fail = null;
            error ? reject(error) : resolve();
          } else on(type, body);
        } catch (e) { error = e as Error; }
      };
      this.sock.write(out);
      this.drain();
    });
  }

  private async connect(url: URL) {
    const host = url.searchParams.get('host') ?? (url.hostname || 'localhost');
    const port = Number(url.port || 5432);
    const user = decodeURIComponent(url.username);
    const password = decodeURIComponent(url.password);
    const database = url.pathname.slice(1) || user;
    const sock = await new Promise<net.Socket>((res, rej) => {
      const s = host.startsWith('/') ? net.connect(`${host}/.s.PGSQL.${port}`) : net.connect(port, host);
      s.once('connect', () => res(s)).once('error', rej);
    });
    if (url.searchParams.get('sslmode') === 'require') {
      sock.write(Buffer.concat([i32(8), i32(80877103)]));
      const answer = await new Promise<string>((res) => sock.once('data', (d) => res(d.toString())));
      if (answer !== 'S') throw new Error('Database server refused TLS');
      const secure = await new Promise<tls.TLSSocket>((res, rej) => {
        const t = tls.connect({ socket: sock, servername: host }, () => res(t));
        t.once('error', rej);
      });
      this.attach(secure);
    } else this.attach(sock);

    const params = Buffer.concat([i32(196608), cstr('user'), cstr(user), cstr('database'), cstr(database), Buffer.from([0])]);
    let first = '', nonce = '', serverSig = '';
    await this.exchange(Buffer.concat([i32(params.length + 4), params]), (type, body) => {
      if (type !== 'R') return;
      const code = body.readInt32BE(0);
      if (code === 3) this.sock.write(msg('p', cstr(password)));
      else if (code === 5) {
        const md5 = (b: Buffer | string) => createHash('md5').update(b).digest('hex');
        this.sock.write(msg('p', cstr('md5' + md5(Buffer.concat([Buffer.from(md5(password + user)), body.subarray(4, 8)])))));
      } else if (code === 10) {
        nonce = randomBytes(18).toString('base64');
        first = `n=,r=${nonce}`;
        const initial = Buffer.from('n,,' + first);
        this.sock.write(msg('p', cstr('SCRAM-SHA-256'), i32(initial.length), initial));
      } else if (code === 11) {
        const server = body.subarray(4).toString();
        const attrs = Object.fromEntries(server.split(',').map((p) => [p[0], p.slice(2)]));
        if (!attrs.r?.startsWith(nonce)) throw new Error('SCRAM nonce mismatch');
        const salted = pbkdf2Sync(password, Buffer.from(attrs.s!, 'base64'), Number(attrs.i), 32, 'sha256');
        const clientKey = hmac(salted, 'Client Key');
        const stored = createHash('sha256').update(clientKey).digest();
        const final = `c=biws,r=${attrs.r}`;
        const auth = `${first},${server},${final}`;
        const sig = hmac(stored, auth);
        const proof = Buffer.from(clientKey.map((b, i) => b ^ sig[i]!)).toString('base64');
        serverSig = hmac(hmac(salted, 'Server Key'), auth).toString('base64');
        this.sock.write(msg('p', Buffer.from(`${final},p=${proof}`)));
      } else if (code === 12) {
        if (body.subarray(4).toString() !== `v=${serverSig}`) throw new Error('SCRAM server signature mismatch');
      }
    });
    await this.exec("SET TIME ZONE 'UTC'; SET datestyle TO ISO");
  }

  /** Multi-statement SQL without parameters (migrations). */
  exec(sql: string) { return this.exchange(msg('Q', cstr(sql)), () => {}); }

  async query<T = any>(sql: string, params: unknown[] = []): Promise<Result<T>> {
    const binds: Buffer[] = [];
    for (const p of params) {
      const v = encode(p);
      binds.push(v ? Buffer.concat([i32(v.length), v]) : i32(-1));
    }
    const out = Buffer.concat([
      msg('P', cstr(''), cstr(sql), i16(0)),
      msg('B', cstr(''), cstr(''), i16(0), i16(params.length), ...binds, i16(0)),
      msg('D', Buffer.from('P'), cstr('')),
      msg('E', cstr(''), i32(0)),
      msg('S'),
    ]);
    const rows: any[] = [];
    let cols: { name: string; oid: number }[] = [];
    let rowCount = 0;
    await this.exchange(out, (type, body) => {
      if (type === 'T') {
        let o = 2;
        cols = [];
        for (let n = body.readInt16BE(0); n > 0; n--) {
          const end = body.indexOf(0, o);
          cols.push({ name: body.toString('utf8', o, end), oid: body.readInt32BE(end + 7) });
          o = end + 19;
        }
      } else if (type === 'D') {
        const row: Record<string, unknown> = {};
        let o = 2;
        for (const c of cols) {
          const len = body.readInt32BE(o);
          o += 4;
          row[c.name] = len < 0 ? null : decode(c.oid, body.toString('utf8', o, o + Math.max(len, 0)));
          o += Math.max(len, 0);
        }
        rows.push(row);
      } else if (type === 'C') {
        rowCount = Number(body.toString().replace('\0', '').split(' ').pop()) || rows.length;
      }
    });
    return { rows, rowCount };
  }
  close() { this.sock.end(msg('X')); }
}

export class Pool implements Queryable {
  private idle: Connection[] = [];
  private size = 0;
  private queue: (() => void)[] = [];
  private url: string;
  private max: number;
  constructor(url: string, max = 8) { this.url = url; this.max = max; }

  private async acquire(): Promise<Connection> {
    for (;;) {
      const c = this.idle.pop();
      if (c) { if (!c.dead) return c; this.size--; continue; }
      if (this.size < this.max) {
        this.size++;
        try { return await Connection.open(this.url); } catch (e) { this.size--; throw e; }
      }
      await new Promise<void>((r) => this.queue.push(r));
    }
  }
  private release(c: Connection) {
    if (c.dead) this.size--; else this.idle.push(c);
    this.queue.shift()?.();
  }
  private async withConnection<T>(fn: (c: Connection) => Promise<T>) {
    const c = await this.acquire();
    try { return await fn(c); } finally { this.release(c); }
  }
  query<T = any>(sql: string, params?: unknown[]) { return this.withConnection((c) => c.query<T>(sql, params)); }
  exec(sql: string) { return this.withConnection((c) => c.exec(sql)); }
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    return this.withConnection(async (c) => {
      await c.exec('BEGIN');
      try { const out = await fn(c); await c.exec('COMMIT'); return out; }
      catch (e) { if (!c.dead) await c.exec('ROLLBACK'); throw e; }
    });
  }
  end() { for (const c of this.idle.splice(0)) c.close(); this.size = 0; }
}
