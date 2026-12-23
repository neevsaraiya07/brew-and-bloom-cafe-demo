import { z } from 'zod';
import { hashPassword } from './auth';
import { getProducts } from './catalog';
import { db, getSettings, type Queryable, type Settings } from './db';
import { publish } from './events';
import { HttpError, num, parse, route, type Ctx } from './http';
import { loadOrders, phone } from './orders';

const owner = (method: string, path: string, handler: (ctx: Ctx) => unknown) => route(method, '/api/owner' + path, handler, ['owner']);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const id = z.number().int().positive();
const money = z.number().int().min(0).max(10_000_000);
const text = (max: number) => z.string().trim().max(max);
const menuChanged = () => { publish('menu', { type: 'menu' }); publish('staff', { type: 'menu' }); };
const found = (n: number) => { if (!n) throw new HttpError(404, 'Not found'); };

// ---------- reporting (always derived from stored orders, in café time) ----------
const IST = "AT TIME ZONE 'Asia/Kolkata'";
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const shift = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);

function range(ctx: Ctx) {
  const r = parse(z.object({ from: day.default(shift(today(), -29)), to: day.default(today()) }), Object.fromEntries(ctx.url.searchParams));
  const span = (Date.parse(r.to) - Date.parse(r.from)) / 86_400_000;
  if (!(span >= 0 && span <= 366)) throw new HttpError(400, 'Pick a date range of up to one year');
  return r;
}
const completedBetween = `status = 'COMPLETED' AND (completed_at ${IST})::date BETWEEN $1 AND $2`;
const sales = async (from: string, to: string) => (await db.query(
  `SELECT COUNT(*)::int AS orders, COALESCE(SUM(total),0)::bigint AS revenue, COALESCE(SUM(tax),0)::bigint AS tax,
     COALESCE(SUM(discount + reward_discount),0)::bigint AS discounts FROM orders WHERE ${completedBetween}`, [from, to])).rows[0];

const bestsellers = async (from: string, to: string, limit = 8) => (await db.query(
  `SELECT i.name, SUM(i.qty)::int AS qty, SUM(i.qty * i.unit_price)::bigint AS sales FROM order_items i JOIN orders o ON o.id = i.order_id
   WHERE o.${completedBetween.replace('completed_at', 'o.completed_at')} GROUP BY i.name ORDER BY qty DESC, sales DESC LIMIT $3`, [from, to, limit])).rows;

const daily = async (from: string, to: string) => (await db.query(
  `SELECT to_char(d, 'YYYY-MM-DD') AS day, COUNT(o.id)::int AS orders, COALESCE(SUM(o.total),0)::bigint AS revenue
   FROM generate_series($1::date, $2::date, interval '1 day') d
   LEFT JOIN orders o ON o.status = 'COMPLETED' AND (o.completed_at ${IST})::date = d::date GROUP BY d ORDER BY d`, [from, to])).rows;

owner('GET', '/overview', async (ctx) => {
  const { from, to } = range(ctx);
  const t = today();
  const monday = shift(t, -((new Date(t + 'T00:00:00Z').getUTCDay() + 6) % 7));
  const period = await sales(from, to);
  return {
    from, to,
    today: await sales(t, t), week: await sales(monday, t), month: await sales(t.slice(0, 8) + '01', t),
    period: { ...period, average: period.orders ? Math.round(period.revenue / period.orders) : 0 },
    daily: await daily(from, to),
    bestsellers: await bestsellers(from, to),
    lowStock: (await db.query('SELECT name, unit, stock, low_at AS "lowAt" FROM ingredients WHERE stock <= low_at ORDER BY name')).rows,
    open: (await db.query("SELECT COUNT(*)::int AS n FROM orders WHERE status IN ('NEW','ACCEPTED','PREPARING','READY')")).rows[0].n,
    pendingPayments: (await db.query("SELECT COUNT(*)::int AS n FROM orders WHERE status = 'PENDING_PAYMENT'")).rows[0].n,
  };
});

/** Quotes a CSV cell and defuses spreadsheet formula injection. */
export const csvCell = (v: unknown) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};

owner('GET', '/export.csv', async (ctx) => {
  const { from, to } = range(ctx);
  const rows = await loadOrders(`(o.placed_at ${IST})::date BETWEEN $1 AND $2`, [from, to], 'o.placed_at', 100_000);
  const rs = (p: number) => (p / 100).toFixed(2);
  const head = ['Order', 'Placed (IST)', 'Status', 'Type', 'Customer', 'Payment method', 'Payment status', 'Items', 'Subtotal', 'Discounts', 'GST', 'Total'];
  const lines = rows.map((o) => [o.number, new Date(o.placedAt).toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' }), o.status, o.type, o.name,
    o.paymentMethod, o.paymentStatus, o.items.map((i: any) => `${i.qty}x ${i.name}`).join('; '),
    rs(o.subtotal), rs(o.discount + o.rewardDiscount), rs(o.tax), rs(o.total)]);
  ctx.res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="sales-${from}-to-${to}.csv"`, 'Cache-Control': 'no-store' });
  ctx.res.end('\ufeff' + [head, ...lines].map((l) => l.map(csvCell).join(',')).join('\r\n'));
});

owner('GET', '/orders', async (ctx) => {
  const { from, to } = range(ctx);
  const q = parse(z.object({ status: z.enum(['', 'PENDING_PAYMENT', 'NEW', 'ACCEPTED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED']).default(''), q: text(50).default('') }),
    Object.fromEntries(ctx.url.searchParams));
  return { orders: await loadOrders(`(o.placed_at ${IST})::date BETWEEN $1 AND $2 AND ($3 = '' OR o.status = $3)
    AND ($4 = '' OR o.number ILIKE '%' || $4 || '%' OR o.customer_name ILIKE '%' || $4 || '%')`, [from, to, q.status, q.q], 'o.placed_at DESC', 200) };
});
owner('POST', '/orders/:number/refunded', async (ctx) => {
  found((await db.query("UPDATE orders SET payment_status = 'refunded', updated_at = now() WHERE number = $1 AND payment_status = 'refund_due'", [ctx.params.number])).rowCount);
});

// ---------- menu ----------
const imageUrl = z.string().regex(/^\/api\/media\/\d+$/).nullable();
const productSchema = z.object({
  categoryId: id, name: text(80).min(2), description: text(300), price: money, imageUrl,
  art: text(20), diet: z.enum(['vegan', 'vegetarian', 'non-veg']), veganOption: z.boolean(), allergens: z.array(text(30).min(1)).max(12),
  available: z.boolean(), special: z.boolean(), bestseller: z.boolean(), collection: text(40),
  options: z.array(z.object({
    id: id.nullable(), group: text(30).min(1), name: text(40).min(1), price: money, multi: z.boolean(), isDefault: z.boolean(),
    allergen: text(30), ingredientId: id.nullable(), ingredientQty: z.number().min(0).max(100000),
  })).max(60),
  recipe: z.array(z.object({ ingredientId: id, qty: z.number().positive().max(100000) })).max(30),
});

owner('GET', '/menu', async () => {
  const recipes = (await db.query('SELECT product_id AS "productId", ingredient_id AS "ingredientId", qty FROM product_ingredients')).rows;
  return {
    products: (await getProducts(db, true)).map((p) => ({ ...p, recipe: recipes.filter((r) => r.productId === p.id) })),
    categories: (await db.query('SELECT id, name, sort, (SELECT COUNT(*)::int FROM products p WHERE p.category_id = c.id) AS products FROM categories c ORDER BY sort, id')).rows,
    ingredients: (await db.query('SELECT id, name, unit FROM ingredients ORDER BY name')).rows,
  };
});

async function saveProduct(tx: Queryable, productId: number | null, b: z.output<typeof productSchema>) {
  if (!(await tx.query('SELECT 1 FROM categories WHERE id = $1', [b.categoryId])).rowCount) throw new HttpError(400, 'Unknown category');
  const groups = new Map<string, boolean>();
  for (const o of b.options) {
    if (groups.has(o.group) && groups.get(o.group) !== o.multi) throw new HttpError(400, `${o.group}: every choice must be single-select or every choice multi-select`);
    groups.set(o.group, o.multi);
  }
  const values = [b.categoryId, b.name, b.description, b.price, b.imageUrl, b.art, b.diet, b.veganOption, b.allergens, b.available, b.special, b.bestseller, b.collection];
  if (productId) {
    found((await tx.query(`UPDATE products SET category_id=$1, name=$2, description=$3, price=$4, image_url=$5, art=$6, diet=$7, vegan_option=$8,
      allergens=$9, available=$10, special=$11, bestseller=$12, collection=$13, updated_at=now() WHERE id=$14 AND NOT archived`, [...values, productId])).rowCount);
  } else {
    productId = (await tx.query(`INSERT INTO products(category_id, name, description, price, image_url, art, diet, vegan_option, allergens, available, special, bestseller, collection)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`, values)).rows[0].id as number;
  }
  // Keep option ids stable so carts and past orders still match.
  const keep = b.options.map((o) => o.id).filter(Boolean);
  await tx.query('DELETE FROM product_options WHERE product_id = $1 AND NOT ($2::jsonb @> to_jsonb(id))', [productId, keep]);
  for (const [sort, o] of b.options.entries()) {
    const v = [productId, o.group, o.name, o.price, o.multi, o.isDefault, o.allergen, o.ingredientId, o.ingredientId ? o.ingredientQty : 0, sort];
    if (o.id) found((await tx.query(`UPDATE product_options SET group_name=$2, name=$3, price_delta=$4, multi=$5, is_default=$6, allergen=$7,
      ingredient_id=$8, ingredient_qty=$9, sort=$10 WHERE id=$11 AND product_id=$1`, [...v, o.id])).rowCount);
    else await tx.query(`INSERT INTO product_options(product_id, group_name, name, price_delta, multi, is_default, allergen, ingredient_id, ingredient_qty, sort)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, v);
  }
  await tx.query('DELETE FROM product_ingredients WHERE product_id = $1', [productId]);
  for (const r of b.recipe) await tx.query('INSERT INTO product_ingredients VALUES ($1,$2,$3) ON CONFLICT (product_id, ingredient_id) DO UPDATE SET qty = EXCLUDED.qty', [productId, r.ingredientId, r.qty]);
  return productId;
}
owner('POST', '/products', async (ctx) => {
  const b = ctx.body(productSchema);
  const productId = await db.transaction((tx) => saveProduct(tx, null, b));
  menuChanged();
  return { id: productId };
});
owner('POST', '/products/:id', async (ctx) => {
  const b = ctx.body(productSchema);
  await db.transaction((tx) => saveProduct(tx, num(ctx.params.id), b));
  menuChanged();
});
// Products are archived, not deleted, so order history and reports stay intact.
owner('POST', '/products/:id/delete', async (ctx) => {
  found((await db.query('UPDATE products SET archived = true, available = false, updated_at = now() WHERE id = $1', [num(ctx.params.id)])).rowCount);
  menuChanged();
});
owner('POST', '/categories', async (ctx) => {
  const b = ctx.body(z.object({ id: id.nullable(), name: text(30).min(2), sort: z.number().int().min(0).max(1000) }));
  if (b.id) found((await db.query('UPDATE categories SET name = $1, sort = $2 WHERE id = $3', [b.name, b.sort, b.id])).rowCount);
  else await db.query('INSERT INTO categories(name, sort) VALUES ($1,$2)', [b.name, b.sort]);
  menuChanged();
});
owner('POST', '/categories/:id/delete', async (ctx) => {
  const cid = num(ctx.params.id);
  if ((await db.query('SELECT 1 FROM products WHERE category_id = $1 LIMIT 1', [cid])).rowCount) throw new HttpError(409, 'Move or keep its items first. This category still has products (including archived ones).');
  found((await db.query('DELETE FROM categories WHERE id = $1', [cid])).rowCount);
  menuChanged();
});

owner('POST', '/media', async (ctx) => {
  const { data } = ctx.body(z.object({ data: z.string().max(2_800_000, 'Images must be under 2 MB') }));
  const m = data.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new HttpError(400, 'Upload a PNG, JPEG or WebP image');
  const bytes = Buffer.from(m[2]!, 'base64');
  const real = bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? 'image/png'
    : bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg'
    : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp' : null;
  if (real !== m[1]) throw new HttpError(400, 'That file is not a valid image');
  if (bytes.length > 2_000_000) throw new HttpError(413, 'Images must be under 2 MB');
  const row = (await db.query('INSERT INTO media(mime, data) VALUES ($1,$2) RETURNING id', [real, bytes])).rows[0];
  return { url: `/api/media/${row.id}` };
});

// ---------- inventory ----------
owner('GET', '/inventory', async () => ({
  ingredients: (await db.query('SELECT id, name, unit, stock, low_at AS "lowAt" FROM ingredients ORDER BY (stock <= low_at) DESC, name')).rows,
  transactions: (await db.query(`SELECT t.id, i.name, i.unit, t.delta, t.reason, t.created_at AS "at", o.number, u.name AS "by" FROM inventory_transactions t
    JOIN ingredients i ON i.id = t.ingredient_id LEFT JOIN orders o ON o.id = t.order_id LEFT JOIN users u ON u.id = t.user_id ORDER BY t.id DESC LIMIT 60`)).rows,
}));
owner('POST', '/ingredients', async (ctx) => {
  const b = ctx.body(z.object({ id: id.nullable(), name: text(50).min(2), unit: text(12).min(1), lowAt: z.number().min(0).max(1e8) }));
  if (b.id) found((await db.query('UPDATE ingredients SET name=$1, unit=$2, low_at=$3, updated_at=now() WHERE id=$4', [b.name, b.unit, b.lowAt, b.id])).rowCount);
  else await db.query('INSERT INTO ingredients(name, unit, low_at) VALUES ($1,$2,$3)', [b.name, b.unit, b.lowAt]);
});
owner('POST', '/ingredients/:id/adjust', async (ctx) => {
  const b = ctx.body(z.object({ delta: z.number().min(-1e7).max(1e7).refine((n) => n !== 0, 'Enter a quantity'), reason: text(100).min(3, 'Say why') }));
  const iid = num(ctx.params.id);
  await db.transaction(async (tx) => {
    const done = await tx.query('UPDATE ingredients SET stock = stock + $1, updated_at = now() WHERE id = $2 AND stock + $1 >= 0', [b.delta, iid]);
    if (!done.rowCount) throw new HttpError(409, 'That would take stock below zero');
    await tx.query('INSERT INTO inventory_transactions(ingredient_id, delta, reason, user_id) VALUES ($1,$2,$3,$4)', [iid, b.delta, b.reason, ctx.user!.id]);
  });
});

// ---------- people ----------
const role = z.enum(['customer', 'staff', 'owner']);
owner('GET', '/staff', async () => ({
  staff: (await db.query(`SELECT u.id, u.name, u.email, u.phone, u.active, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id
    WHERE r.name <> 'customer' ORDER BY r.name, u.name`)).rows,
}));
owner('POST', '/staff', async (ctx) => {
  const b = ctx.body(z.object({ name: text(60).min(2), email: z.string().trim().toLowerCase().email(), phone, password: z.string().min(10, 'Use at least 10 characters').max(100), role: z.enum(['staff', 'owner']) }));
  if ((await db.query('SELECT 1 FROM users WHERE email = $1', [b.email])).rowCount) throw new HttpError(409, 'That email already has an account');
  await db.query('INSERT INTO users(role_id, name, email, phone, password_hash) VALUES ((SELECT id FROM roles WHERE name=$1),$2,$3,$4,$5)',
    [b.role, b.name, b.email, b.phone, await hashPassword(b.password)]);
});
owner('POST', '/staff/:id', async (ctx) => {
  const b = ctx.body(z.object({ role, active: z.boolean() }));
  const uid = num(ctx.params.id);
  if (uid === ctx.user!.id) throw new HttpError(409, 'You cannot change your own access');
  found((await db.query('UPDATE users SET role_id = (SELECT id FROM roles WHERE name=$1), active = $2, updated_at = now() WHERE id = $3', [b.role, b.active, uid])).rowCount);
  await db.query('DELETE FROM sessions WHERE user_id = $1', [uid]); // takes effect immediately
});

// ---------- tables & reservations ----------
owner('GET', '/tables', async (ctx) => {
  const { from, to } = range(ctx);
  return {
    tables: (await db.query('SELECT id, label, seats, active FROM tables ORDER BY id')).rows,
    reservations: (await db.query(`SELECT r.id, r.name, r.phone, r.guests, r.notes, r.status, r.starts_at AS "startsAt", t.label AS "table"
      FROM reservations r JOIN tables t ON t.id = r.table_id WHERE (r.starts_at ${IST})::date BETWEEN $1 AND $2 ORDER BY r.starts_at`, [from, to])).rows,
  };
});
owner('POST', '/tables', async (ctx) => {
  const b = ctx.body(z.object({ id: id.nullable(), label: text(10).min(1), seats: z.number().int().min(1).max(30), active: z.boolean() }));
  if (b.id) found((await db.query('UPDATE tables SET label=$1, seats=$2, active=$3 WHERE id=$4', [b.label, b.seats, b.active, b.id])).rowCount);
  else await db.query('INSERT INTO tables(label, seats, active) VALUES ($1,$2,$3)', [b.label, b.seats, b.active]);
  publish('menu', { type: 'menu' });
});
owner('POST', '/reservations/:id', async (ctx) => {
  const { status } = ctx.body(z.object({ status: z.enum(['seated', 'completed', 'cancelled', 'no-show']) }));
  const from = { seated: ['booked'], completed: ['seated'], cancelled: ['booked'], 'no-show': ['booked'] }[status];
  const done = await db.query('UPDATE reservations SET status=$1, updated_at=now() WHERE id=$2 AND $3::jsonb ? status', [status, num(ctx.params.id), from]);
  if (!done.rowCount) throw new HttpError(409, 'That booking has already moved on');
});

// ---------- feedback, coupons, settings ----------
owner('GET', '/reviews', async () => ({
  reviews: (await db.query(`SELECT r.id, r.author, r.rating, r.comment, r.reply, r.published, r.created_at AS "at", o.number
    FROM reviews r LEFT JOIN orders o ON o.id = r.order_id ORDER BY r.id DESC LIMIT 200`)).rows,
}));
owner('POST', '/reviews/:id', async (ctx) => {
  const b = ctx.body(z.object({ published: z.boolean(), reply: text(400) }));
  found((await db.query('UPDATE reviews SET published=$1, reply=$2 WHERE id=$3', [b.published, b.reply, num(ctx.params.id)])).rowCount);
  publish('menu', { type: 'menu' });
});

owner('GET', '/coupons', async () => ({
  coupons: (await db.query(`SELECT id, code, kind, value, min_subtotal AS "minSubtotal", max_discount AS "maxDiscount", usage_limit AS "usageLimit",
    used_count AS "used", to_char(expires_on, 'YYYY-MM-DD') AS "expiresOn", active FROM coupons ORDER BY id DESC`)).rows,
}));
owner('POST', '/coupons', async (ctx) => {
  const b = ctx.body(z.object({
    id: id.nullable(), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Use 3 to 20 letters or numbers'),
    kind: z.enum(['percent', 'flat']), value: money.positive(), minSubtotal: money, maxDiscount: money.positive().nullable(),
    usageLimit: z.number().int().positive().nullable(), expiresOn: day.nullable(), active: z.boolean(),
  }));
  if (b.kind === 'percent' && b.value > 90) throw new HttpError(400, 'Percentage discounts are capped at 90');
  const v = [b.code, b.kind, b.value, b.minSubtotal, b.maxDiscount, b.usageLimit, b.expiresOn, b.active];
  if (b.id) found((await db.query('UPDATE coupons SET code=$1, kind=$2, value=$3, min_subtotal=$4, max_discount=$5, usage_limit=$6, expires_on=$7, active=$8 WHERE id=$9', [...v, b.id])).rowCount);
  else await db.query('INSERT INTO coupons(code, kind, value, min_subtotal, max_discount, usage_limit, expires_on, active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', v);
});

/** WCAG contrast against white, since accent colours carry white button text. */
export function contrastOnWhite(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 1.05 / (0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05);
}
const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/).refine((c) => contrastOnWhite(c) >= 4.5, 'Too light to read white text on. Pick a darker shade.');
const link = z.union([z.literal(''), z.string().url().startsWith('https://', 'Use a full https:// link').max(200)]);
const mediaOr = z.union([z.literal(''), z.string().regex(/^\/api\/media\/\d+$/)]);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const settingsSchema = z.object({
  name: text(60).min(2), tagline: text(100), heroTitle: text(100).min(3), heroText: text(300),
  address: text(200), phone, email: z.string().email(), logoUrl: mediaOr, heroImage: mediaOr,
  instagram: link, facebook: link, x: link, accent: colour, highlight: colour, defaultTheme: z.enum(['light', 'dark']),
  taxPercent: z.number().min(0).max(28), ordersPaused: z.boolean(), prepMinutes: z.number().int().min(1).max(120),
  hours: z.array(z.object({ open: clock, close: clock, closed: z.boolean() }).refine((h) => h.closed || h.open < h.close, 'Closing time must be after opening')).length(7),
  loyalty: z.object({ enabled: z.boolean(), pointsPer100: z.number().int().min(0).max(1000), redeemPoints: z.number().int().min(1).max(100000), redeemValue: money.positive() }),
  gallery: z.array(z.string().regex(/^(scene:(window|counter|table|shelf)|\/api\/media\/\d+)$/)).max(12),
}) satisfies z.ZodType<Settings>;

owner('GET', '/settings', async () => ({ settings: await getSettings() }));
owner('POST', '/settings', async (ctx) => {
  const b = ctx.body(settingsSchema);
  await db.query('INSERT INTO cafe_settings(id, data) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET data = $1, updated_at = now()', [b]);
  menuChanged();
});
