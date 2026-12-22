// GET  /api/admin/customers          — কাস্টমার অ্যাকাউন্টের তালিকা
// POST /api/admin/customers {id}     — পাসওয়ার্ড ভুলে গেলে নতুন ৬ অঙ্কের পিন তৈরি
import { json, bad } from "../../../lib/shared.js";
import { can, deny, logStmt } from "../../../lib/staff.js";
import { hashPass } from "../../../lib/customer.js";

export async function onRequestGet({ env, data }) {
  if (!can(data.user, "customers")) return deny();
  const { results } = await env.DB.prepare(`
    SELECT c.id, c.name, c.phone, c.address, c.area, c.created_at, c.last_login,
           COUNT(o.id) AS orders,
           COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total END), 0) AS spent,
           MAX(o.created_at) AS last_order
    FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.deleted_at IS NULL
    GROUP BY c.id ORDER BY COALESCE(MAX(o.created_at), c.created_at) DESC LIMIT 1000`).all();
  return json({ ok: true, customers: results });
}

export async function onRequestPost({ request, env, data }) {
  if (!can(data.user, "customers")) return deny();
  let b; try { b = await request.json(); } catch { return bad("ভুল অনুরোধ"); }
  const c = await env.DB.prepare("SELECT id, name, phone FROM customers WHERE id = ?").bind(Number(b.id)).first();
  if (!c) return bad("কাস্টমার পাওয়া যায়নি", 404);
  const pin = String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000);
  const { salt, hash } = await hashPass(pin);
  await env.DB.batch([
    env.DB.prepare("UPDATE customers SET pass_salt = ?, pass_hash = ? WHERE id = ?").bind(salt, hash, c.id),
    env.DB.prepare("DELETE FROM sessions WHERE customer_id = ?").bind(c.id),
    logStmt(env, data.user, "কাস্টমারের নতুন পিন", `${c.name} (${c.phone})`),
  ]);
  return json({ ok: true, pin });
}
