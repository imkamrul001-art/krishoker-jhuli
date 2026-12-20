// POST /api/order — ওয়েবসাইট থেকে নতুন অর্ডার (ক্যাশ অন ডেলিভারি)
import { json, bad, cleanPhone, validPhone, clip, newOrderId, AREAS, deliveryFee, MAX_KG_PER_ITEM, PACK_KG, ensureCatalog } from "../../lib/shared.js";

export async function onRequestPost({ request, env, waitUntil }) {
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

  await env.DB.prepare(
    `INSERT INTO orders (id, created_at, name, phone, area, address, items, kg, subtotal, delivery, total, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)`
  ).bind(id, now, name, phone, area.name, address, JSON.stringify(items), kg, subtotal, fee, total, now).run();

  // নতুন অর্ডারের খবর Telegram এ (TG_BOT_TOKEN আর TG_CHAT_ID সেট করা থাকলে)
  if (env.TG_BOT_TOKEN && env.TG_CHAT_ID) {
    const bn = v => String(v).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[d]);
    const lines = items.map(i => `• ${i.name} × ${bn(i.packs ?? i.kg)} ${i.packs ? "প্যাক" : "কেজি"} — ৳${bn(i.amount)}`);
    const text = [
      `🛒 নতুন অর্ডার ${id}`,
      `👤 ${name}`,
      `📞 ${phone}`,
      `📍 ${area.name} — ${address}`,
      ``,
      ...lines,
      ``,
      `গুড় ৳${bn(subtotal)} + ডেলিভারি ৳${bn(fee)} = মোট ৳${bn(total)} (${bn(kg)} কেজি)`,
      `অ্যাডমিন: https://krishoker-jhuli.pages.dev/admin/`,
    ].join("\n");
    const send = Promise.all(String(env.TG_CHAT_ID).split(",").map(c => c.trim()).filter(Boolean).map(chat_id =>
      fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id, text, disable_web_page_preview: true }),
      }).catch(() => {})
    ));
    if (waitUntil) waitUntil(send); else await send;
  }

  return json({ ok: true, orderId: id, items, subtotal, delivery: fee, total });
}
