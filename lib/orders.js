// অর্ডারের হিসাব: ওয়েবসাইটের অর্ডার আর অ্যাডমিনের হাতে তোলা অর্ডার — দুটোই এখান দিয়ে যায়
import { clip, newOrderId, MAX_KG_PER_ITEM, PACK_KG, COMBO_PARTS } from "./shared.js";

export const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const bn = n => String(n).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[d]);
export const SOURCES = ["web", "phone", "whatsapp", "messenger", "shop"];

// একটা পণ্য কোন কোন গুড় দিয়ে তৈরি, কত কেজি
const partsOf = (id, kg) => COMBO_PARTS[id] ? COMBO_PARTS[id].map(x => [x, kg / COMBO_PARTS[id].length]) : [[id, kg]];

// প্রতিটি গুড় কত কেজি বাকি: শেষবার লেখা স্টক − তারপরের অর্ডার (বাতিল ও মুছে ফেলা বাদে)। স্টক না লিখলে null = সীমা নেই
export async function stockLeft(env, products, skipOrderId = "") {
  const left = {};
  const tracked = products.filter(p => p.stock_kg !== null && p.stock_kg !== undefined);
  for (const p of products) left[p.id] = null;
  if (!tracked.length) return left;
  for (const p of tracked) left[p.id] = p.stock_kg;
  const since = tracked.map(p => p.stock_at || "").sort()[0];
  const at = Object.fromEntries(tracked.map(p => [p.id, p.stock_at || ""]));
  const { results } = await env.DB.prepare(
    "SELECT created_at, items FROM orders WHERE deleted_at IS NULL AND status != 'cancelled' AND created_at >= ? AND id != ?"
  ).bind(since, skipOrderId).all();
  for (const o of results) for (const it of parse(o.items, [])) for (const [id, kg] of partsOf(it.id, Number(it.kg) || 0))
    if (at[id] !== undefined && o.created_at >= at[id]) left[id] = Math.round((left[id] - kg) * 100) / 100;
  return left;
}
// স্টক ধরে ওয়েবসাইটে পণ্যটা দেখানো যাবে কি না (কমপক্ষে ১ কেজি / ১ প্যাক)
export const inStock = (p, left, unitKg = PACK_KG[p.id] || 1) =>
  !!p.available && partsOf(p.id, unitKg).every(([id, kg]) => left[id] === null || left[id] === undefined || left[id] >= kg);

// admin: দাম নিজে বসানো যায়, "স্টক শেষ" পণ্যও দেওয়া যায়
export async function buildItems(env, raw, { admin = false, skipOrderId = "" } = {}) {
  const { results: products } = await env.DB.prepare("SELECT id, name, price, available, stock_kg, stock_at FROM products").all();
  const byId = Object.fromEntries(products.map(p => [p.id, p]));
  const items = [], need = {};
  for (const it of Array.isArray(raw) ? raw : []) {
    const p = byId[it?.id];
    const qty = Number(it?.kg);              // কেজি, কম্বোর বেলায় প্যাকের সংখ্যা
    if (!p || !Number.isFinite(qty) || qty <= 0) continue;
    if (items.some(x => x.id === p.id)) return { error: `${p.name} দুইবার আছে` };
    const pack = PACK_KG[p.id];
    if (qty < (admin && !pack ? 0.25 : 1)) return { error: `${p.name} সর্বনিম্ন ১ ${pack ? "প্যাক" : "কেজি"}` };
    const n = pack ? Math.round(qty) : Math.round(qty * 100) / 100;
    const kg = pack ? n * pack : n;
    const max = admin ? 1000 : MAX_KG_PER_ITEM;
    if (kg > max) return { error: `${p.name} একবারে সর্বোচ্চ ${bn(max)} কেজি` };
    if (!admin && !p.available) return { error: `${p.name} এখন স্টকে নেই` };
    let price = p.price;
    if (admin && it.price !== undefined && it.price !== "") {
      price = Math.round(Number(it.price));
      if (!Number.isFinite(price) || price < 0 || price > 100000) return { error: `${p.name} এর সঠিক দাম দিন` };
    }
    for (const [id, k] of partsOf(p.id, kg)) need[id] = (need[id] || 0) + k;
    items.push({ id: p.id, name: p.name, kg, ...(pack ? { packs: n } : {}), price, amount: Math.round(price * n) });
  }
  if (!items.length) return { error: "অন্তত একটি গুড় বেছে নিন" };
  if (!admin) {
    const left = await stockLeft(env, products, skipOrderId);
    for (const [id, k] of Object.entries(need)) if (left[id] !== null && left[id] !== undefined && k > left[id]) {
      return { error: left[id] >= 1 ? `${byId[id].name} এখন মাত্র ${bn(Math.floor(left[id]))} কেজি আছে — পরিমাণ কমিয়ে দিন` : `${byId[id].name} এখন স্টকে নেই` };
    }
  }
  return { items, kg: Math.round(items.reduce((s, i) => s + i.kg, 0) * 100) / 100, subtotal: items.reduce((s, i) => s + i.amount, 0) };
}

// অর্ডার সেভ; অর্ডার নং মিলে গেলে নতুন নং দিয়ে আবার চেষ্টা
export async function insertOrder(env, o) {
  for (let i = 0; ; i++) {
    const id = newOrderId();
    try {
      await env.DB.prepare(
        `INSERT INTO orders (id, created_at, name, phone, area, address, items, kg, subtotal, delivery, discount, total, status, note, source, updated_at, history, customer_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(id, o.now, o.name, o.phone, o.area, o.address, JSON.stringify(o.items), o.kg, o.subtotal, o.delivery, o.discount || 0,
        o.subtotal + o.delivery - (o.discount || 0), o.status || "new", clip(o.note, 500), o.source || "web", o.now,
        JSON.stringify(o.history || [{ s: "new", t: o.now }]), o.customerId ?? null).run();
      return id;
    } catch (e) {
      if (i >= 5 || !/UNIQUE constraint/i.test(String(e && e.message))) throw e;
    }
  }
}
// কাস্টমারকে দেখানোর ইতিহাস — ভেতরের নাম বাদ
export function publicHistory(o) {
  let h = parse(o.history, []);
  if (!h.length) {
    h = [{ s: "new", t: o.created_at }];
    if (o.status !== "new") h.push({ s: o.status, t: o.updated_at || o.created_at });
  }
  return h.map(x => ({ s: x.s, t: x.t }));
}
