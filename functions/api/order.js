// POST /api/order — ওয়েবসাইট থেকে নতুন অর্ডার (ক্যাশ অন ডেলিভারি)
import { json, bad, cleanPhone, validPhone, clip, newOrderId, AREAS, deliveryFee, MAX_KG_PER_ITEM, PACK_KG, ensureCatalog } from "../../lib/shared.js";
import { currentCustomer, hashPass, startSession, sessionCookie, withCookie, publicCustomer } from "../../lib/customer.js";

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return bad("ভুল অনুরোধ"); }

  if (body.website) return json({ ok: true, orderId: "KJ-0" }); // স্প্যাম বট

  const name = clip(body.name, 80);
  const address = clip(body.address, 300);
  const phone = cleanPhone(body.phone);
  const area = AREAS[String(body.area)];
  if (!name) return bad("নাম লিখুন");
  if (!validPhone(phone)) return bad("সঠিক মোবাইল নম্বর দিন");
  if (!address) return bad("ঠিকানা লিখুন");
  if (!area) return bad("ডেলিভারি এলাকা বেছে নিন");

  await ensureCatalog(env);
  // দাম সার্ভার থেকে নেওয়া হয়, ব্রাউজারের দাম বিশ্বাস করা হয় না
  const { results: products } = await env.DB.prepare("SELECT id, name, price, available FROM products").all();
  const byId = Object.fromEntries(products.map(p => [p.id, p]));

  const items = [];
  for (const it of Array.isArray(body.items) ? body.items : []) {
    const p = byId[it?.id];
    const qty = Number(it?.kg);              // কেজি, কম্বোর বেলায় প্যাকের সংখ্যা
    if (!p || !Number.isFinite(qty) || qty <= 0) continue;
    const pack = PACK_KG[p.id];
    if (qty < 1) return bad(`${p.name} সর্বনিম্ন ১ ${pack ? "প্যাক" : "কেজি"}`);
    const kg = pack ? Math.round(qty) * pack : qty;
    if (kg > MAX_KG_PER_ITEM) return bad(`${p.name} একবারে সর্বোচ্চ ${String(MAX_KG_PER_ITEM).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[d])} কেজি`);
    if (!p.available) return bad(`${p.name} এখন স্টকে নেই`);
    const n = pack ? Math.round(qty) : qty;
    items.push({ id: p.id, name: p.name, kg, ...(pack ? { packs: n } : {}), price: p.price, amount: Math.round(p.price * n) });
  }
  if (!items.length) return bad("অন্তত একটি গুড় বেছে নিন");

  const kg = items.reduce((s, i) => s + i.kg, 0);
  const subtotal = items.reduce((s, i) => s + i.amount, 0);
  const fee = deliveryFee(String(body.area), kg);
  const total = subtotal + fee;
  const id = newOrderId();
  const now = new Date().toISOString();

  // অ্যাকাউন্টের সাথে অর্ডার যুক্ত করা
  let customerId = null, accountState = null, newToken = null, customer = null;
  const me = await currentCustomer(request, env);
  if (me) {
    customerId = me.id; accountState = "linked"; customer = me;
    if (me.phone === phone) {   // শেষ ঠিকানা মনে রাখা, পরের বার নিজে থেকে বসবে
      await env.DB.prepare("UPDATE customers SET name = ?, address = ?, area = ? WHERE id = ?").bind(name, address, area.name, me.id).run();
      customer = { ...me, name, address, area: area.name };
    }
  } else {
    const owner = await env.DB.prepare("SELECT * FROM customers WHERE phone = ?").bind(phone).first();
    if (owner) { customerId = owner.id; accountState = "exists"; }
    else if (body.account && String(body.account.password || "").length >= 6) {
      const { salt, hash } = await hashPass(String(body.account.password));
      const r = await env.DB.prepare(
        "INSERT INTO customers (phone, name, address, area, pass_salt, pass_hash, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(phone, name, address, area.name, salt, hash, now, now).run();
      customerId = r.meta.last_row_id; accountState = "created";
      newToken = await startSession(env, customerId);
      customer = { id: customerId, name, phone, address, area: area.name };
    } else if (body.account) {
      return bad("অ্যাকাউন্টের পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের দিন");
    }
  }

  await env.DB.prepare(
    `INSERT INTO orders (id, created_at, name, phone, area, address, items, kg, subtotal, delivery, total, status, updated_at, history, customer_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?)`
  ).bind(id, now, name, phone, area.name, address, JSON.stringify(items), kg, subtotal, fee, total, now, JSON.stringify([{ s: "new", t: now }]), customerId).run();

  const res = json({ ok: true, orderId: id, items, subtotal, delivery: fee, total, account: accountState, customer: publicCustomer(customer) });
  return newToken ? withCookie(res, sessionCookie(newToken)) : res;
}
