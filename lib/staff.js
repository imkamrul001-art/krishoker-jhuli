// অ্যাডমিন লগইন: মালিক (ইউজারনেম admin + ADMIN_PASSWORD) আর মডারেটর (staff টেবিল), কুকিতে সেশন
import { bad } from "./shared.js";
import { checkPass, hashPass, readCookie } from "./customer.js";

const COOKIE = "kj_a", DAYS = 30;
export const PERMS = ["edit", "delete", "products", "customers", "reports"];
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const sha = async s => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const now = () => new Date().toISOString();

function safeEqual(a, b) {
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}
const ownerPass = env => String(env.ADMIN_PASSWORD || "").trim();
export const cleanUser = v => String(v || "").trim().toLowerCase();
export const parsePerms = s => { try { return JSON.parse(s || "[]").filter(p => PERMS.includes(p)); } catch { return []; } };
export const can = (user, perm) => !!user && (user.owner || user.perms.includes(perm));
export const deny = () => bad("এই কাজের অনুমতি আপনার নেই", 403);

// লগইন করা মালিক/মডারেটর (না থাকলে null)
export async function currentStaff(request, env) {
  const tok = readCookie(request, COOKIE);
  if (!tok || tok.length < 20) return null;
  const s = await env.DB.prepare("SELECT staff_id, pv FROM staff_sessions WHERE token_hash = ? AND expires_at > ?").bind(await sha(tok), now()).first();
  if (!s) return null;
  if (s.staff_id === 0) {
    // মালিকের পাসওয়ার্ড বদলালে পুরোনো লগইন বাতিল
    if (!ownerPass(env) || s.pv !== await sha(tok + ownerPass(env))) return null;
    return { id: 0, name: "মালিক", username: "admin", owner: true, perms: PERMS };
  }
  const u = await env.DB.prepare("SELECT id, name, username, perms FROM staff WHERE id = ? AND active = 1").bind(s.staff_id).first();
  return u ? { id: u.id, name: u.name, username: u.username, owner: false, perms: parsePerms(u.perms) } : null;
}

export async function staffLogin(request, env, username, password) {
  if (!ownerPass(env)) return { error: "অ্যাডমিন পাসওয়ার্ড এখনো সেট করা হয়নি (ADMIN_PASSWORD)", status: 503 };
  const user = cleanUser(username), pass = String(password || "").trim();
  if (!user || !pass) return { error: "ইউজারনেম আর পাসওয়ার্ড দিন", status: 400 };
  const key = "adm:" + (request.headers.get("cf-connecting-ip") || "-") + ":" + user.slice(0, 40);
  const f = await env.DB.prepare("SELECT fails, until FROM login_fail WHERE phone = ?").bind(key).first();
  if (f && f.until && f.until > now()) return { error: "অনেকবার ভুল পাসওয়ার্ড — ১৫ মিনিট পরে আবার চেষ্টা করুন", status: 429 };

  let id = null;
  if (user === "admin") { if (safeEqual(pass, ownerPass(env))) id = 0; }
  else {
    const u = await env.DB.prepare("SELECT id, pass_salt, pass_hash FROM staff WHERE username = ? AND active = 1").bind(user).first();
    if (u && await checkPass(pass, u.pass_salt, u.pass_hash)) id = u.id;
  }
  if (id === null) {
    const fails = (f ? f.fails : 0) + 1;
    await env.DB.prepare("INSERT OR REPLACE INTO login_fail (phone, fails, until) VALUES (?, ?, ?)")
      .bind(key, fails >= 5 ? 0 : fails, fails >= 5 ? new Date(Date.now() + 15 * 60e3).toISOString() : "").run();
    return { error: "ইউজারনেম বা পাসওয়ার্ড মেলেনি", status: 401 };
  }
  const tok = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM login_fail WHERE phone = ?").bind(key),
    env.DB.prepare("DELETE FROM staff_sessions WHERE expires_at < ?").bind(now()),
    env.DB.prepare("INSERT INTO staff_sessions (token_hash, staff_id, pv, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
      .bind(await sha(tok), id, id === 0 ? await sha(tok + ownerPass(env)) : "", now(), new Date(Date.now() + DAYS * 864e5).toISOString()),
    env.DB.prepare("UPDATE staff SET last_login = ? WHERE id = ?").bind(now(), id),
  ]);
  return { cookie: `${COOKIE}=${tok}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax` };
}
export async function staffLogout(request, env) {
  const tok = readCookie(request, COOKIE);
  if (tok) await env.DB.prepare("DELETE FROM staff_sessions WHERE token_hash = ?").bind(await sha(tok)).run();
  return `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}
export { hashPass, checkPass };

// কাজের লগ: কে কখন কী করল
export const logStmt = (env, user, action, detail) =>
  env.DB.prepare("INSERT INTO activity (at, who, action, detail) VALUES (?, ?, ?, ?)").bind(now(), user.name, action, String(detail || "").slice(0, 400));
