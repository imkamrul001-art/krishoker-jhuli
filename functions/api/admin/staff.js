// /api/admin/staff — মডারেটর যোগ, অনুমতি, বন্ধ/চালু, পাসওয়ার্ড, মুছে ফেলা (শুধু মালিক)
import { json, bad, clip } from "../../../lib/shared.js";
import { PERMS, cleanUser, parsePerms, hashPass, logStmt } from "../../../lib/staff.js";

const only = f => ctx => ctx.data.user.owner ? f(ctx) : bad("শুধু মালিক এটা করতে পারবেন", 403);
const body = async r => { try { return await r.json(); } catch { return {}; } };
const goodPerms = p => JSON.stringify((Array.isArray(p) ? p : []).filter(x => PERMS.includes(x)));

export const onRequestGet = only(async ({ env }) => {
  const { results } = await env.DB.prepare("SELECT id, username, name, perms, active, created_at, last_login FROM staff ORDER BY id").all();
  return json({ ok: true, staff: results.map(s => ({ ...s, perms: parsePerms(s.perms) })) });
});
export const onRequestPost = only(async ({ request, env, data }) => {
  const b = await body(request);
  const name = clip(b.name, 60), username = cleanUser(b.username), pass = String(b.password || "").trim();
  if (!name) return bad("নাম লিখুন");
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) return bad("ইউজারনেম ৩–৩০ অক্ষরের ইংরেজি ছোট হাতের অক্ষর বা সংখ্যা দিন");
  if (username === "admin") return bad("admin নামটা মালিকের জন্য — অন্য ইউজারনেম দিন");
  if (pass.length < 8) return bad("পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের দিন");
  if (await env.DB.prepare("SELECT id FROM staff WHERE username = ?").bind(username).first()) return bad("এই ইউজারনেম আগেই আছে", 409);
  const { salt, hash } = await hashPass(pass);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO staff (username, name, perms, pass_salt, pass_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(username, name, goodPerms(b.perms), salt, hash, new Date().toISOString()),
    logStmt(env, data.user, "মডারেটর যোগ", `${name} (${username})`),
  ]);
  return json({ ok: true });
});
export const onRequestPatch = only(async ({ request, env, data }) => {
  const b = await body(request);
  const u = await env.DB.prepare("SELECT * FROM staff WHERE id = ?").bind(Number(b.id) || 0).first();
  if (!u) return bad("মডারেটর পাওয়া যায়নি", 404);
  const name = b.name !== undefined ? clip(b.name, 60) : u.name;
  if (!name) return bad("নাম লিখুন");
  const active = b.active !== undefined ? (b.active ? 1 : 0) : u.active;
  let { pass_salt: salt, pass_hash: hash } = u;
  const pass = String(b.password || "").trim();
  if (pass) {
    if (pass.length < 8) return bad("পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের দিন");
    ({ salt, hash } = await hashPass(pass));
  }
  const st = [
    env.DB.prepare("UPDATE staff SET name = ?, perms = ?, active = ?, pass_salt = ?, pass_hash = ? WHERE id = ?").bind(name, b.perms !== undefined ? goodPerms(b.perms) : u.perms, active, salt, hash, u.id),
    logStmt(env, data.user, "মডারেটর বদল", `${name}${active !== u.active ? (active ? " — চালু" : " — বন্ধ") : ""}${pass ? " — নতুন পাসওয়ার্ড" : ""}`),
  ];
  if (pass || !active) st.push(env.DB.prepare("DELETE FROM staff_sessions WHERE staff_id = ?").bind(u.id));
  await env.DB.batch(st);
  return json({ ok: true });
});
export const onRequestDelete = only(async ({ request, env, data }) => {
  const b = await body(request);
  const u = await env.DB.prepare("SELECT id, name, username FROM staff WHERE id = ?").bind(Number(b.id) || 0).first();
  if (!u) return bad("মডারেটর পাওয়া যায়নি", 404);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM staff WHERE id = ?").bind(u.id),
    env.DB.prepare("DELETE FROM staff_sessions WHERE staff_id = ?").bind(u.id),
    logStmt(env, data.user, "মডারেটর বাদ", `${u.name} (${u.username})`),
  ]);
  return json({ ok: true });
});
