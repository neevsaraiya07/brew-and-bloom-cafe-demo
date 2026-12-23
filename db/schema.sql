-- Money is stored as integer paise. All statements are idempotent.
CREATE TABLE IF NOT EXISTS roles (
  id serial PRIMARY KEY,
  name text UNIQUE NOT NULL CHECK (name IN ('customer','staff','owner'))
);
INSERT INTO roles(name) VALUES ('customer'),('staff'),('owner') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  role_id int NOT NULL REFERENCES roles(id),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  phone text NOT NULL DEFAULT '',
  password_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS categories (
  id serial PRIMARY KEY,
  name text NOT NULL UNIQUE,
  sort int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS media (
  id serial PRIMARY KEY,
  mime text NOT NULL,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS products (
  id serial PRIMARY KEY,
  category_id int NOT NULL REFERENCES categories(id),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price int NOT NULL CHECK (price >= 0),
  image_url text,
  art text NOT NULL DEFAULT 'latte',
  diet text NOT NULL DEFAULT 'vegetarian' CHECK (diet IN ('vegan','vegetarian','non-veg')),
  vegan_option boolean NOT NULL DEFAULT false,
  allergens jsonb NOT NULL DEFAULT '[]',
  available boolean NOT NULL DEFAULT true,
  archived boolean NOT NULL DEFAULT false,
  special boolean NOT NULL DEFAULT false,
  bestseller boolean NOT NULL DEFAULT false,
  collection text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_category_idx ON products(category_id);

CREATE TABLE IF NOT EXISTS ingredients (
  id serial PRIMARY KEY,
  name text NOT NULL UNIQUE,
  unit text NOT NULL,
  stock numeric(12,2) NOT NULL DEFAULT 0,
  low_at numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Base recipe per product
CREATE TABLE IF NOT EXISTS product_ingredients (
  product_id int NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  ingredient_id int NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
  qty numeric(10,2) NOT NULL CHECK (qty > 0),
  PRIMARY KEY (product_id, ingredient_id)
);
CREATE TABLE IF NOT EXISTS product_options (
  id serial PRIMARY KEY,
  product_id int NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  group_name text NOT NULL,
  name text NOT NULL,
  price_delta int NOT NULL DEFAULT 0 CHECK (price_delta >= 0),
  multi boolean NOT NULL DEFAULT false,
  is_default boolean NOT NULL DEFAULT false,
  allergen text NOT NULL DEFAULT '',
  ingredient_id int REFERENCES ingredients(id) ON DELETE SET NULL,
  ingredient_qty numeric(10,2) NOT NULL DEFAULT 0,
  sort int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS product_options_product_idx ON product_options(product_id);

CREATE TABLE IF NOT EXISTS tables (
  id serial PRIMARY KEY,
  label text NOT NULL UNIQUE,
  seats int NOT NULL CHECK (seats > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS coupons (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('percent','flat')),
  value int NOT NULL CHECK (value > 0),
  min_subtotal int NOT NULL DEFAULT 0,
  max_discount int,
  usage_limit int,
  used_count int NOT NULL DEFAULT 0,
  expires_on date,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS orders (
  id serial PRIMARY KEY,
  number text UNIQUE,
  access_token text NOT NULL,
  request_key text NOT NULL UNIQUE,
  user_id int REFERENCES users(id),
  customer_name text NOT NULL,
  phone text NOT NULL,
  type text NOT NULL CHECK (type IN ('dine-in','takeaway')),
  table_id int REFERENCES tables(id),
  status text NOT NULL CHECK (status IN ('PENDING_PAYMENT','NEW','ACCEPTED','PREPARING','READY','COMPLETED','CANCELLED')),
  payment_method text NOT NULL CHECK (payment_method IN ('cash','counter','razorpay')),
  payment_status text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','paid','refund_due','refunded')),
  gateway_order_id text UNIQUE,
  gateway_payment_id text,
  coupon_id int REFERENCES coupons(id),
  points_redeemed int NOT NULL DEFAULT 0,
  subtotal int NOT NULL,
  discount int NOT NULL DEFAULT 0,
  reward_discount int NOT NULL DEFAULT 0,
  tax int NOT NULL,
  total int NOT NULL,
  notes text NOT NULL DEFAULT '',
  allergy_note text NOT NULL DEFAULT '',
  stock_deducted boolean NOT NULL DEFAULT false,
  placed_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_status_check CHECK (payment_status IN ('unpaid','paid','refund_due','refunded'));
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(status, placed_at);
CREATE INDEX IF NOT EXISTS orders_user_idx ON orders(user_id, placed_at DESC);
CREATE INDEX IF NOT EXISTS orders_completed_idx ON orders(completed_at);

CREATE TABLE IF NOT EXISTS order_items (
  id serial PRIMARY KEY,
  order_id int NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id int NOT NULL REFERENCES products(id),
  name text NOT NULL,
  qty int NOT NULL CHECK (qty > 0),
  unit_price int NOT NULL,
  option_ids jsonb NOT NULL DEFAULT '[]',
  options text NOT NULL DEFAULT '',
  allergens jsonb NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items(order_id);
CREATE INDEX IF NOT EXISTS order_items_product_idx ON order_items(product_id);

CREATE TABLE IF NOT EXISTS order_status_history (
  id serial PRIMARY KEY,
  order_id int NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status text NOT NULL,
  changed_by int REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS history_order_idx ON order_status_history(order_id);

CREATE TABLE IF NOT EXISTS inventory_transactions (
  id serial PRIMARY KEY,
  ingredient_id int NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
  delta numeric(12,2) NOT NULL,
  reason text NOT NULL,
  order_id int REFERENCES orders(id),
  user_id int REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inventory_tx_idx ON inventory_transactions(ingredient_id, created_at DESC);

CREATE TABLE IF NOT EXISTS reservations (
  id serial PRIMARY KEY,
  access_token text NOT NULL,
  user_id int REFERENCES users(id),
  table_id int NOT NULL REFERENCES tables(id),
  name text NOT NULL,
  phone text NOT NULL,
  guests int NOT NULL CHECK (guests > 0),
  starts_at timestamptz NOT NULL,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','seated','completed','cancelled','no-show')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reservations_time_idx ON reservations(starts_at, table_id);
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS email text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS favorites (
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id int NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id)
);
CREATE TABLE IF NOT EXISTS loyalty_transactions (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id int REFERENCES orders(id),
  kind text NOT NULL CHECK (kind IN ('earn','redeem','refund','adjust')),
  points int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, kind)
);
CREATE INDEX IF NOT EXISTS loyalty_user_idx ON loyalty_transactions(user_id);

CREATE TABLE IF NOT EXISTS reviews (
  id serial PRIMARY KEY,
  user_id int REFERENCES users(id),
  order_id int UNIQUE REFERENCES orders(id),
  author text NOT NULL,
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL,
  published boolean NOT NULL DEFAULT false,
  reply text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS cafe_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
