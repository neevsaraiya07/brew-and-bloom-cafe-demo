import { z } from 'zod';
import { endSession, hashPassword, startSession, verifyPassword } from './auth';
import { config, razorpayEnabled } from './config';
import { db } from './db';
import { subscribe } from './events';
import { HttpError, num, parse, route, type Ctx } from './http';
import { limit } from './limit';
import { announce, cartSchema, loadOrders, markPaid, orderSchema, phone, placeOrder, pointsBalance, quote, setStatus } from './orders';
import { validSignature } from './razorpay';
import { book, reservationSchema, slots } from './reservations';

const email = z.string().trim().toLowerCase().email('Enter a valid email').max(120);
const password = z.string().min(8, 'Use at least 8 characters').max(100);

route('GET', '/api/me', async ({ user }) => ({ user }));

route('POST', '/api/auth/register', async (ctx) => {
  limit(ctx.req, 'register', 20, 60);
  const b = ctx.body(z.object({ name: z.string().trim().min(2).max(60), email, phone, password }));
  if ((await db.query('SELECT 1 FROM users WHERE email = $1', [b.email])).rowCount) throw new HttpError(409, 'That email already has an account');
  const { id } = (await db.query(`INSERT INTO users(role_id, name, email, phone, password_hash)
    VALUES ((SELECT id FROM roles WHERE name = 'customer'), $1, $2, $3, $4) RETURNING id`,
    [b.name, b.email, b.phone, await hashPassword(b.password)])).rows[0];
  await startSession(ctx.res, id);
  return { user: { id, name: b.name, email: b.email, phone: b.phone, role: 'customer' } };
});

route('POST', '/api/auth/login', async (ctx) => {
  limit(ctx.req, 'login', 20, 15);
  const b = ctx.body(z.object({ email, password: z.string().max(100) }));
  const u = (await db.query(`SELECT u.*, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE email = $1`, [b.email])).rows[0];
  if (!u || !u.active || !(await verifyPassword(b.password, u.password_hash))) throw new HttpError(401, 'Email or password is incorrect');
  await startSession(ctx.res, u.id);
  return { user: { id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role } };
});

route('POST', '/api/auth/logout', async ({ req, res }) => { await endSession(req, res); });

route('POST', '/api/me/profile', async (ctx) => {
  const b = ctx.body(z.object({ name: z.string().trim().min(2).max(60), phone, currentPassword: z.string().max(100).default(''), newPassword: z.string().max(100).default('') }));
  const id = ctx.user!.id;
  if (b.newPassword) {
    parse(password, b.newPassword);
    const { password_hash } = (await db.query('SELECT password_hash FROM users WHERE id = $1', [id])).rows[0];
    if (!(await verifyPassword(b.currentPassword, password_hash))) throw new HttpError(400, 'Current password is incorrect');
    await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [await hashPassword(b.newPassword), id]);
    await db.query('DELETE FROM sessions WHERE user_id = $1', [id]);
    await startSession(ctx.res, id);
  }
  await db.query('UPDATE users SET name = $1, phone = $2, updated_at = now() WHERE id = $3', [b.name, b.phone, id]);
  return { user: { ...ctx.user, name: b.name, phone: b.phone } };
}, 'user');

route('GET', '/api/me/summary', async ({ user }) => ({
  points: await pointsBalance(user!.id),
  ledger: (await db.query(`SELECT l.kind, l.points, l.created_at AS "at", o.number FROM loyalty_transactions l
    LEFT JOIN orders o ON o.id = l.order_id WHERE l.user_id = $1 ORDER BY l.id DESC LIMIT 20`, [user!.id])).rows,
  orders: (await loadOrders('o.user_id = $1', [user!.id], 'o.placed_at DESC', 25)),
  reviewed: (await db.query('SELECT o.number FROM reviews r JOIN orders o ON o.id = r.order_id WHERE r.user_id = $1', [user!.id])).rows.map((r) => r.number),
  reservations: (await db.query(`SELECT r.id, r.guests, r.status, r.starts_at AS "startsAt", t.label AS "table" FROM reservations r
    JOIN tables t ON t.id = r.table_id WHERE r.user_id = $1 ORDER BY r.starts_at DESC LIMIT 20`, [user!.id])).rows,
}), 'user');

route('POST', '/api/me/favorites', async (ctx) => {
  const b = ctx.body(z.object({ id: z.number().int().positive().optional(), on: z.boolean().optional(), merge: z.array(z.number().int().positive()).max(200).optional() }));
  const add = (productId: number) => db.query('INSERT INTO favorites(user_id, product_id) SELECT $1, id FROM products WHERE id = $2 ON CONFLICT DO NOTHING', [ctx.user!.id, productId]);
  for (const id of b.merge ?? []) await add(id);
  if (b.id) b.on ? await add(b.id) : await db.query('DELETE FROM favorites WHERE user_id = $1 AND product_id = $2', [ctx.user!.id, b.id]);
  return { ids: (await db.query('SELECT product_id FROM favorites WHERE user_id = $1', [ctx.user!.id])).rows.map((r) => r.product_id) };
}, 'user');

route('POST', '/api/quote', async (ctx) => {
  limit(ctx.req, 'quote', 120, 10);
  const q = await quote(db, ctx.body(cartSchema), ctx.user);
  return { subtotal: q.subtotal, discount: q.discount, rewardDiscount: q.rewardDiscount, tax: q.tax, total: q.total };
});

const payment = (o: any) => o.status === 'PENDING_PAYMENT'
  ? { keyId: config.razorpay.keyId, orderId: o.gateway_order_id, amount: o.total } : null;

route('POST', '/api/orders', async (ctx) => {
  limit(ctx.req, 'order', 40, 10);
  const o = await placeOrder(ctx.body(orderSchema), ctx.user);
  return { number: o.number, token: o.access_token, status: o.status, payment: payment(o) };
});

/** An order is visible to whoever holds its secret link, its owner, or the team. */
async function guard(ctx: Ctx, given: string) {
  const o = (await db.query('SELECT * FROM orders WHERE number = $1', [ctx.params.number])).rows[0];
  const allowed = o && ((given && given === o.access_token) || (ctx.user && (ctx.user.id === o.user_id || ctx.user.role !== 'customer')));
  if (!allowed) throw new HttpError(404, 'Order not found');
  return o;
}
const fromQuery = (ctx: Ctx) => ctx.url.searchParams.get('t') ?? '';

route('GET', '/api/orders/:number', async (ctx) => {
  const o = await guard(ctx, fromQuery(ctx));
  const [order] = await loadOrders('o.id = $1', [o.id]);
  const reviewed = Boolean((await db.query('SELECT 1 FROM reviews WHERE order_id = $1', [o.id])).rowCount);
  return { order: { ...order, history: order.history.map(({ status, at }: any) => ({ status, at })) }, reviewed, payment: razorpayEnabled() ? payment(o) : null };
});
route('GET', '/api/events/order/:number', async (ctx) => {
  await guard(ctx, fromQuery(ctx));
  subscribe(`order:${ctx.params.number}`, ctx.res);
});

const withToken = z.object({ t: z.string().max(64).default('') });

route('POST', '/api/orders/:number/cancel', async (ctx) => {
  const o = await guard(ctx, ctx.body(withToken).t);
  if (!['NEW', 'PENDING_PAYMENT'].includes(o.status)) throw new HttpError(409, 'The café has already accepted this order. Please speak to the counter.');
  await setStatus(o.number, 'CANCELLED', ctx.user?.role === 'customer' ? ctx.user : null);
});

route('POST', '/api/orders/:number/verify-payment', async (ctx) => {
  const b = ctx.body(withToken.extend({ razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string() }));
  const o = await guard(ctx, b.t);
  if (!razorpayEnabled() || b.razorpay_order_id !== o.gateway_order_id ||
      !validSignature(`${b.razorpay_order_id}|${b.razorpay_payment_id}`, b.razorpay_signature, config.razorpay.keySecret)) {
    throw new HttpError(400, 'Payment could not be verified. You have not been marked as paid.');
  }
  await markPaid(b.razorpay_order_id, b.razorpay_payment_id);
});

route('POST', '/api/payments/webhook', async ({ req, raw }) => {
  const secret = config.razorpay.webhookSecret;
  if (!secret || !validSignature(raw, String(req.headers['x-razorpay-signature'] ?? ''), secret)) throw new HttpError(400, 'Bad signature');
  const event = JSON.parse(raw.toString());
  if (event.event === 'payment.captured') {
    const p = event.payload.payment.entity;
    await markPaid(p.order_id, p.id, p.amount);
  }
});

route('POST', '/api/orders/:number/review', async (ctx) => {
  const b = ctx.body(withToken.extend({ rating: z.number().int().min(1).max(5), comment: z.string().trim().min(3, 'Tell us a little more').max(400) }));
  const o = await guard(ctx, b.t);
  if (ctx.user && ctx.user.role !== 'customer') throw new HttpError(403, 'Only the customer can review an order');
  if (o.status !== 'COMPLETED') throw new HttpError(409, 'You can review once your order is complete');
  const [first, last] = o.customer_name.split(' ');
  const inserted = await db.query(`INSERT INTO reviews(user_id, order_id, author, rating, comment) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
    [o.user_id, o.id, last ? `${first} ${last[0]}.` : first, b.rating, b.comment]);
  if (!inserted.rowCount) throw new HttpError(409, 'You have already reviewed this order');
  announce(o);
});

route('GET', '/api/reservations/slots', async ({ url }) => {
  const q = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), guests: z.coerce.number().int().min(1).max(12) }), Object.fromEntries(url.searchParams));
  return { slots: await slots(q.date, q.guests) };
});
route('POST', '/api/reservations', async (ctx) => {
  limit(ctx.req, 'reserve', 10, 60);
  return book(ctx.body(reservationSchema), ctx.user);
});
route('POST', '/api/reservations/:id/cancel', async (ctx) => {
  const { t } = ctx.body(withToken);
  const r = (await db.query('SELECT * FROM reservations WHERE id = $1', [num(ctx.params.id)])).rows[0];
  if (!r || !((t && t === r.access_token) || (ctx.user && ctx.user.id === r.user_id))) throw new HttpError(404, 'Booking not found');
  const done = await db.query("UPDATE reservations SET status = 'cancelled', updated_at = now() WHERE id = $1 AND status = 'booked' AND starts_at > now()", [r.id]);
  if (!done.rowCount) throw new HttpError(409, 'This booking can no longer be cancelled');
});
