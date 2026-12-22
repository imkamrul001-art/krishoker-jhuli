// GET /api/track?id=KJ1220-1234&phone=017XXXXXXXX — কাস্টমার নিজের অর্ডারের অবস্থা দেখবে
// অর্ডার নং আর মোবাইল নম্বর দুটোই মিলতে হবে; নাম-ঠিকানা ফেরত দেওয়া হয় না
import { json, bad, cleanPhone, validPhone, clip, ensureCatalog } from "../../lib/shared.js";
import { publicHistory } from "../../lib/orders.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const en = s => String(s || "").replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d));
  const id = clip(en(url.searchParams.get("id")), 30).toUpperCase().replace(/\s+/g, "");
  const phone = cleanPhone(url.searchParams.get("phone"));
  if (!id) return bad("অর্ডার নং লিখুন");
  if (!validPhone(phone)) return bad("সঠিক মোবাইল নম্বর দিন");

  await ensureCatalog(env);
  const o = await env.DB.prepare(
    "SELECT id, created_at, updated_at, phone, area, items, kg, subtotal, delivery, total, status, courier, history, discount FROM orders WHERE id = ? AND deleted_at IS NULL"
  ).bind(id).first();
  if (!o || o.phone !== phone) return bad("অর্ডার পাওয়া যায়নি — অর্ডার নং আর মোবাইল নম্বর মিলিয়ে দেখুন", 404);

  let items = []; try { items = JSON.parse(o.items || "[]"); } catch {}
  return json({
    ok: true,
    order: {
      id: o.id, created_at: o.created_at, status: o.status, area: o.area, courier: o.courier || "",
      kg: o.kg, subtotal: o.subtotal, delivery: o.delivery, discount: o.discount || 0, total: o.total, history: publicHistory(o),
      items: items.map(i => ({ name: i.name, kg: i.kg, packs: i.packs, amount: i.amount })),
    },
  });
}
