import { z } from 'zod';
import { couponDiscount, resolveOptions, totals, unitPrice } from '../shared/pricing';
import { token } from './auth';
import { getProducts } from './catalog';
import { razorpayEnabled } from './config';
import { db, getSettings, type Queryable } from './db';
import { publish } from './events';
import { HttpError, type User } from './http';
import { createGatewayOrder } from './razorpay';

export const cartSchema = z.object({
  items: z.array(z.object({
    productId: z.number().int().positive(),
    optionIds: z.array(z.number().int().positive()).max(30),
    qty: z.number().int().min(1).max(20),
  })).min(1, 'Your cart is empty').max(30),
  couponCode: z.string().trim().max(30).default(''),
  redeem: z.boolean().default(false),
});
export const phone = z.string().trim().regex(/^\+?[\d ]{10,15}$/, 'Enter a valid phone number');
export const orderSchema = cartSchema.extend({
  requestKey: z.string().min(16).max(64),
  name: z.string().trim().min(2, 'Enter your name').max(60),
  phone,
  type: z.enum(['dine-in', 'takeaway']),
  tableId: z.number().int().positive().nullable().default(null),
  paymentMethod: z.enum(['cash', 'counter', 'razorpay']),
  notes: z.string().trim().max(300).default(''),
  allergyNote: z.string().trim().max(300).default(''),
  expectedTotal: z.number().int().nonnegative(),
});

export const pointsBalance = async (userId: number, q: Queryable = db) =>
  (await q.query('SELECT COALESCE(SUM(points), 0)::int AS n FROM loyalty_transactions WHERE user_id = $1', [userId])).rows[0].n as number;

/** The only place money is calculated for a new order. Pass `lock` inside the order transaction. */
export async function quote(q: Queryable, input: z.output<typeof cartSchema>, user: User | null, lock = false) {
  const settings = await getSettings(q);
  const products = await getProducts(q);
  const lines = input.items.map((item) => {
    const product = products.find((p) => p.id === item.productId);
    if (!product) throw new HttpError(409, 'An item in your cart is no longer on the menu');
    if (!product.available) throw new HttpError(409, `${product.name} just sold out. Please remove it from your cart.`);
    let chosen;
    try { chosen = resolveOptions(product.options, item.optionIds); } catch (e) { throw new HttpError(409, `${product.name}: ${(e as Error).message}`); }
    return {
      product, qty: item.qty, unit: unitPrice(product.price, chosen),
      optionIds: chosen.map((o) => o.id),
      options: chosen.filter((o) => o.name !== 'None').map((o) => `${o.group}: ${o.name}`).join(' · '),
      allergens: [...new Set([...product.allergens, ...chosen.map((o) => o.allergen).filter(Boolean)])],
    };
  });
  const subtotal = lines.reduce((s, l) => s + l.unit * l.qty, 0);

  let couponId: number | null = null, discount = 0;
  if (input.couponCode) {
    const c = (await q.query(`SELECT *, (expires_on IS NOT NULL AND expires_on < (now() AT TIME ZONE 'Asia/Kolkata')::date) AS expired
      FROM coupons WHERE code = $1 ${lock ? 'FOR UPDATE' : ''}`, [input.couponCode.toUpperCase()])).rows[0];
    if (!c || !c.active || c.expired) throw new HttpError(400, 'That code is not valid');
    if (c.usage_limit !== null && c.used_count >= c.usage_limit) throw new HttpError(400, 'That code has been fully redeemed');
    if (subtotal < c.min_subtotal) throw new HttpError(400, `Add ₹${Math.ceil((c.min_subtotal - subtotal) / 100)} more to use that code`);
    couponId = c.id;
    discount = couponDiscount({ kind: c.kind, value: c.value, minSubtotal: c.min_subtotal, maxDiscount: c.max_discount }, subtotal);
  }

  let points = 0;
  if (input.redeem) {
    if (!user) throw new HttpError(401, 'Sign in to use reward points');
    if (!settings.loyalty.enabled) throw new HttpError(400, 'Rewards are paused right now');
    if (lock) await q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.id]);
    points = settings.loyalty.redeemPoints;
    if ((await pointsBalance(user.id, q)) < points) throw new HttpError(400, 'Not enough points yet');
  }
  const sum = totals(subtotal, discount, points ? settings.loyalty.redeemValue : 0, settings.taxPercent);
  return { ...sum, lines, couponId, points, settings };
}

/** Gives back coupon use and reward points when an order is cancelled. */
async function release(tx: Queryable, order: any) {
  if (order.coupon_id) await tx.query('UPDATE coupons SET used_count = GREATEST(used_count - 1, 0) WHERE id = $1', [order.coupon_id]);
  if (order.points_redeemed && order.user_id) {
    await tx.query("INSERT INTO loyalty_transactions(user_id, order_id, kind, points) VALUES ($1,$2,'refund',$3) ON CONFLICT DO NOTHING",
      [order.user_id, order.id, order.points_redeemed]);
  }
}

export function announce(order: { number: string; status: string }, isNew = false) {
  publish('staff', { type: isNew ? 'order:new' : 'order:update', number: order.number, status: order.status });
  publish(`order:${order.number}`, { type: 'order:update', status: order.status });
}

export async function placeOrder(input: z.output<typeof orderSchema>, user: User | null) {
  if (!user) throw new HttpError(401, 'Please sign in to place an order.');
  const online = input.paymentMethod === 'razorpay';
  if (online && !razorpayEnabled()) throw new HttpError(400, 'Online payment is not set up. Choose pay at counter.');
  await expireUnpaid();

  const result = await db.transaction(async (tx) => {
    // Serialise retries of the same submission so a double click cannot create two orders.
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [input.requestKey]);
    const existing = (await tx.query('SELECT * FROM orders WHERE request_key = $1', [input.requestKey])).rows[0];
    if (existing) return { order: existing, fresh: false };

    const q = await quote(tx, input, user, true);
    if (q.settings.ordersPaused) throw new HttpError(409, 'Online ordering is paused. Please order at the counter.');
    if (q.total !== input.expectedTotal) throw new HttpError(409, 'Prices changed since you opened checkout. Please review the new total.');
    if (input.tableId && !(await tx.query('SELECT 1 FROM tables WHERE id = $1 AND active', [input.tableId])).rowCount) {
      throw new HttpError(400, 'That table is not available');
    }
    if (q.couponId) await tx.query('UPDATE coupons SET used_count = used_count + 1 WHERE id = $1', [q.couponId]);

    const status = online ? 'PENDING_PAYMENT' : 'NEW';
    const { id } = (await tx.query(`INSERT INTO orders(access_token, request_key, user_id, customer_name, phone, type, table_id, status,
        payment_method, coupon_id, points_redeemed, subtotal, discount, reward_discount, tax, total, notes, allergy_note)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
      [token(), input.requestKey, user?.id ?? null, input.name, input.phone, input.type, input.type === 'dine-in' ? input.tableId : null, status,
        input.paymentMethod, q.couponId, q.points, q.subtotal, q.discount, q.rewardDiscount, q.tax, q.total, input.notes, input.allergyNote])).rows[0];
    const order = (await tx.query("UPDATE orders SET number = 'BB-' || (1000 + id) WHERE id = $1 RETURNING *", [id])).rows[0];
    for (const l of q.lines) {
      await tx.query('INSERT INTO order_items(order_id, product_id, name, qty, unit_price, option_ids, options, allergens) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [id, l.product.id, l.product.name, l.qty, l.unit, l.optionIds, l.options, l.allergens]);
    }
    if (q.points) await tx.query("INSERT INTO loyalty_transactions(user_id, order_id, kind, points) VALUES ($1,$2,'redeem',$3)", [user!.id, id, -q.points]);
    await tx.query('INSERT INTO order_status_history(order_id, status, changed_by) VALUES ($1,$2,$3)', [id, status, user?.id ?? null]);
    return { order, fresh: true };
  });

  let { order } = result;
  // Also covers a retry after the gateway call failed to complete.
  if (order.status === 'PENDING_PAYMENT' && !order.gateway_order_id) {
    try {
      const gatewayId = await createGatewayOrder(order.total, order.number);
      order = (await db.query('UPDATE orders SET gateway_order_id = $1 WHERE id = $2 RETURNING *', [gatewayId, order.id])).rows[0];
    } catch (e) {
      await setStatus(order.number, 'CANCELLED', null);
      // Free the submission key so the customer can retry, for example by paying at the counter.
      await db.query("UPDATE orders SET request_key = request_key || ':failed:' || id WHERE id = $1", [order.id]);
      console.error('Razorpay order failed', e);
      throw new HttpError(502, 'The payment service is unavailable. Please try again or pay at the counter.');
    }
  } else if (result.fresh) announce(order, true);
  return order;
}

async function expireUnpaid() {
  const stale = await db.query("SELECT number FROM orders WHERE status = 'PENDING_PAYMENT' AND placed_at < now() - interval '30 minutes'");
  for (const o of stale.rows) await setStatus(o.number, 'CANCELLED', null).catch(() => {});
}

export async function markPaid(gatewayOrderId: string, paymentId: string, amount?: number) {
  const order = await db.transaction(async (tx) => {
    const o = (await tx.query('SELECT * FROM orders WHERE gateway_order_id = $1 FOR UPDATE', [gatewayOrderId])).rows[0];
    if (!o) throw new HttpError(404, 'Unknown payment order');
    if (amount !== undefined && amount !== o.total) throw new HttpError(400, 'Payment amount does not match the order');
    if (o.payment_status !== 'unpaid') return null; // already handled
    // Money arrived for an order we had cancelled: flag it for a refund rather than cooking it.
    const next = o.status === 'PENDING_PAYMENT' ? 'NEW' : o.status;
    const paid = o.status === 'CANCELLED' ? 'refund_due' : 'paid';
    const updated = (await tx.query('UPDATE orders SET status = $1, payment_status = $2, gateway_payment_id = $3, updated_at = now() WHERE id = $4 RETURNING *',
      [next, paid, paymentId, o.id])).rows[0];
    if (next !== o.status) await tx.query('INSERT INTO order_status_history(order_id, status) VALUES ($1,$2)', [o.id, next]);
    return updated;
  });
  if (order) announce(order, order.status === 'NEW');
}

export type Status = 'NEW' | 'ACCEPTED' | 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';
const before: Record<Exclude<Status, 'NEW'>, string[]> = {
  ACCEPTED: ['NEW'], PREPARING: ['ACCEPTED'], READY: ['PREPARING'], COMPLETED: ['READY'],
  CANCELLED: ['PENDING_PAYMENT', 'NEW', 'ACCEPTED', 'PREPARING', 'READY'],
};

export async function setStatus(number: string, status: Exclude<Status, 'NEW'>, actor: User | null) {
  const order = await db.transaction(async (tx) => {
    const o = (await tx.query('SELECT * FROM orders WHERE number = $1 FOR UPDATE', [number])).rows[0];
    if (!o) throw new HttpError(404, 'Order not found');
    if (!before[status].includes(o.status)) throw new HttpError(409, `This order is already ${o.status.toLowerCase().replace('_', ' ')}`);
    if (status === 'CANCELLED' && actor?.role === 'staff' && ['PREPARING', 'READY'].includes(o.status)) {
      throw new HttpError(403, 'Only the owner can cancel an order that is being made');
    }
    if (status === 'PREPARING' && !o.stock_deducted) await deductStock(tx, o.id);

    let paymentStatus = o.payment_status;
    if (status === 'CANCELLED') { await release(tx, o); if (paymentStatus === 'paid') paymentStatus = 'refund_due'; }
    if (status === 'COMPLETED') {
      paymentStatus = 'paid'; // cash / counter orders are collected at hand-over
      const { loyalty } = await getSettings(tx);
      const points = Math.floor((o.subtotal - o.discount - o.reward_discount) / 10000) * loyalty.pointsPer100;
      if (o.user_id && loyalty.enabled && points > 0) {
        await tx.query("INSERT INTO loyalty_transactions(user_id, order_id, kind, points) VALUES ($1,$2,'earn',$3) ON CONFLICT DO NOTHING", [o.user_id, o.id, points]);
      }
    }
    const updated = (await tx.query(`UPDATE orders SET status = $1, payment_status = $2, updated_at = now(),
        stock_deducted = stock_deducted OR $1 = 'PREPARING', completed_at = CASE WHEN $1 = 'COMPLETED' THEN now() ELSE completed_at END
      WHERE id = $3 RETURNING *`, [status, paymentStatus, o.id])).rows[0];
    await tx.query('INSERT INTO order_status_history(order_id, status, changed_by) VALUES ($1,$2,$3)', [o.id, status, actor?.id ?? null]);
    return updated;
  });
  announce(order);
  return order;
}

async function deductStock(tx: Queryable, orderId: number) {
  const used = await tx.query(`
    SELECT ingredient_id, SUM(amount) AS amount FROM (
      SELECT pi.ingredient_id, pi.qty * oi.qty AS amount FROM order_items oi
        JOIN product_ingredients pi ON pi.product_id = oi.product_id WHERE oi.order_id = $1
      UNION ALL
      SELECT po.ingredient_id, po.ingredient_qty * oi.qty FROM order_items oi
        CROSS JOIN LATERAL jsonb_array_elements_text(oi.option_ids) chosen
        JOIN product_options po ON po.id = chosen::int
        WHERE oi.order_id = $1 AND po.ingredient_id IS NOT NULL AND po.ingredient_qty > 0
    ) x GROUP BY ingredient_id ORDER BY ingredient_id`, [orderId]);
  for (const u of used.rows) {
    await tx.query('UPDATE ingredients SET stock = stock - $1, updated_at = now() WHERE id = $2', [u.amount, u.ingredient_id]);
    await tx.query("INSERT INTO inventory_transactions(ingredient_id, delta, reason, order_id) VALUES ($1,$2,'Used for order',$3)", [u.ingredient_id, -u.amount, orderId]);
  }
}

/** Orders with their items, in the shape the UIs use. `where` is a trusted SQL fragment. */
export async function loadOrders(where: string, params: unknown[] = [], order = 'o.placed_at DESC', limit = 100) {
  const { rows } = await db.query(`SELECT o.id, o.number, o.customer_name AS "name", o.phone, o.type, t.label AS "table", o.status,
      o.payment_method AS "paymentMethod", o.payment_status AS "paymentStatus", o.subtotal, o.discount, o.reward_discount AS "rewardDiscount",
      o.tax, o.total, o.notes, o.allergy_note AS "allergyNote", o.placed_at AS "placedAt", o.completed_at AS "completedAt",
      (SELECT COALESCE(json_agg(json_build_object('productId', i.product_id, 'name', i.name, 'qty', i.qty, 'unit', i.unit_price,
          'optionIds', i.option_ids, 'options', i.options, 'allergens', i.allergens) ORDER BY i.id), '[]') FROM order_items i WHERE i.order_id = o.id) AS items,
      (SELECT json_agg(json_build_object('status', h.status, 'at', h.created_at, 'by', u.name) ORDER BY h.id)
          FROM order_status_history h LEFT JOIN users u ON u.id = h.changed_by WHERE h.order_id = o.id) AS history
    FROM orders o LEFT JOIN tables t ON t.id = o.table_id WHERE ${where} ORDER BY ${order} LIMIT ${Math.trunc(limit)}`, params);
  return rows;
}
