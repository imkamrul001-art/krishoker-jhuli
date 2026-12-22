// /api/admin/expenses — খরচের হিসাব: GET ?from&to · POST {day, kind, amount, note} · DELETE {id}
import { json, bad, clip } from "../../../lib/shared.js";
import { can, deny, logStmt } from "../../../lib/staff.js";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export async function onRequestGet({ request, env, data }) {
  if (!can(data.user, "reports")) return deny();
  const q = new URL(request.url).searchParams, from = q.get("from") || "0000-01-01", to = q.get("to") || "9999-12-31";
  const { results } = await env.DB.prepare("SELECT * FROM expenses WHERE day BETWEEN ? AND ? ORDER BY day DESC, id DESC LIMIT 500").bind(from, to).all();
  return json({ ok: true, expenses: results });
}
export async function onRequestPost({ request, env, data }) {
  if (!can(data.user, "reports")) return deny();
  let b; try { b = await request.json(); } catch { return bad("ভুল অনুরোধ"); }
  const amount = Math.round(Number(b.amount)), kind = clip(b.kind, 40);
  if (!DAY.test(String(b.day)) || Number.isNaN(Date.parse(b.day))) return bad("তারিখ দিন");
  if (!kind) return bad("কীসের খরচ বেছে নিন");
  if (!Number.isFinite(amount) || amount < 1 || amount > 10000000) return bad("সঠিক টাকার পরিমাণ দিন");
  await env.DB.batch([
    env.DB.prepare("INSERT INTO expenses (day, kind, amount, note, who, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(b.day, kind, amount, clip(b.note, 200), data.user.name, new Date().toISOString()),
    logStmt(env, data.user, "খরচ যোগ", `${kind} ৳${amount}`),
  ]);
  return json({ ok: true });
}
export async function onRequestDelete({ request, env, data }) {
  if (!can(data.user, "reports")) return deny();
  let b; try { b = await request.json(); } catch { return bad("ভুল অনুরোধ"); }
  const e = await env.DB.prepare("SELECT * FROM expenses WHERE id = ?").bind(Number(b.id) || 0).first();
  if (!e) return bad("খরচটা পাওয়া যায়নি", 404);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM expenses WHERE id = ?").bind(e.id),
    logStmt(env, data.user, "খরচ মোছা", `${e.day} ${e.kind} ৳${e.amount}`),
  ]);
  return json({ ok: true });
}
