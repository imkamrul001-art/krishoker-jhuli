// GET    /api/admin/orders?status=new&q=...&trash=1 — অর্ডারের তালিকা
// POST   {name, phone, area, address, items, delivery, discount, source, note} — ফোন/হোয়াটসঅ্যাপের অর্ডার নিজে তোলা
// PUT    {id, ...একই ঘর}                            — অর্ডার এডিট
// PATCH  {id | ids, status?, note?, courier?}        — স্ট্যাটাস/নোট/কুরিয়ার নং
// PATCH  {ids, restore: true}                        — ট্র্যাশ থেকে ফেরত
// DELETE {ids, forever?}                             — ট্র্যাশে পাঠানো; forever = চিরতরে (শুধু মালিক)
import { json, bad, clip, cleanPhone, validPhone, STATUSES, AREAS, deliveryFee, getSettings } from "../../../lib/shared.js";
import { can, deny, logStmt } from "../../../lib/staff.js";
import { parse, buildItems, insertOrder, SOURCES } from "../../../lib/orders.js";

const out = o => ({ ...o, items: parse(o.items, []), history: parse(o.history, []) });
const body = async r => { try { return await r.json(); } catch { return null; } };
const BN = { new: "নতুন", confirmed: "কনফার্ম", shipped: "পাঠানো হয়েছে", delivered: "ডেলিভারি সম্পন্ন", cancelled: "বাতিল" };
const idsOf = b => [...new Set((Array.isArray(b.ids) ? b.ids : [b.id]).filter(Boolean).map(String))].slice(0, 20);   // একবারে ২০টা — D1 এর সীমার মধ্যে
const marks = a => a.map(() => "?").join(",");

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const status = url.searchParams.get("status") || "";
  const q = clip(url.searchParams.get("q"), 60);
  const limit = Math.min(Number(url.searchParams.get("limit")) || 200, 2000);

  const where = [url.searchParams.get("trash") ? "deleted_at IS NOT NULL" : "deleted_at IS NULL"], args = [];
  if (STATUSES.includes(status)) { where.push("status = ?"); args.push(status); }
  if (q) { where.push("(id LIKE ? OR name LIKE ? OR phone LIKE ? OR address LIKE ? OR courier LIKE ?)"); args.push(...Array(5).fill(`%${q}%`)); }
  const { results } = await env.DB.prepare(`SELECT * FROM orders WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT ?`).bind(...args, limit).all();
  return json({ ok: true, orders: results.map(out) });
}

// ফর্মের তথ্য যাচাই — নতুন অর্ডার আর এডিট দুটোর জন্য
async function readForm(env, b, id) {
  const name = clip(b.name, 80), address = clip(b.address, 300), phone = cleanPhone(b.phone), area = AREAS[String(b.area)];
  if (!name) return { error: "নাম লিখুন" };
  if (!validPhone(phone)) return { error: "সঠিক মোবাইল নম্বর দিন" };
  if (!address) return { error: "ঠিকানা লিখুন" };
  if (!area) return { error: "ডেলিভারি এলাকা বেছে নিন" };
  const built = await buildItems(env, b.items, { admin: true, skipOrderId: id });
  if (built.error) return built;
  const auto = b.delivery === undefined || b.delivery === null || b.delivery === "";
  const delivery = auto ? deliveryFee(String(b.area), built.kg, (await getSettings(env)).areas) : Math.round(Number(b.delivery));
  const discount = Math.round(Number(b.discount || 0));
  if (!Number.isFinite(delivery) || delivery < 0 || delivery > 20000) return { error: "সঠিক ডেলিভারি চার্জ দিন" };
  if (!Number.isFinite(discount) || discount < 0 || discount > built.subtotal + delivery) return { error: "ছাড় মোট দামের বেশি হতে পারে না" };
  return { name, address, phone, area: area.name, ...built, delivery, discount, note: clip(b.note, 500), source: SOURCES.includes(b.source) ? b.source : "phone" };
}

export async function onRequestPost({ request, env, data }) {
  if (!can(data.user, "edit")) return deny();
  const b = await body(request); if (!b) return bad("ভুল অনুরোধ");
  const f = await readForm(env, b); if (f.error) return bad(f.error);
  const owner = await env.DB.prepare("SELECT id FROM customers WHERE phone = ?").bind(f.phone).first();
  const now = new Date().toISOString();
  const id = await insertOrder(env, { ...f, now, customerId: owner ? owner.id : null, history: [{ s: "new", t: now, by: data.user.name }] });
  await logStmt(env, data.user, "নতুন অর্ডার তোলা", `${id} — ${f.name}`).run();
  return json({ ok: true, order: out(await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first()) });
}

export async function onRequestPut({ request, env, data }) {
  if (!can(data.user, "edit")) return deny();
  const b = await body(request); if (!b || !b.id) return bad("অর্ডার নং দরকার");
  const cur = await env.DB.prepare("SELECT * FROM orders WHERE id = ? AND deleted_at IS NULL").bind(b.id).first();
  if (!cur) return bad("অর্ডার পাওয়া যায়নি", 404);
  const f = await readForm(env, b, cur.id); if (f.error) return bad(f.error);
  const total = f.subtotal + f.delivery - f.discount;
  // নম্বর বদলালে অর্ডারটা সেই নম্বরের অ্যাকাউন্টে যাবে
  let customerId = cur.customer_id;
  if (f.phone !== cur.phone) { const c = await env.DB.prepare("SELECT id FROM customers WHERE phone = ?").bind(f.phone).first(); customerId = c ? c.id : null; }
  await env.DB.batch([
    env.DB.prepare("UPDATE orders SET name = ?, phone = ?, area = ?, address = ?, items = ?, kg = ?, subtotal = ?, delivery = ?, discount = ?, total = ?, note = ?, source = ?, customer_id = ?, updated_at = ? WHERE id = ?")
      .bind(f.name, f.phone, f.area, f.address, JSON.stringify(f.items), f.kg, f.subtotal, f.delivery, f.discount, total, f.note, b.source ? f.source : cur.source, customerId, new Date().toISOString(), cur.id),
    logStmt(env, data.user, "অর্ডার এডিট", `${cur.id} — ${f.name}${total !== cur.total ? `, ৳${cur.total} → ৳${total}` : ""}`),
  ]);
  return json({ ok: true, order: out(await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(cur.id).first()) });
}

export async function onRequestPatch({ request, env, data }) {
  const b = await body(request); if (!b) return bad("ভুল অনুরোধ");
  const ids = idsOf(b); if (!ids.length) return bad("অর্ডার নং দরকার");

  if (b.restore) {
    if (!can(data.user, "delete")) return deny();
    const r = await env.DB.prepare(`UPDATE orders SET deleted_at = NULL WHERE deleted_at IS NOT NULL AND id IN (${marks(ids)})`).bind(...ids).run();
    if (!r.meta.changes) return bad("অর্ডার পাওয়া যায়নি", 404);
    await logStmt(env, data.user, "ট্র্যাশ থেকে ফেরত", ids.join(", ")).run();
    return json({ ok: true, count: r.meta.changes });
  }
  if (b.status !== undefined && !STATUSES.includes(b.status)) return bad("ভুল স্ট্যাটাস");
  if (ids.length > 1 && (b.note !== undefined || b.courier !== undefined)) return bad("নোট আর কুরিয়ার নং একটা একটা করে দিন");

  const { results: rows } = await env.DB.prepare(`SELECT * FROM orders WHERE deleted_at IS NULL AND id IN (${marks(ids)})`).bind(...ids).all();
  if (!rows.length) return bad("অর্ডার পাওয়া যায়নি", 404);
  const now = new Date().toISOString(), st = [];
  for (const cur of rows) {
    const sets = [], args = [];
    if (b.status !== undefined && b.status !== cur.status) {
      const h = parse(cur.history, []);
      if (!h.length) {
        h.push({ s: "new", t: cur.created_at });
        if (cur.status !== "new") h.push({ s: cur.status, t: cur.updated_at || cur.created_at });
      }
      h.push({ s: b.status, t: now, by: data.user.name });
      sets.push("status = ?", "history = ?"); args.push(b.status, JSON.stringify(h.slice(-30)));
      st.push(logStmt(env, data.user, "স্ট্যাটাস", `${cur.id}: ${BN[cur.status]} → ${BN[b.status]}`));
    }
    if (b.note !== undefined) { sets.push("note = ?"); args.push(clip(b.note, 500)); }
    if (b.courier !== undefined) {
      const c = clip(b.courier, 60); sets.push("courier = ?"); args.push(c);
      if (c !== cur.courier) st.push(logStmt(env, data.user, "কুরিয়ার নং", `${cur.id}: ${c || "মুছে ফেলা"}`));
    }
    if (sets.length) st.push(env.DB.prepare(`UPDATE orders SET ${sets.join(", ")}, updated_at = ? WHERE id = ?`).bind(...args, now, cur.id));
  }
  if (st.length) await env.DB.batch(st);
  const { results } = await env.DB.prepare(`SELECT * FROM orders WHERE id IN (${marks(ids)})`).bind(...ids).all();
  return json({ ok: true, order: out(results[0]), orders: results.map(out) });
}

export async function onRequestDelete({ request, env, data }) {
  if (!can(data.user, "delete")) return deny();
  const b = await body(request); if (!b) return bad("ভুল অনুরোধ");
  const ids = idsOf(b); if (!ids.length) return bad("অর্ডার নং দরকার");
  if (b.forever && !data.user.owner) return bad("চিরতরে মুছতে পারবেন শুধু মালিক", 403);
  // চিরতরে মোছা যায় শুধু ট্র্যাশে থাকা অর্ডার
  const r = b.forever
    ? await env.DB.prepare(`DELETE FROM orders WHERE deleted_at IS NOT NULL AND id IN (${marks(ids)})`).bind(...ids).run()
    : await env.DB.prepare(`UPDATE orders SET deleted_at = ? WHERE deleted_at IS NULL AND id IN (${marks(ids)})`).bind(new Date().toISOString(), ...ids).run();
  if (!r.meta.changes) return bad("অর্ডার পাওয়া যায়নি", 404);
  await logStmt(env, data.user, b.forever ? "চিরতরে মোছা" : "অর্ডার ডিলিট", ids.join(", ")).run();
  return json({ ok: true, count: r.meta.changes });
}
