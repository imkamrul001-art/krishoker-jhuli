// POST /api/admin/login {username, password} — লগইন · DELETE — লগআউট
import { json, bad } from "../../../lib/shared.js";
import { withCookie } from "../../../lib/customer.js";
import { staffLogin, staffLogout } from "../../../lib/staff.js";

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return bad("ভুল অনুরোধ"); }
  const r = await staffLogin(request, env, b.username, b.password);
  return r.error ? bad(r.error, r.status) : withCookie(json({ ok: true }), r.cookie);
}
export async function onRequestDelete({ request, env }) {
  return withCookie(json({ ok: true }), await staffLogout(request, env));
}
