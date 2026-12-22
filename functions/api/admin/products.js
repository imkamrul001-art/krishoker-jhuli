// GET /api/admin/products — সব পণ্য, বাকি স্টক সহ
// PUT /api/admin/products  {id, price, old_price, available, stock?} — দাম/স্টক বদলানো (stock: এখন হাতে কত কেজি, "" = হিসাব রাখব না)
import { json, bad, COMBO_PARTS } from "../../../lib/shared.js";
import { can, deny, logStmt } from "../../../lib/staff.js";
import { stockLeft, inStock } from "../../../lib/orders.js";

export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare("SELECT * FROM products ORDER BY sort").all();
  const left = await stockLeft(env, results);
  return json({ ok: true, products: results.map(p => ({ ...p, left: left[p.id], live: inStock(p, left), combo: !!COMBO_PARTS[p.id] })) });
}

export async function onRequestPut({ request, env, data }) {
  if (!can(data.user, "products")) return deny();
  let b; try { b = await request.json(); } catch { return bad("ভুল অনুরোধ"); }
  const price = Math.round(Number(b.price));
  const old = b.old_price === null || b.old_price === "" || b.old_price === undefined ? null : Math.round(Number(b.old_price));
  if (!b.id) return bad("পণ্য দরকার");
  if (!Number.isFinite(price) || price < 1 || price > 100000) return bad("সঠিক দাম দিন");
  if (old !== null && (!Number.isFinite(old) || old < 0 || old > 100000)) return bad("সঠিক কাটা দাম দিন");
  const p = await env.DB.prepare("SELECT name, price FROM products WHERE id = ?").bind(b.id).first();
  if (!p) return bad("পণ্য পাওয়া যায়নি", 404);
  const st = [env.DB.prepare("UPDATE products SET price = ?, old_price = ?, available = ? WHERE id = ?").bind(price, old || null, b.available ? 1 : 0, b.id)];
  let info = `${p.name}: ৳${p.price}${price !== p.price ? ` → ৳${price}` : ""}${b.available ? "" : ", স্টক শেষ"}`;
  if (b.stock !== undefined) {
    if (COMBO_PARTS[b.id]) return bad("কম্বোর স্টক ভেতরের গুড় থেকে নিজে হিসাব হয়");
    const none = b.stock === "" || b.stock === null, kg = none ? null : Math.round(Number(b.stock) * 100) / 100;
    if (!none && (!Number.isFinite(kg) || kg < 0 || kg > 100000)) return bad("সঠিক স্টক দিন");
    st.push(env.DB.prepare("UPDATE products SET stock_kg = ?, stock_at = ? WHERE id = ?").bind(kg, none ? null : new Date().toISOString(), b.id));
    info += none ? ", স্টক হিসাব বন্ধ" : `, স্টক ${kg} কেজি`;
  }
  await env.DB.batch([...st, logStmt(env, data.user, "দাম ও স্টক", info)]);
  return json({ ok: true });
}
