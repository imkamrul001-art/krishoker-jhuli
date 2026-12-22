// /admin পেজ — লগইন না থাকলে লগইন ফর্ম দেখায়
import { ensureCatalog } from "../../lib/shared.js";
import { currentStaff } from "../../lib/staff.js";

const LOGIN = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>লগইন — কৃষকের ঝুলি অ্যাডমিন</title><link rel="icon" href="/images/logo-sm.png">
<link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;600;700&display=swap" rel="stylesheet">
<style>*{box-sizing:border-box;margin:0}body{min-height:100vh;display:grid;place-items:center;padding:20px;background:#1f1812;font-family:"Hind Siliguri",system-ui,sans-serif;color:#1c1917}form{width:100%;max-width:360px;background:#fff;border-radius:16px;padding:28px 24px}img{width:64px;height:64px;border-radius:50%;display:block;margin:0 auto 10px}h1{font-size:21px;text-align:center;margin-bottom:18px}label{display:block;font-size:14px;font-weight:600;margin:12px 0 4px}input{width:100%;height:46px;border:1px solid #d9d0c4;border-radius:10px;padding:0 12px;font:inherit;font-size:16px}input:focus{outline:2px solid #8a4b1c;border-color:#8a4b1c}button{width:100%;height:48px;margin-top:20px;border:0;border-radius:10px;background:#8a4b1c;color:#fff;font:inherit;font-weight:700;font-size:16px;cursor:pointer}button:disabled{opacity:.6}#e{color:#b91c1c;font-size:14px;margin-top:12px;min-height:20px}</style></head>
<body><form id="f"><img src="/images/logo-sm.png" alt=""><h1>অ্যাডমিন লগইন</h1>
<label for="u">ইউজারনেম</label><input id="u" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus>
<label for="p">পাসওয়ার্ড</label><input id="p" name="password" type="password" autocomplete="current-password" required>
<p id="e" role="alert"></p><button>লগইন করুন</button></form>
<script>f.onsubmit=async ev=>{ev.preventDefault();const b=f.querySelector("button"),e=document.getElementById("e");b.disabled=true;e.textContent="";
try{const r=await fetch("/api/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({username:u.value,password:p.value})});const j=await r.json();if(j.ok){location.reload();return}e.textContent=j.error||"লগইন হয়নি"}catch(_){e.textContent="ইন্টারনেট সংযোগ দেখুন, আবার চেষ্টা করুন"}b.disabled=false}</script></body></html>`;

export async function onRequest(context) {
  await ensureCatalog(context.env);
  if (!await currentStaff(context.request, context.env)) {
    return new Response(LOGIN, { status: 401, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "x-frame-options": "DENY" } });
  }
  const res = await context.next();
  const out = new Response(res.body, res);
  out.headers.set("cache-control", "no-store");
  out.headers.set("x-robots-tag", "noindex");
  return out;
}
