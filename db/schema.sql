-- কৃষকের ঝুলি — ডাটাবেস (Cloudflare D1)

CREATE TABLE IF NOT EXISTS products (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  price      INTEGER NOT NULL,          -- প্রতি কেজি দাম (টাকা)
  old_price  INTEGER,                   -- কাটা দাম (না চাইলে NULL)
  available  INTEGER NOT NULL DEFAULT 1, -- ১ = স্টকে আছে, ০ = স্টক শেষ
  sort       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id          TEXT PRIMARY KEY,          -- যেমন KJ1127-4821
  created_at  TEXT NOT NULL,             -- ISO সময় (UTC)
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL,
  area        TEXT NOT NULL,
  address     TEXT NOT NULL,
  items       TEXT NOT NULL,             -- JSON: [{id,name,kg,price,amount}]
  kg          REAL NOT NULL,
  subtotal    INTEGER NOT NULL,
  delivery    INTEGER NOT NULL,
  total       INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'new', -- new, confirmed, shipped, delivered, cancelled
  note        TEXT NOT NULL DEFAULT '',
  updated_at  TEXT
);

CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status  ON orders(status);

INSERT OR IGNORE INTO products (id, name, price, old_price, available, sort) VALUES
  ('gol',     'গোল পাটালি',   350, NULL, 1, 0),
  ('beej',    'বীজ গুড়',      450, NULL, 1, 2),
  ('foil',    'ফয়েল পাটালি',  390, NULL, 1, 1),
  ('jhola',   'ঝোলা গুড়',     320, NULL, 1, 3),
  ('danadar', 'দানাদার গুড়',  320, NULL, 1, 4),
  ('combo3',  'মিক্স কম্বো', 1090, 1160, 1, 10),
  ('combo_gol', 'গোল পাটালি কম্বো', 990, 1050, 1, 5),
  ('combo_foil', 'ফয়েল পাটালি কম্বো', 1100, 1170, 1, 6),
  ('combo_beej', 'বীজ গুড় কম্বো', 1270, 1350, 1, 7),
  ('combo_lali', 'ঝোলা গুড় কম্বো', 900, 960, 1, 8),
  ('combo_danadar', 'দানাদার গুড় কম্বো', 900, 960, 1, 9);

CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
INSERT OR IGNORE INTO meta (key, value) VALUES ('catalog', '2026-12-20e');
