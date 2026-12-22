// POST /api/order — ওয়েবসাইট থেকে নতুন অর্ডার (ক্যাশ অন ডেলিভারি)
import { json, bad, cleanPhone, validPhone, clip, AREAS, deliveryFee, ensureCatalog, getSettings } from "../../lib/shared.js";
import { currentCustomer, hashPass, startSession, sessionCookie, withCookie, publicCustomer } from "../../lib/customer.js";
import { buildItems, insertOrder } from "../../lib/orders.js";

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
  const settings = await getSettings(env);
  if (settings.closed) return bad(settings.notice || "এখন অর্ডার নেওয়া বন্ধ আছে — একটু পরে আবার চেষ্টা করুন");
  // দাম সার্ভার থেকে নেওয়া হয়, ব্রাউজারের দাম বিশ্বাস করা হয় না
  const built = await buildItems(env, body.items);
  if (built.error) return bad(built.error);
  const { items, kg, subtotal } = built;
  const fee = deliveryFee(String(body.area), kg, settings.areas);
  const total = subtotal + fee;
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

  const id = await insertOrder(env, { now, name, phone, area: area.name, address, items, kg, subtotal, delivery: fee, customerId });

  const res = json({ ok: true, orderId: id, items, subtotal, delivery: fee, total, account: accountState, customer: publicCustomer(customer) });
  return newToken ? withCookie(res, sessionCookie(newToken)) : res;
}
