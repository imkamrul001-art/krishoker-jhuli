// কাস্টমার অ্যাকাউন্ট: মোবাইল নম্বর + পাসওয়ার্ড, কুকিতে সেশন
import { json } from "./shared.js";

const ITER = 20000;               // PBKDF2 — Workers এর CPU সীমার মধ্যে থাকে
const COOKIE = "kj_s";
const SESSION_DAYS = 120;
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const randHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));

export async function hashPass(pass, salt = randHex(16)) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: ITER }, key, 256);
  return { salt, hash: hex(bits) };
}
export async function checkPass(pass, salt, hash) {
  const h = (await hashPass(pass, salt)).hash;
  let d = h.length ^ hash.length;
  for (let i = 0; i < h.length; i++) d |= h.charCodeAt(i) ^ (hash.charCodeAt(i) || 0);
  return d === 0;
}
const sha = async s => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));

export function readCookie(request, name = COOKIE) {
  const m = (request.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? decodeURIComponent(m[1]) : "";
}

// লগইন করা কাস্টমার (না থাকলে null)
export async function currentCustomer(request, env) {
  const tok = readCookie(request);
  if (!tok || tok.length < 20) return null;
  const row = await env.DB.prepare(
    "SELECT c.* FROM sessions s JOIN customers c ON c.id = s.customer_id WHERE s.token_hash = ? AND s.expires_at > ?"
  ).bind(await sha(tok), new Date().toISOString()).first();
  return row || null;
}

export async function startSession(env, customerId) {
  const tok = randHex(32);
  const exp = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await env.DB.prepare("INSERT INTO sessions (token_hash, customer_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .bind(await sha(tok), customerId, new Date().toISOString(), exp).run();
  // পুরোনো মেয়াদোত্তীর্ণ সেশন পরিষ্কার
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(new Date().toISOString()).run();
  return tok;
}
export const sessionCookie = tok =>
  `${COOKIE}=${tok}; Path=/; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`;
export const clearCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

export async function endSession(request, env) {
  const tok = readCookie(request);
  if (tok) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha(tok)).run();
}

export function withCookie(res, cookie) {
  const r = new Response(res.body, res);
  r.headers.append("set-cookie", cookie);
  return r;
}

// ভুল পাসওয়ার্ড বারবার দিলে কিছুক্ষণ আটকে রাখা
export async function tooManyFails(env, phone) {
  const r = await env.DB.prepare("SELECT fails, until FROM login_fail WHERE phone = ?").bind(phone).first();
  return !!(r && r.until && r.until > new Date().toISOString());
}
export async function noteFail(env, phone) {
  const r = await env.DB.prepare("SELECT fails FROM login_fail WHERE phone = ?").bind(phone).first();
  const fails = (r ? r.fails : 0) + 1;
  const until = fails >= 5 ? new Date(Date.now() + 15 * 60e3).toISOString() : "";
  await env.DB.prepare("INSERT OR REPLACE INTO login_fail (phone, fails, until) VALUES (?, ?, ?)").bind(phone, fails >= 5 ? 0 : fails, until).run();
}
export const clearFails = (env, phone) => env.DB.prepare("DELETE FROM login_fail WHERE phone = ?").bind(phone).run();

export const publicCustomer = c => c && ({ id: c.id, name: c.name, phone: c.phone, address: c.address || "", area: c.area || "" });

export function okWithSession(data, tok) {
  return withCookie(json(data), sessionCookie(tok));
}
