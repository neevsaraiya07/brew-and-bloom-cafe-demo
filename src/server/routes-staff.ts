import { z } from 'zod';
import { getProducts } from './catalog';
import { db, getSettings } from './db';
import { publish, subscribe } from './events';
import { HttpError, num, route } from './http';
import { loadOrders, setStatus } from './orders';

const team = ['staff', 'owner'] as const;

route('GET', '/api/staff/orders', async () => ({
  active: await loadOrders("o.status IN ('NEW','ACCEPTED','PREPARING','READY')", [], 'o.placed_at', 200),
  done: await loadOrders("o.status IN ('COMPLETED','CANCELLED') AND o.updated_at > now() - interval '12 hours'", [], 'o.updated_at DESC', 60),
  prepMinutes: (await getSettings()).prepMinutes,
}), [...team]);

route('GET', '/api/events/staff', ({ res }) => subscribe('staff', res), [...team]);

route('POST', '/api/staff/orders/:number/status', async (ctx) => {
  const { status } = ctx.body(z.object({ status: z.enum(['ACCEPTED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED']) }));
  await setStatus(ctx.params.number!, status, ctx.user);
}, [...team]);

route('GET', '/api/staff/products', async () => ({
  products: (await getProducts()).map((p) => ({ id: p.id, name: p.name, category: p.category, available: p.available })),
}), [...team]);

route('POST', '/api/staff/products/:id/availability', async (ctx) => {
  const { available } = ctx.body(z.object({ available: z.boolean() }));
  const done = await db.query('UPDATE products SET available = $1, updated_at = now() WHERE id = $2', [available, num(ctx.params.id)]);
  if (!done.rowCount) throw new HttpError(404, 'Item not found');
  publish('menu', { type: 'menu' });
  publish('staff', { type: 'menu' });
}, [...team]);
