import { config } from './config';
import { db, defaultSettings, migrate, type Queryable } from './db';
import { hashPassword, token } from './auth';
import { totals, unitPrice } from '../shared/pricing';

const R = (rupees: number) => rupees * 100;
type Opt = [group: string, name: string, price: number, flags?: { def?: boolean; multi?: boolean; allergen?: string; use?: [string, number] }];

const size: Opt[] = [['Size', 'Regular', 0, { def: true }], ['Size', 'Large', R(50)]];
const temp = (def: 'Hot' | 'Iced'): Opt[] => [['Temperature', 'Hot', 0, { def: def === 'Hot' }], ['Temperature', 'Iced', 0, { def: def === 'Iced' }]];
const milk: Opt[] = [
  ['Milk', 'Whole milk', 0, { def: true, allergen: 'dairy', use: ['Whole milk', 200] }],
  ['Milk', 'Oat milk', R(60), { allergen: 'gluten', use: ['Oat milk', 200] }],
  ['Milk', 'Almond milk', R(60), { allergen: 'tree nuts', use: ['Almond milk', 200] }],
  ['Milk', 'Soy milk', R(50), { allergen: 'soy', use: ['Soy milk', 200] }],
];
const sweet: Opt[] = [['Sweetness', 'No sugar', 0], ['Sweetness', '25%', 0], ['Sweetness', '50%', 0, { def: true }], ['Sweetness', '100%', 0]];
const shots: Opt[] = [['Extra espresso', 'None', 0, { def: true }], ['Extra espresso', '+1 shot', R(60), { use: ['Coffee beans', 9] }], ['Extra espresso', '+2 shots', R(110), { use: ['Coffee beans', 18] }]];
const extras: Opt[] = [['Add-ons', 'Vanilla syrup', R(40), { multi: true }], ['Add-ons', 'Caramel drizzle', R(40), { multi: true, allergen: 'dairy' }], ['Add-ons', 'Whipped cream', R(50), { multi: true, allergen: 'dairy' }]];
const coffee = (def: 'Hot' | 'Iced') => [...size, ...temp(def), ...milk, ...sweet, ...shots, ...extras];
const black = [...size, ...temp('Hot'), ...shots];
const matcha = [...size, ...temp('Iced'), ...milk, ...sweet];
const cold = [...size, ...sweet];
const warm: Opt[] = [['Add-ons', 'Warm it up', 0, { multi: true }]];

const ingredients: [name: string, unit: string, stock: number, low: number][] = [
  ['Coffee beans', 'g', 6000, 1500], ['Whole milk', 'ml', 30000, 8000], ['Oat milk', 'ml', 9000, 3000],
  ['Almond milk', 'ml', 2400, 3000], ['Soy milk', 'ml', 5000, 2000], ['Matcha powder', 'g', 600, 150],
  ['Croissant dough', 'pcs', 60, 15], ['Cheesecake slices', 'pcs', 9, 10], ['Sourdough', 'slices', 80, 20],
];

type P = { cat: string; name: string; desc: string; price: number; art: string; opts?: Opt[]; diet?: 'vegan' | 'vegetarian' | 'non-veg';
  veganOption?: boolean; allergens?: string[]; special?: boolean; best?: boolean; collection?: string; recipe?: [string, number][] };

const menu: P[] = [
  { cat: 'Espresso', name: 'Signature Espresso', desc: 'A syrupy double shot with notes of cocoa, orange peel and jaggery.', price: 140, art: 'espresso', opts: [...shots, ...sweet], diet: 'vegan', recipe: [['Coffee beans', 18]] },
  { cat: 'Espresso', name: 'Cortado', desc: 'Equal parts espresso and silky steamed milk in a small glass.', price: 180, art: 'cortado', opts: [...milk, ...shots], veganOption: true, recipe: [['Coffee beans', 18]] },
  { cat: 'Espresso', name: 'Long Black', desc: 'Espresso poured over hot water for a clean, full-bodied cup.', price: 170, art: 'black', opts: black, diet: 'vegan', recipe: [['Coffee beans', 18]] },
  { cat: 'Coffee', name: 'Bloom Latte', desc: 'Our house latte with rose-cardamom syrup and a soft microfoam finish.', price: 260, art: 'latte', opts: coffee('Hot'), veganOption: true, special: true, best: true, recipe: [['Coffee beans', 18]] },
  { cat: 'Coffee', name: 'Flat White', desc: 'Velvety, strong and balanced. Two ristretto shots under thin foam.', price: 240, art: 'flatwhite', opts: coffee('Hot'), veganOption: true, best: true, recipe: [['Coffee beans', 18]] },
  { cat: 'Coffee', name: 'Sea Salt Caramel Cold Brew', desc: 'Eighteen-hour cold brew under a cloud of salted caramel cream.', price: 290, art: 'coldbrew', opts: [...size, ...sweet, ...shots], allergens: ['dairy'], best: true, recipe: [['Coffee beans', 22]] },
  { cat: 'Coffee', name: 'Jaggery Cinnamon Cappuccino', desc: 'A winter cappuccino sweetened with date-palm jaggery and cinnamon.', price: 250, art: 'cappuccino', opts: coffee('Hot'), veganOption: true, collection: 'Winter Hearth', recipe: [['Coffee beans', 18]] },
  { cat: 'Matcha', name: 'Ceremonial Matcha Latte', desc: 'Stone-ground Uji matcha whisked to order, mellow and grassy-sweet.', price: 320, art: 'matcha', opts: matcha, veganOption: true, best: true, recipe: [['Matcha powder', 3]] },
  { cat: 'Matcha', name: 'Strawberry Cloud Matcha', desc: 'Real strawberry compote, cold milk and a matcha crown.', price: 360, art: 'strawmatcha', opts: matcha, veganOption: true, special: true, collection: 'Winter Hearth', recipe: [['Matcha powder', 3]] },
  { cat: 'Refreshers', name: 'Hibiscus Citrus Cooler', desc: 'Cold-steeped hibiscus, orange and a little sparkle.', price: 220, art: 'hibiscus', opts: cold, diet: 'vegan' },
  { cat: 'Refreshers', name: 'Yuzu Mint Tonic', desc: 'Bright yuzu, garden mint and tonic over clear ice.', price: 240, art: 'yuzu', opts: cold, diet: 'vegan' },
  { cat: 'Desserts', name: 'Basque Burnt Cheesecake', desc: 'Caramelised top, molten centre. Baked in-house every morning.', price: 340, art: 'cheesecake', allergens: ['dairy', 'egg', 'gluten'], diet: 'non-veg', best: true, recipe: [['Cheesecake slices', 1]] },
  { cat: 'Desserts', name: 'Tiramisu Jar', desc: 'Espresso-soaked sponge and whipped mascarpone. Eggless.', price: 310, art: 'tiramisu', allergens: ['dairy', 'gluten'], special: true, collection: 'Winter Hearth' },
  { cat: 'Bakery', name: 'Butter Croissant', desc: 'Twenty-seven flaky layers of cultured butter.', price: 190, art: 'croissant', opts: warm, allergens: ['dairy', 'gluten'], best: true, recipe: [['Croissant dough', 1]] },
  { cat: 'Bakery', name: 'Cardamom Knot', desc: 'Soft brioche twisted with cardamom sugar and pearl salt.', price: 210, art: 'bun', opts: warm, allergens: ['dairy', 'gluten'], collection: 'Winter Hearth' },
  { cat: 'Bakery', name: 'Dark Chocolate Sea Salt Cookie', desc: 'Crisp edge, gooey middle. Completely plant-based.', price: 160, art: 'cookie', opts: warm, diet: 'vegan', allergens: ['gluten', 'soy'] },
  { cat: 'Food', name: 'Avocado Sourdough', desc: 'Smashed avocado, chilli crunch, lime and toasted seeds.', price: 390, art: 'avotoast', diet: 'vegan', allergens: ['gluten', 'sesame'], best: true, recipe: [['Sourdough', 2]] },
  { cat: 'Food', name: 'Pesto Paneer Melt', desc: 'Basil pesto, charred paneer and mozzarella on grilled sourdough.', price: 420, art: 'sandwich', allergens: ['dairy', 'gluten', 'tree nuts'], recipe: [['Sourdough', 2]] },
  { cat: 'Food', name: 'Berry Granola Bowl', desc: 'Coconut yoghurt, seasonal fruit and house honey-free granola.', price: 330, art: 'bowl', diet: 'vegan', allergens: ['tree nuts', 'gluten'] },
];

export async function seed({ demo = !config.production && process.env.SEED_DEMO === 'true' } = {}) {
  await migrate();
  await db.transaction(async (tx) => {
    await tx.query('INSERT INTO cafe_settings(id, data) VALUES (1, $1) ON CONFLICT DO NOTHING', [defaultSettings]);
    if ((await tx.query('SELECT 1 FROM products LIMIT 1')).rowCount === 0) await seedMenu(tx);
    if (process.env.OWNER_EMAIL && process.env.OWNER_PASSWORD) {
      await addUser(tx, 'owner', 'Owner', process.env.OWNER_EMAIL.toLowerCase(), process.env.OWNER_PASSWORD);
    }
    if (demo) await seedDemo(tx);
  });
}

async function seedMenu(tx: Queryable) {
  const ing = new Map<string, number>();
  for (const [name, unit, stock, low] of ingredients) {
    const id = (await tx.query('INSERT INTO ingredients(name, unit, stock, low_at) VALUES ($1,$2,$3,$4) RETURNING id', [name, unit, stock, low])).rows[0].id;
    ing.set(name, id);
    await tx.query("INSERT INTO inventory_transactions(ingredient_id, delta, reason) VALUES ($1,$2,'Opening stock')", [id, stock]);
  }
  const cats = new Map<string, number>();
  for (const [i, name] of ['Espresso', 'Coffee', 'Matcha', 'Refreshers', 'Desserts', 'Bakery', 'Food'].entries()) {
    cats.set(name, (await tx.query('INSERT INTO categories(name, sort) VALUES ($1,$2) RETURNING id', [name, i])).rows[0].id);
  }
  for (const p of menu) {
    const { id } = (await tx.query(`INSERT INTO products(category_id, name, description, price, art, diet, vegan_option, allergens, special, bestseller, collection)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [cats.get(p.cat), p.name, p.desc, R(p.price), p.art, p.diet ?? 'vegetarian', p.veganOption ?? false, p.allergens ?? [], p.special ?? false, p.best ?? false, p.collection ?? ''])).rows[0];
    for (const [i, [group, name, price, f]] of (p.opts ?? []).entries()) {
      await tx.query(`INSERT INTO product_options(product_id, group_name, name, price_delta, multi, is_default, allergen, ingredient_id, ingredient_qty, sort)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [id, group, name, price, f?.multi ?? false, f?.def ?? false, f?.allergen ?? '', f?.use ? ing.get(f.use[0]) : null, f?.use?.[1] ?? 0, i]);
    }
    for (const [name, qty] of p.recipe ?? []) await tx.query('INSERT INTO product_ingredients VALUES ($1,$2,$3)', [id, ing.get(name), qty]);
  }
  for (const [i, seats] of [2, 2, 2, 4, 4, 4, 6, 8].entries()) await tx.query('INSERT INTO tables(label, seats) VALUES ($1,$2)', [`T${i + 1}`, seats]);
}

async function addUser(tx: Queryable, role: string, name: string, email: string, password: string) {
  await tx.query(`INSERT INTO users(role_id, name, email, phone, password_hash)
    VALUES ((SELECT id FROM roles WHERE name = $1), $2, $3, '9876543210', $4) ON CONFLICT (email) DO NOTHING`,
    [role, name, email, await hashPassword(password)]);
}

/** Development-only demo accounts and 45 days of sample history. */
async function seedDemo(tx: Queryable) {
  await addUser(tx, 'owner', 'Meera Shah', 'owner@demo.test', 'Owner@12345');
  await addUser(tx, 'staff', 'Arjun Patel', 'chef@demo.test', 'Chef@12345');
  await addUser(tx, 'customer', 'Riya Desai', 'riya@demo.test', 'Riya@12345');
  if ((await tx.query('SELECT 1 FROM orders LIMIT 1')).rowCount) return;

  await tx.query(`INSERT INTO coupons(code, kind, value, min_subtotal, max_discount) VALUES
    ('BLOOM10','percent',10,30000,10000), ('WINTER75','flat',7500,50000,NULL)`);
  const riya = (await tx.query("SELECT id FROM users WHERE email = 'riya@demo.test'")).rows[0].id;
  const products = (await tx.query('SELECT id, name, price, allergens FROM products ORDER BY id')).rows;
  const names = ['Aanya', 'Kabir', 'Ishaan', 'Zara', 'Vivaan', 'Diya', 'Neel', 'Tara'];
  let s = 7;
  const rand = (n: number) => (s = (s * 48271) % 2147483647) % n;
  let serial = 0;
  for (let day = 45; day >= 0; day--) {
    const count = day === 0 ? 4 : 5 + rand(6);
    for (let i = 0; i < count; i++) {
      const lines = Array.from({ length: 1 + rand(3) }, () => {
        const p = products[rand(3) ? [3, 4, 5, 7, 11, 13, 16][rand(7)]! : rand(products.length)]!;
        return { p, qty: 1 + (rand(5) === 0 ? 1 : 0) };
      });
      const sum = totals(lines.reduce((a, l) => a + unitPrice(l.p.price, []) * l.qty, 0), 0, 0, 5);
      const at = day === 0
        ? new Date(Date.now() - (i + 1) * 17 * 60_000)
        : new Date(Date.now() - day * 86_400_000 - rand(9) * 3_600_000 - rand(60) * 60_000);
      const mine = serial % 29 === 3;
      const id = (await tx.query(`INSERT INTO orders(access_token, request_key, user_id, customer_name, phone, type, status, payment_method, payment_status,
          subtotal, tax, total, stock_deducted, placed_at, completed_at, updated_at)
        VALUES ($1,$2,$3,$4,'9000000000',$5,'COMPLETED','counter','paid',$6,$7,$8,true,$9,$10,$10) RETURNING id`,
        [token(), `seed-${serial++}`, mine ? riya : null, mine ? 'Riya Desai' : names[rand(names.length)], rand(3) ? 'dine-in' : 'takeaway',
          sum.subtotal, sum.tax, sum.total, at, new Date(at.getTime() + (6 + rand(12)) * 60_000)])).rows[0].id;
      await tx.query("UPDATE orders SET number = 'BB-' || (1000 + id) WHERE id = $1", [id]);
      for (const l of lines) await tx.query('INSERT INTO order_items(order_id, product_id, name, qty, unit_price, allergens) VALUES ($1,$2,$3,$4,$5,$6)', [id, l.p.id, l.p.name, l.qty, l.p.price, l.p.allergens]);
      await tx.query("INSERT INTO order_status_history(order_id, status, created_at) VALUES ($1,'NEW',$2), ($1,'COMPLETED',$2)", [id, at]);
      if (mine) await tx.query("INSERT INTO loyalty_transactions(user_id, order_id, kind, points) VALUES ($1,$2,'earn',$3)", [riya, id, Math.floor(sum.subtotal / 10000) * 10]);
    }
  }
  for (const [author, rating, comment, reply] of [
    ['Aanya M.', 5, 'The Bloom Latte is my whole personality now. Calm corner seats too.', 'So happy to hear it. See you soon!'],
    ['Kabir S.', 5, 'Best croissant I have had in the city, and ordering ahead actually works.', ''],
    ['Zara K.', 4, 'Strawberry matcha was lovely. Gets busy on weekends, so reserve a table.', ''],
  ] as const) {
    await tx.query('INSERT INTO reviews(author, rating, comment, reply, published) VALUES ($1,$2,$3,$4,true)', [author, rating, comment, reply]);
  }
}

if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  await seed();
  console.log('Database ready.');
  db.end();
}
