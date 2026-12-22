// GET /api/admin/me — কে লগইন আছে · PATCH {oldPassword, newPassword} — মডারেটরের নিজের পাসওয়ার্ড বদল
import { json, bad } from "../../../lib/shared.js";
import { hashPass, checkPass } from "../../../lib/staff.js";

export const onRequestGet = ({ data }) => json({ ok: true, user: data.user });
export async function onRequestPatch({ request, env, data }) {
  if (data.user.owner) return bad("মালিকের পাসওয়ার্ড Cloudflare থেকে বদলাতে হয়");
  let b; try { b = await request.json(); } catch { return bad("ভুল অনুরোধ"); }
  const u = await env.DB.prepare("SELECT * FROM staff WHERE id = ?").bind(data.user.id).first();
  if (!await checkPass(String(b.oldPassword || "").trim(), u.pass_salt, u.pass_hash)) return bad("আগের পাসওয়ার্ড মেলেনি");
  const np = String(b.newPassword || "").trim();
  if (np.length < 8) return bad("নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের দিন");
  const { salt, hash } = await hashPass(np);
  await env.DB.batch([
    env.DB.prepare("UPDATE staff SET pass_salt = ?, pass_hash = ? WHERE id = ?").bind(salt, hash, u.id),
    env.DB.prepare("DELETE FROM staff_sessions WHERE staff_id = ?").bind(u.id),
  ]);
  return json({ ok: true });
}
