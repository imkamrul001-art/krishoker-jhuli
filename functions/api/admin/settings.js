// GET /api/admin/settings · PUT {areas, notice, closed} — ডেলিভারি চার্জ, ওয়েবসাইটের নোটিশ, অর্ডার বন্ধ/চালু
import { json, bad, clip, AREAS, getSettings } from "../../../lib/shared.js";
import { can, deny, logStmt } from "../../../lib/staff.js";

export const onRequestGet = async ({ env }) => json({ ok: true, settings: await getSettings(env) });
export async function onRequestPut({ request, env, data }) {
  if (!can(data.user, "products")) return deny();
  let b; try { b = await request.json(); } catch { return bad("ভুল অনুরোধ"); }
  const areas = {};
  for (const k of Object.keys(AREAS)) {
    const a = b.areas && b.areas[k], n = v => (v === "" || v === null ? NaN : Math.round(Number(v)));
    const tiers = a && Array.isArray(a.tiers) ? a.tiers.map(n) : [], extra = a ? n(a.extra) : NaN;
    if (tiers.length !== 5 || ![...tiers, extra].every(x => Number.isFinite(x) && x >= 0 && x <= 5000)) return bad(`${AREAS[k].name} এর সব ঘরে সঠিক চার্জ দিন`);
    areas[k] = { tiers, extra };
  }
  const put = (k, v) => env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").bind(k, JSON.stringify(v));
  await env.DB.batch([
    put("areas", areas), put("notice", clip(b.notice, 200)), put("closed", !!b.closed),
    logStmt(env, data.user, "ওয়েবসাইট সেটিংস", b.closed ? "অর্ডার নেওয়া বন্ধ" : "সেভ"),
  ]);
  return json({ ok: true, settings: await getSettings(env) });
}
