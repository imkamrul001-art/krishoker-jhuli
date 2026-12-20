// GET   /api/admin/orders?status=new&q=...  — অর্ডারের তালিকা
// PATCH /api/admin/orders  {id, status?, note?, courier?} — স্ট্যাটাস/নোট/কুরিয়ার নং বদলানো
import { json, bad, clip, STATUSES, ensureCatalog } from "../../../lib/shared.js";

const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

export async function onRequestGet({ request, env }) {
  await ensureCatalog(env);
  const url = new URL(request.url);
  const status = url.searchParams.get("status") || "";
  const q = clip(url.searchParams.get("q"), 60);
  const limit = Math.min(Number(url.searchParams.get("limit")) || 200, 1000);

  const where = [], args = [];
  if (STATUSES.includes(status)) { where.push("status = ?"); args.push(status); }
  if (q) { where.push("(id LIKE ? OR name LIKE ? OR phone LIKE ? OR address LIKE ? OR courier LIKE ?)"); args.push(...Array(5).fill(`%${q}%`)); }

  const sql = `SELECT * FROM orders ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY created_at DESC LIMIT ?`;
  const { results } = await env.DB.prepare(sql).bind(...args, limit).all();
  return json({ ok: true, orders: results.map(o => ({ ...o, items: parse(o.items, []), history: parse(o.history, []) })) });
}

export async function onRequestPatch({ request, env }) {
  await ensureCatalog(env);
  let b; try { b = await request.json(); } catch { return bad("ভুল অনুরোধ"); }
  if (!b.id) return bad("অর্ডার নং দরকার");
  const cur = await env.DB.prepare("SELECT status, history, created_at, updated_at FROM orders WHERE id = ?").bind(b.id).first();
  if (!cur) return bad("অর্ডার পাওয়া যায়নি", 404);
  const now = new Date().toISOString();
  const sets = [], args = [];
  if (b.status !== undefined) {
    if (!STATUSES.includes(b.status)) return bad("ভুল স্ট্যাটাস");
    if (b.status !== cur.status) {
      const h = parse(cur.history, []);
      if (!h.length) {
        h.push({ s: "new", t: cur.created_at });
        if (cur.status !== "new") h.push({ s: cur.status, t: cur.updated_at || cur.created_at });
      }
      h.push({ s: b.status, t: now });
      sets.push("status = ?", "history = ?"); args.push(b.status, JSON.stringify(h.slice(-30)));
    }
  }
  if (b.note !== undefined) { sets.push("note = ?"); args.push(clip(b.note, 500)); }
  if (b.courier !== undefined) { sets.push("courier = ?"); args.push(clip(b.courier, 60)); }
  if (sets.length) {
    sets.push("updated_at = ?"); args.push(now);
    await env.DB.prepare(`UPDATE orders SET ${sets.join(", ")} WHERE id = ?`).bind(...args, b.id).run();
  }
  const o = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(b.id).first();
  return json({ ok: true, order: { ...o, items: parse(o.items, []), history: parse(o.history, []) } });
}
