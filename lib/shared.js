// Cloudflare Pages Functions এর জন্য ছোট সাহায্যকারী ফাংশন

export const STATUSES = ["new", "confirmed", "shipped", "delivered", "cancelled"];
// CarryBee চার্জ (পিকআপ রাজশাহী): ১, ১.৫, ২, ২.৫, ৩ কেজি পর্যন্ত; ৩ কেজির বেশি হলে প্রতি বাড়তি কেজিতে extra
export const AREAS = {
  __proto__: null,
  raj:   { name: "রাজশাহী শহর", tiers: [70, 80, 90, 100, 110], extra: 20 },
  dhaka: { name: "ঢাকা", tiers: [110, 125, 125, 150, 160], extra: 25 },
  other: { name: "অন্যান্য জেলা", tiers: [135, 145, 155, 165, 170], extra: 25 },
};
export function deliveryFee(key, kg, areas = AREAS) {
  const a = areas[key]; if (!a || !(kg > 0)) return 0;
  const steps = [1, 1.5, 2, 2.5, 3];
  for (let i = 0; i < steps.length; i++) if (kg <= steps[i]) return a.tiers[i];
  return a.tiers[4] + a.extra * Math.ceil(kg - 3);
}

// ডাটাবেসের পণ্য তালিকা একবারই হালনাগাদ করা হয় (meta টেবিলে ভার্সন রাখা থাকে),
// তাই পরে অ্যাডমিন থেকে বদলানো দাম আর মুছে যায় না।
const CATALOG_STEPS = [
  ["2026-12-20", [
    "UPDATE products SET price = 350, old_price = NULL WHERE id = 'gol'",
    "UPDATE products SET price = 450, old_price = NULL WHERE id = 'beej'",
    "UPDATE products SET price = 390, old_price = NULL WHERE id = 'foil'",
    "UPDATE products SET name = 'লালি গুড়', price = 320, old_price = NULL WHERE id = 'jhola'",
    "INSERT OR IGNORE INTO products (id, name, price, old_price, available, sort) VALUES ('danadar', 'দানাদার গুড়', 320, NULL, 1, 5)",
  ]],
  ["2026-12-20b", [
    "INSERT OR IGNORE INTO products (id, name, price, old_price, available, sort) VALUES ('combo3', '৩ কেজি কম্বো প্যাক', 1160, NULL, 1, 0)",
  ]],
  ["2026-12-20c", [
    "UPDATE products SET name = 'মিক্স কম্বো', price = 1090, old_price = 1160 WHERE id = 'combo3'",
    "INSERT OR IGNORE INTO products (id, name, price, old_price, available, sort) VALUES ('combo_gol', 'গোল পাটালি কম্বো', 990, 1050, 1, 1)",
    "INSERT OR IGNORE INTO products (id, name, price, old_price, available, sort) VALUES ('combo_foil', 'ফয়েল পাটালি কম্বো', 1100, 1170, 1, 2)",
    "INSERT OR IGNORE INTO products (id, name, price, old_price, available, sort) VALUES ('combo_beej', 'বীজ গুড় কম্বো', 1270, 1350, 1, 3)",
    "INSERT OR IGNORE INTO products (id, name, price, old_price, available, sort) VALUES ('combo_lali', 'লালি গুড় কম্বো', 900, 960, 1, 4)",
    "INSERT OR IGNORE INTO products (id, name, price, old_price, available, sort) VALUES ('combo_danadar', 'দানাদার গুড় কম্বো', 900, 960, 1, 5)",
    "UPDATE products SET sort = 10 WHERE id = 'gol'",
    "UPDATE products SET sort = 11 WHERE id = 'foil'",
    "UPDATE products SET sort = 12 WHERE id = 'beej'",
    "UPDATE products SET sort = 13 WHERE id = 'jhola'",
    "UPDATE products SET sort = 14 WHERE id = 'danadar'",
  ]],
  ["2026-12-20d", [
    "UPDATE products SET name = 'ঝোলা গুড়' WHERE id = 'jhola'",
    "UPDATE products SET name = 'ঝোলা গুড় কম্বো' WHERE id = 'combo_lali'",
  ]],
  // আগে একক গুড়, তারপর কম্বো
  ["2026-12-20e", [
    "UPDATE products SET sort = 0 WHERE id = 'gol'",
    "UPDATE products SET sort = 1 WHERE id = 'foil'",
    "UPDATE products SET sort = 2 WHERE id = 'beej'",
    "UPDATE products SET sort = 3 WHERE id = 'jhola'",
    "UPDATE products SET sort = 4 WHERE id = 'danadar'",
    "UPDATE products SET sort = 5 WHERE id = 'combo_gol'",
    "UPDATE products SET sort = 6 WHERE id = 'combo_foil'",
    "UPDATE products SET sort = 7 WHERE id = 'combo_beej'",
    "UPDATE products SET sort = 8 WHERE id = 'combo_lali'",
    "UPDATE products SET sort = 9 WHERE id = 'combo_danadar'",
    "UPDATE products SET sort = 10 WHERE id = 'combo3'",
  ]],
  // একই গুড়ের কম্বো বাদ, এখন আলাদা আলাদা গুড় মিলিয়ে কম্বো
  ["2026-12-20f", [
    "UPDATE products SET name = 'পাটালি কম্বো', price = 1120, old_price = 1190, sort = 5 WHERE id = 'combo_gol'",
    "UPDATE products SET name = 'মিক্স কম্বো', price = 1090, old_price = 1160, sort = 6 WHERE id = 'combo3'",
    "UPDATE products SET name = 'ঝোলা-দানাদার কম্বো', price = 930, old_price = 990, sort = 7 WHERE id = 'combo_lali'",
    "UPDATE products SET name = 'পিঠা-পায়েস কম্বো', price = 1020, old_price = 1090, sort = 8 WHERE id = 'combo_beej'",
    "UPDATE products SET name = 'ফ্যামিলি কম্বো', price = 1720, old_price = 1830, sort = 9 WHERE id = 'combo_danadar'",
    "DELETE FROM products WHERE id = 'combo_foil'",
  ]],
  // অর্ডার ট্র্যাকিং: কুরিয়ার নম্বর আর স্ট্যাটাসের ইতিহাস
  ["2026-12-20g", [
    "ALTER TABLE orders ADD COLUMN courier TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE orders ADD COLUMN history TEXT NOT NULL DEFAULT ''",
  ]],
  // কাস্টমার অ্যাকাউন্ট
  ["2026-12-20h", [
    "CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT NOT NULL UNIQUE, name TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', area TEXT NOT NULL DEFAULT '', pass_salt TEXT NOT NULL, pass_hash TEXT NOT NULL, created_at TEXT NOT NULL, last_login TEXT)",
    "CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, customer_id INTEGER NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL)",
    "CREATE INDEX IF NOT EXISTS idx_sessions_customer ON sessions(customer_id)",
    "CREATE TABLE IF NOT EXISTS login_fail (phone TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, until TEXT NOT NULL DEFAULT '')",
    "ALTER TABLE orders ADD COLUMN customer_id INTEGER",
    "CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id)",
    "CREATE INDEX IF NOT EXISTS idx_orders_phone ON orders(phone)",
  ]],
  // মডারেটর, কাজের লগ, খরচ আর ওয়েবসাইটের সেটিংস
  ["2026-12-22a", [
    "CREATE TABLE IF NOT EXISTS staff (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL, perms TEXT NOT NULL DEFAULT '[]', pass_salt TEXT NOT NULL, pass_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, last_login TEXT)",
    "CREATE TABLE IF NOT EXISTS staff_sessions (token_hash TEXT PRIMARY KEY, staff_id INTEGER NOT NULL, pv TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, expires_at TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, who TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '')",
    "CREATE TABLE IF NOT EXISTS expenses (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', who TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
  ]],
  // অর্ডার ট্র্যাশ, ছাড়, কোথা থেকে এলো; পণ্যের স্টক কেজিতে
  ["2026-12-22b", [
    "ALTER TABLE orders ADD COLUMN deleted_at TEXT",
    "ALTER TABLE orders ADD COLUMN discount INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE orders ADD COLUMN source TEXT NOT NULL DEFAULT 'web'",
    "ALTER TABLE products ADD COLUMN stock_kg REAL",
    "ALTER TABLE products ADD COLUMN stock_at TEXT",
  ]],
  // নতুন দাম: একক গুড় বেশি বাড়ল, কম্বো অল্প — কাটা দাম = একই গুড় আলাদা কিনলে যত
  ["2026-12-22c", [
    "UPDATE products SET price = 470, old_price = NULL WHERE id = 'gol'",
    "UPDATE products SET price = 510, old_price = NULL WHERE id = 'foil'",
    "UPDATE products SET price = 590, old_price = NULL WHERE id = 'beej'",
    "UPDATE products SET price = 430, old_price = NULL WHERE id = 'jhola'",
    "UPDATE products SET price = 430, old_price = NULL WHERE id = 'danadar'",
    "UPDATE products SET price = 1190, old_price = 1570 WHERE id = 'combo_gol'",
    "UPDATE products SET price = 1160, old_price = 1530 WHERE id = 'combo3'",
    "UPDATE products SET price = 990, old_price = 1330 WHERE id = 'combo_lali'",
    "UPDATE products SET price = 1090, old_price = 1450 WHERE id = 'combo_beej'",
    "UPDATE products SET price = 1830, old_price = 2430 WHERE id = 'combo_danadar'",
  ]],
];
export async function ensureCatalog(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)").run();
  const row = await env.DB.prepare("SELECT value FROM meta WHERE key = 'catalog'").first();
  const done = row ? row.value : "";
  for (const [version, sqls] of CATALOG_STEPS) {
    if (done >= version) continue;
    try {
      await env.DB.batch([
        ...sqls.map(q => env.DB.prepare(q)),
        env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('catalog', ?)").bind(version),
      ]);
    } catch (e) {
      // একসাথে দুটি অনুরোধ এলে কলাম আগেই তৈরি হয়ে থাকতে পারে
      if (!/duplicate column/i.test(String(e && e.message))) throw e;
      await env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('catalog', ?)").bind(version).run();
    }
  }
}
export const MAX_KG_PER_ITEM = 50;
// কম্বো প্যাক: ১ প্যাকে কত কেজি (অর্ডারে প্যাকের সংখ্যা আসে)
export const PACK_KG = { combo3: 3, combo_gol: 3, combo_beej: 3, combo_lali: 3, combo_danadar: 5 };

// কম্বোতে কোন কোন গুড় থাকে (প্রতিটি সমান কেজি) — স্টকের হিসাবের জন্য
export const COMBO_PARTS = {
  combo_gol: ["gol", "foil", "beej"], combo3: ["foil", "danadar", "beej"], combo_lali: ["jhola", "danadar", "gol"],
  combo_beej: ["jhola", "beej", "danadar"], combo_danadar: ["gol", "foil", "beej", "jhola", "danadar"],
};

// অ্যাডমিন থেকে বদলানো যায়: ডেলিভারি চার্জ, নোটিশ, অর্ডার বন্ধ/চালু
export async function getSettings(env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings").all();
  const s = {}; for (const r of results) { try { s[r.key] = JSON.parse(r.value); } catch {} }
  const areas = {};
  for (const k of Object.keys(AREAS)) areas[k] = { ...AREAS[k], ...(s.areas && s.areas[k] ? { tiers: s.areas[k].tiers, extra: s.areas[k].extra } : {}) };
  return { areas, notice: s.notice || "", closed: !!s.closed };
}

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

export const bad = (msg, status = 400) => json({ ok: false, error: msg }, status);

// বাংলা অঙ্ক → ইংরেজি, শুধু সংখ্যা রেখে বাংলাদেশি মোবাইল নম্বর ঠিক করা
export function cleanPhone(v) {
  let n = String(v || "").replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d)).replace(/[^0-9]/g, "");
  if (n.startsWith("880")) n = n.slice(2);
  if (n.length === 10 && n.startsWith("1")) n = "0" + n;
  return n;
}
export const validPhone = v => /^01[3-9]\d{8}$/.test(v);

export const clip = (v, max) => String(v ?? "").trim().slice(0, max);

export function newOrderId() {
  const d = new Date(Date.now() + 6 * 3600e3); // ঢাকার তারিখ
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const rnd = crypto.getRandomValues(new Uint32Array(1))[0] % 9000 + 1000;
  return `KJ${mm}${dd}-${rnd}`;
}
