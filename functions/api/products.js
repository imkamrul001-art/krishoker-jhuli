// GET /api/products — ওয়েবসাইটে দাম ও স্টক দেখানোর জন্য
import { json, ensureCatalog, getSettings } from "../../lib/shared.js";
import { stockLeft, inStock } from "../../lib/orders.js";

export async function onRequestGet({ env }) {
  await ensureCatalog(env);
  const { results } = await env.DB.prepare(
    "SELECT id, name, price, old_price, available, stock_kg, stock_at FROM products ORDER BY sort"
  ).all();
  const [left, settings] = await Promise.all([stockLeft(env, results), getSettings(env)]);
  return json({
    ok: true,
    products: results.map(p => ({ id: p.id, name: p.name, price: p.price, old_price: p.old_price, available: inStock(p, left) ? 1 : 0 })),
    settings,
  }, 200, { "cache-control": "public, max-age=60" });
}
