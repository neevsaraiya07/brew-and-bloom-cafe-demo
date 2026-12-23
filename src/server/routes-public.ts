import { subscribe } from './events';
import { getProducts } from './catalog';
import { razorpayEnabled } from './config';
import { db, getSettings } from './db';
import { HttpError, num, route } from './http';

route('GET', '/api/catalog', async () => {
  const [settings, products, categories, reviews, tables] = [
    await getSettings(),
    await getProducts(),
    (await db.query('SELECT id, name FROM categories ORDER BY sort, id')).rows,
    (await db.query(`SELECT id, author, rating, comment, reply, created_at AS "createdAt"
      FROM reviews WHERE published ORDER BY created_at DESC LIMIT 6`)).rows,
    (await db.query('SELECT id, label, seats FROM tables WHERE active ORDER BY id')).rows,
  ];
  return { settings, products, categories, reviews, tables, onlinePayments: razorpayEnabled() };
});

route('GET', '/api/media/:id', async ({ res, params }) => {
  const row = (await db.query('SELECT mime, data FROM media WHERE id = $1', [num(params.id)])).rows[0];
  if (!row) throw new HttpError(404, 'Image not found');
  res.writeHead(200, { 'Content-Type': row.mime, 'Cache-Control': 'public, max-age=31536000, immutable' });
  res.end(Buffer.from(row.data.slice(2), 'hex'));
});
route('GET', '/api/events/menu', ({ res }) => subscribe('menu', res));
