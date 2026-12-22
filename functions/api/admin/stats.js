// GET /api/admin/stats               — উপরের কার্ডের হিসাব (ঢাকার সময় ধরে)
// GET /api/admin/stats?from=&to=     — তারিখ ধরে পুরো রিপোর্ট (reports অনুমতি লাগে)
import { json, bad } from "../../../lib/shared.js";
import { can, deny } from "../../../lib/staff.js";
import { parse } from "../../../lib/orders.js";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const local = "date(created_at, '+6 hours')";

export async function onRequestGet({ request, env, data }) {
  const q = new URL(request.url).searchParams, from = q.get("from"), to = q.get("to"), full = can(data.user, "reports");
  if (from || to) {
    if (!full) return deny();
    if (!DAY.test(from) || !DAY.test(to) || from > to) return bad("সঠিক তারিখ দিন");
    return report(env, from, to);
  }
  const today = `${local} = date('now', '+6 hours')`;
  const month = `strftime('%Y-%m', created_at, '+6 hours') = strftime('%Y-%m', 'now', '+6 hours')`;
  const row = await env.DB.prepare(`
    SELECT
      COALESCE(SUM(${today}), 0)                                                              AS today_orders,
      COALESCE(SUM(CASE WHEN ${today} AND status != 'cancelled' THEN total END), 0)           AS today_amount,
      COALESCE(SUM(status = 'new'), 0)                                                        AS pending,
      COALESCE(SUM(status IN ('confirmed','shipped')), 0)                                     AS in_progress,
      COALESCE(SUM(CASE WHEN ${month} AND status = 'delivered' THEN total END), 0)            AS month_sales
    FROM orders WHERE deleted_at IS NULL`).first();
  if (!full) { delete row.today_amount; delete row.month_sales; }
  return json({ ok: true, stats: row });
}

async function report(env, from, to) {
  const { results: rows } = await env.DB.prepare(
    `SELECT ${local} AS day, area, source, status, items, subtotal, delivery, discount, total FROM orders WHERE deleted_at IS NULL AND ${local} BETWEEN ? AND ?`
  ).bind(from, to).all();
  const { results: ex } = await env.DB.prepare("SELECT kind, SUM(amount) AS amount FROM expenses WHERE day BETWEEN ? AND ? GROUP BY kind ORDER BY amount DESC").bind(from, to).all();
  const r = { orders: rows.length, active: 0, booked: 0, delivered: 0, sales: 0, goods: 0, delivery: 0, discount: 0, kg: 0, expense: ex.reduce((s, e) => s + e.amount, 0) };
  const status = {}, products = {}, areas = {}, sources = {}, days = {};
  for (const o of rows) {
    status[o.status] = (status[o.status] || 0) + 1;
    if (o.status === "cancelled") continue;
    r.active++; r.booked += o.total;
    const d = days[o.day] = days[o.day] || { orders: 0, amount: 0 }; d.orders++; d.amount += o.total;
    const a = areas[o.area] = areas[o.area] || { orders: 0, amount: 0 }; a.orders++; a.amount += o.total;
    sources[o.source] = (sources[o.source] || 0) + 1;
    for (const it of parse(o.items, [])) { const p = products[it.name] = products[it.name] || { kg: 0, amount: 0 }; p.kg += Number(it.kg) || 0; p.amount += it.amount || 0; r.kg += Number(it.kg) || 0; }
    if (o.status === "delivered") { r.delivered++; r.sales += o.total; r.goods += o.subtotal - (o.discount || 0); r.delivery += o.delivery; r.discount += o.discount || 0; }
  }
  r.profit = r.goods - r.expense;   // ডেলিভারি চার্জ কুরিয়ারের, তাই বাদ
  return json({ ok: true, report: r, status, products, areas, sources, days, expenses: ex });
}
