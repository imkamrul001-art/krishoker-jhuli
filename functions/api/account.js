// /api/account — কাস্টমারের নিজের অ্যাকাউন্ট
// GET                         → লগইন করা কাস্টমার আর তার সব অর্ডার
// POST {action:"register"}    → নতুন অ্যাকাউন্ট (name, phone, password, orderId?)
// POST {action:"login"}       → লগইন (phone, password)
// POST {action:"logout"}      → লগআউট
// PATCH                       → নাম/ঠিকানা বা পাসওয়ার্ড বদল
import { json, bad, cleanPhone, validPhone, clip, AREAS, ensureCatalog } from "../../lib/shared.js";
import {
  hashPass, checkPass, currentCustomer, startSession, endSession, withCookie, clearCookie,
  tooManyFails, noteFail, clearFails, publicCustomer, okWithSession,
} from "../../lib/customer.js";

const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const MIN_PASS = 6;
const en = s => String(s || "").replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d));

export function customerOrder(o) {
  let history = parse(o.history, []);
  if (!history.length) {
    history = [{ s: "new", t: o.created_at }];
    if (o.status !== "new") history.push({ s: o.status, t: o.updated_at || o.created_at });
  }
  return {
    id: o.id, created_at: o.created_at, updated_at: o.updated_at || o.created_at, status: o.status,
    name: o.name, area: o.area, address: o.address, courier: o.courier || "",
    kg: o.kg, subtotal: o.subtotal, delivery: o.delivery, total: o.total, history,
    items: parse(o.items, []).map(i => ({ id: i.id, name: i.name, kg: i.kg, packs: i.packs, amount: i.amount })),
  };
}

async function ordersOf(env, customerId) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC LIMIT 100"
  ).bind(customerId).all();
  return results.map(customerOrder);
}

export async function onRequestGet({ request, env }) {
  await ensureCatalog(env);
  const c = await currentCustomer(request, env);
  if (!c) return json({ ok: true, customer: null, orders: [] });
  return json({ ok: true, customer: publicCustomer(c), orders: await ordersOf(env, c.id) });
}

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return bad("ভুল অনুরোধ"); }
  await ensureCatalog(env);

  if (b.action === "logout") {
    await endSession(request, env);
    return withCookie(json({ ok: true }), clearCookie());
  }

  if (b.action === "claim") {
    // লগইন করা কাস্টমার পুরোনো অর্ডার যোগ করবে (অর্ডার নং দিয়ে)
    const c = await currentCustomer(request, env);
    if (!c) return bad("আগে লগইন করুন", 401);
    const oid = clip(en(b.orderId), 30).toUpperCase().replace(/\s+/g, "");
    const o = oid && await env.DB.prepare("SELECT phone FROM orders WHERE id = ?").bind(oid).first();
    if (!o || o.phone !== c.phone) return bad("অর্ডার নং আপনার মোবাইল নম্বরের সাথে মেলেনি");
    await env.DB.prepare("UPDATE orders SET customer_id = ? WHERE phone = ? AND customer_id IS NULL").bind(c.id, c.phone).run();
    return json({ ok: true, orders: await ordersOf(env, c.id) });
  }

  const phone = cleanPhone(b.phone);
  const password = String(b.password || "");
  if (!validPhone(phone)) return bad("সঠিক মোবাইল নম্বর দিন");

  if (b.action === "login") {
    if (await tooManyFails(env, phone)) return bad("অনেকবার ভুল পাসওয়ার্ড — ১৫ মিনিট পরে আবার চেষ্টা করুন", 429);
    const c = await env.DB.prepare("SELECT * FROM customers WHERE phone = ?").bind(phone).first();
    if (!c) return bad("এই নম্বরে কোনো অ্যাকাউন্ট নেই — নতুন অ্যাকাউন্ট খুলুন", 404);
    if (!(await checkPass(password, c.pass_salt, c.pass_hash))) { await noteFail(env, phone); return bad("পাসওয়ার্ড মেলেনি", 401); }
    await clearFails(env, phone);
    await env.DB.prepare("UPDATE customers SET last_login = ? WHERE id = ?").bind(new Date().toISOString(), c.id).run();
    const tok = await startSession(env, c.id);
    return okWithSession({ ok: true, customer: publicCustomer(c), orders: await ordersOf(env, c.id) }, tok);
  }

  if (b.action === "register") {
    const name = clip(b.name, 80);
    if (!name) return bad("নাম লিখুন");
    if (password.length < MIN_PASS) return bad("পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের দিন");
    const exists = await env.DB.prepare("SELECT id FROM customers WHERE phone = ?").bind(phone).first();
    if (exists) return bad("এই নম্বরে আগেই অ্যাকাউন্ট আছে — লগইন করুন", 409);

    // এই নম্বরে আগের অর্ডার থাকলে, সেগুলো দেখাতে একটা অর্ডার নং দিয়ে প্রমাণ লাগবে
    const prior = await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE phone = ? AND customer_id IS NULL").bind(phone).first();
    let claim = false;
    if (prior && prior.n > 0) {
      const oid = clip(en(b.orderId), 30).toUpperCase().replace(/\s+/g, "");
      if (oid) {
        const o = await env.DB.prepare("SELECT phone FROM orders WHERE id = ?").bind(oid).first();
        if (!o || o.phone !== phone) return bad("অর্ডার নং এই মোবাইল নম্বরের সাথে মেলেনি");
        claim = true;
      }
    }

    const area = AREAS[String(b.area)] ? AREAS[String(b.area)].name : "";
    const { salt, hash } = await hashPass(password);
    const now = new Date().toISOString();
    const r = await env.DB.prepare(
      "INSERT INTO customers (phone, name, address, area, pass_salt, pass_hash, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(phone, name, clip(b.address, 300), area, salt, hash, now, now).run();
    const id = r.meta.last_row_id;
    if (claim) await env.DB.prepare("UPDATE orders SET customer_id = ? WHERE phone = ? AND customer_id IS NULL").bind(id, phone).run();
    const c = await env.DB.prepare("SELECT * FROM customers WHERE id = ?").bind(id).first();
    const tok = await startSession(env, id);
    return okWithSession({
      ok: true, customer: publicCustomer(c), orders: await ordersOf(env, id),
      needsClaim: !!(prior && prior.n > 0 && !claim),
    }, tok);
  }

  return bad("ভুল অনুরোধ");
}

export async function onRequestPatch({ request, env }) {
  await ensureCatalog(env);
  const c = await currentCustomer(request, env);
  if (!c) return bad("আগে লগইন করুন", 401);
  let b; try { b = await request.json(); } catch { return bad("ভুল অনুরোধ"); }

  if (b.newPassword !== undefined) {
    if (!(await checkPass(String(b.oldPassword || ""), c.pass_salt, c.pass_hash))) return bad("আগের পাসওয়ার্ড মেলেনি", 401);
    if (String(b.newPassword).length < MIN_PASS) return bad("নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের দিন");
    const { salt, hash } = await hashPass(String(b.newPassword));
    await env.DB.prepare("UPDATE customers SET pass_salt = ?, pass_hash = ? WHERE id = ?").bind(salt, hash, c.id).run();
    return json({ ok: true });
  }

  const name = b.name !== undefined ? clip(b.name, 80) : c.name;
  if (!name) return bad("নাম লিখুন");
  const address = b.address !== undefined ? clip(b.address, 300) : c.address;
  const area = b.area !== undefined ? (AREAS[String(b.area)] ? AREAS[String(b.area)].name : "") : c.area;
  await env.DB.prepare("UPDATE customers SET name = ?, address = ?, area = ? WHERE id = ?").bind(name, address, area, c.id).run();
  return json({ ok: true, customer: publicCustomer({ ...c, name, address, area }) });
}
