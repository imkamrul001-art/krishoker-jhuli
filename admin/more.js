// অ্যাডমিন প্যানেলের বাড়তি অংশ: পপআপ, অর্ডার ফর্ম, ট্র্যাশ, একসাথে কাজ, রিপোর্ট, খরচ, টিম, সেটিংস
// (index.html এর $, api, toast, esc, bn, tk, orders ইত্যাদি এখানে ব্যবহার হয়)
const can = p => ME.owner || ME.perms.includes(p);
const PERM_TXT = {
  edit: ["অর্ডার এডিট ও নতুন অর্ডার", "ঠিকানা, পণ্য, দাম বদলানো আর ফোনের অর্ডার তোলা"],
  delete: ["অর্ডার ডিলিট", "ট্র্যাশে পাঠানো ও ফেরত আনা"],
  products: ["ওয়েবসাইট: দাম, স্টক ও সেটিংস", "পণ্যের দাম, স্টক, ডেলিভারি চার্জ, নোটিশ"],
  customers: ["কাস্টমার", "অ্যাকাউন্টের তালিকা ও নতুন পিন"],
  reports: ["হিসাব ও খরচ", "বিক্রি, লাভ আর খরচের হিসাব"],
};
const SRC = { web: "ওয়েবসাইট", phone: "ফোন", whatsapp: "হোয়াটসঅ্যাপ", messenger: "মেসেঞ্জার", shop: "সরাসরি" };
const AREA_KEYS = { "রাজশাহী শহর": "raj", "ঢাকা": "dhaka", "অন্যান্য জেলা": "other" };
const send = (path, method, body) => api(path, { method, body: JSON.stringify(body) });
const enNum = s => String(s ?? "").replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d));

// ---------- পপআপ ----------
function dlg(title, html, wide) {
  const d = $("dlg");
  $("dlgT").textContent = title; $("dlgB").innerHTML = html; d.classList.toggle("wide", !!wide);
  if (!d.open) d.showModal();
  $("dlgB").scrollTop = 0;
  return $("dlgB");
}
const closeDlg = () => $("dlg").open && $("dlg").close();
$("dlgX").onclick = closeDlg;
function ask(title, text, yes) {
  return new Promise(res => {
    const b = dlg(title, `<p>${esc(text)}</p><div class="dfoot"><button class="btn" data-no>না</button><button class="btn danger" data-yes>${esc(yes)}</button></div>`);
    let ans = false;
    b.querySelector("[data-no]").onclick = closeDlg;
    b.querySelector("[data-yes]").onclick = () => { ans = true; closeDlg(); };
    $("dlg").addEventListener("close", () => res(ans), { once: true });
  });
}
// ফর্ম সেভ: বাটন আটকানো, ভুল হলে ফর্মের ভেতরেই দেখানো
function onSave(form, fn) {
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const b = form.querySelector("button[type=submit]"), er = form.querySelector(".ferr");
    b.disabled = true; if (er) er.textContent = "";
    try { await fn(); } catch (x) { if (er) { er.textContent = x.message; er.scrollIntoView({ block: "nearest" }); } else toast(x.message, true); }
    b.disabled = false;
  });
}

// ---------- অর্ডার ফর্ম (নতুন / এডিট) ----------
async function orderForm(o) {
  let products, settings;
  try { [{ products }, { settings }] = await Promise.all([api("products"), api("settings")]); } catch (e) { toast(e.message, true); return; }
  const has = Object.fromEntries((o ? o.items : []).map(i => [i.id, i]));
  const b = dlg(o ? `অর্ডার এডিট — ${o.id}` : "নতুন অর্ডার তুলুন", `
    <form id="of" autocomplete="off" novalidate>
      <div class="f2">
        <label>নাম<input name="name" value="${esc(o?.name)}"></label>
        <label>মোবাইল<input name="phone" inputmode="tel" value="${esc(o?.phone)}" placeholder="01XXXXXXXXX"></label>
        <label>এলাকা<select name="area"><option value="">বেছে নিন</option>${Object.entries(AREA_KEYS).map(([n, k]) => `<option value="${k}" ${o?.area === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <label>কোথা থেকে এলো<select name="source">${Object.entries(SRC).filter(([k]) => o || k !== "web").map(([k, n]) => `<option value="${k}" ${(o?.source || "phone") === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      </div>
      <label>পূর্ণ ঠিকানা<textarea name="address" rows="2">${esc(o?.address)}</textarea></label>
      <div class="oitems">${products.map(p => { const i = has[p.id]; return `
        <div class="oi" data-id="${esc(p.id)}" data-pack="${PACK[p.id] || ""}"><b>${esc(p.name)}<small>${PACK[p.id] ? `প্যাক (${bn(PACK[p.id])} কেজি)` : "কেজি"}${p.live ? "" : " · স্টক শেষ"}</small></b>
          <label>পরিমাণ<input type="number" inputmode="decimal" min="0" step="${PACK[p.id] ? 1 : 0.25}" data-q value="${i ? (i.packs || i.kg) : ""}" placeholder="0"></label>
          <label>দাম ৳<input type="number" inputmode="numeric" min="0" data-p value="${i ? i.price : p.price}"></label></div>`; }).join("")}</div>
      <div class="f2">
        <label>ডেলিভারি চার্জ ৳<input name="delivery" type="number" min="0" inputmode="numeric" value="${o ? o.delivery : ""}" placeholder="নিজে হিসাব হবে"></label>
        <label>ছাড় ৳<input name="discount" type="number" min="0" inputmode="numeric" value="${o?.discount || ""}" placeholder="0"></label>
      </div>
      <label>নোট (কাস্টমার দেখবে না)<input name="note" value="${esc(o?.note)}"></label>
      <div class="osum" id="osum"></div>
      <p class="ferr" role="alert"></p>
      <div class="dfoot"><button type="button" class="btn" data-no>বাতিল</button><button type="submit" class="btn primary">${o ? "সেভ করুন" : "অর্ডার তুলুন"}</button></div>
    </form>`, true);
  const f = b.querySelector("#of");
  const picked = () => [...f.querySelectorAll(".oi")].map(r => ({ id: r.dataset.id, pack: +r.dataset.pack || 0, kg: Number(r.querySelector("[data-q]").value) || 0, price: r.querySelector("[data-p]").value })).filter(x => x.kg > 0);
  const fee = kg => { const a = settings.areas[f.area.value]; if (!a || !kg) return 0; const i = [1, 1.5, 2, 2.5, 3].findIndex(s => kg <= s); return i > -1 ? a.tiers[i] : a.tiers[4] + a.extra * Math.ceil(kg - 3); };
  const calc = () => {
    const it = picked(), kg = it.reduce((s, x) => s + x.kg * (x.pack || 1), 0), sub = it.reduce((s, x) => s + Math.round(x.price * x.kg), 0);
    const auto = fee(kg); f.delivery.placeholder = auto ? "নিজে হিসাব: " + auto : "নিজে হিসাব হবে";
    const del = f.delivery.value === "" ? auto : Number(f.delivery.value), dis = Number(f.discount.value) || 0;
    f.querySelectorAll(".oi").forEach(r => r.classList.toggle("on", Number(r.querySelector("[data-q]").value) > 0));
    $("osum").innerHTML = `<span>${bn(kg)} কেজি · পণ্য ${tk(sub)} + ডেলিভারি ${tk(del)}${dis ? ` − ছাড় ${tk(dis)}` : ""}</span><b>${tk(sub + del - dis)}</b>`;
  };
  // এডিটে পণ্য বা এলাকা বদলালে ডেলিভারি চার্জ আবার নিজে হিসাব হবে
  let feeTouched = false;
  f.delivery.addEventListener("input", () => feeTouched = true);
  f.addEventListener("input", e => { if (o && !feeTouched && (e.target.matches("[data-q]") || e.target.name === "area")) f.delivery.value = ""; calc(); });
  f.querySelector("[data-no]").onclick = closeDlg;
  onSave(f, async () => {
    const items = picked().map(({ id, kg, price }) => ({ id, kg, price }));
    const r = await send("orders", o ? "PUT" : "POST", { id: o?.id, name: f.name.value, phone: f.phone.value, area: f.area.value, source: f.source.value, address: f.address.value, items, delivery: f.delivery.value, discount: f.discount.value, note: f.note.value });
    closeDlg(); toast(o ? "অর্ডার সেভ হয়েছে ✓" : `অর্ডার উঠেছে: ${r.order.id} ✓`);
    if (seen) seen.add(r.order.id);
    await loadOrders();
  });
  calc();
}

// ---------- ডিলিট, ট্র্যাশ, একসাথে অনেক অর্ডার ----------
let trashMode = false;
const picks = new Set();
// সার্ভার একবারে ২০টা নেয়, তাই ভাগ করে পাঠানো
async function inBatches(ids, fn) { for (let i = 0; i < ids.length; i += 20) await fn(ids.slice(i, i + 20)); }
async function trashOrders(ids) {
  if (!await ask("অর্ডার ডিলিট", `${ids.length === 1 ? ids[0] : bn(ids.length) + "টি"} অর্ডার ট্র্যাশে যাবে। হিসাব আর কাস্টমারের ট্র্যাকিং পেজ থেকেও সরে যাবে। পরে ট্র্যাশ থেকে ফেরত আনা যাবে।`, "ডিলিট করুন")) return;
  try { await inBatches(ids, x => send("orders", "DELETE", { ids: x })); toast(`${bn(ids.length)}টি অর্ডার ট্র্যাশে গেছে`); } catch (e) { toast(e.message, true); }
  picks.clear(); loadOrders();
}
async function restoreOrders(ids) {
  try { await inBatches(ids, x => send("orders", "PATCH", { ids: x, restore: true })); toast("অর্ডার ফেরত এসেছে ✓"); } catch (e) { toast(e.message, true); }
  picks.clear(); loadOrders();
}
async function purgeOrders(ids) {
  if (!await ask("চিরতরে মুছবেন?", `${ids.length === 1 ? ids[0] : bn(ids.length) + "টি"} অর্ডার একদম মুছে যাবে। এটা আর কোনোভাবেই ফেরত আনা যাবে না।`, "চিরতরে মুছুন")) return;
  try { await inBatches(ids, x => send("orders", "DELETE", { ids: x, forever: true })); toast("চিরতরে মুছে গেছে"); } catch (e) { toast(e.message, true); }
  picks.clear(); loadOrders();
}
function paintBulk() {
  for (const id of [...picks]) if (!orders.some(o => o.id === id)) picks.delete(id);
  $("bulk").hidden = !picks.size; if (!picks.size) return;
  $("bulk").innerHTML = `<b>${bn(picks.size)}টি বাছাই</b>` + (trashMode
    ? `<button class="btn" data-b="restore">↩ ফেরত আনুন</button>${ME.owner ? `<button class="btn danger" data-b="purge">চিরতরে মুছুন</button>` : ""}`
    : `<select class="btn" data-bs aria-label="বাছাই করা অর্ডারের স্ট্যাটাস"><option value="">স্ট্যাটাস বদলান…</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
       <button class="btn" data-b="print">🖨 লেবেল</button>${can("delete") ? `<button class="btn danger" data-b="trash">ডিলিট</button>` : ""}`)
    + `<button class="btn" data-b="clear">✕</button>`;
}
$("bulk").addEventListener("click", e => {
  const k = e.target.closest("[data-b]")?.dataset.b, ids = [...picks]; if (!k) return;
  if (k === "clear") { picks.clear(); renderOrders(); }
  if (k === "trash") trashOrders(ids);
  if (k === "restore") restoreOrders(ids);
  if (k === "purge") purgeOrders(ids);
  if (k === "print") printLabels(orders.filter(o => picks.has(o.id)));
});
$("bulk").addEventListener("change", async e => {
  const st = e.target.value; if (!e.target.matches("[data-bs]") || !st) return;
  const ids = [...picks];
  if (!await ask("স্ট্যাটাস বদল", `${bn(ids.length)}টি অর্ডারের স্ট্যাটাস "${STATUS[st]}" হবে। কাস্টমারের ট্র্যাকিং পেজেও বদলে যাবে।`, "হ্যাঁ, বদলান")) { paintBulk(); return; }
  try { await inBatches(ids, x => send("orders", "PATCH", { ids: x, status: st })); toast("স্ট্যাটাস বদলেছে ✓"); picks.clear(); } catch (x) { toast(x.message, true); }
  loadOrders();
});
$("list").addEventListener("change", e => {
  const c = e.target.closest("[data-pick]"); if (!c) return;
  c.checked ? picks.add(c.value) : picks.delete(c.value); paintBulk();
});
$("list").addEventListener("click", e => {
  const id = e.target.closest(".orow")?.dataset.id, o = orders.find(x => x.id === id); if (!o) return;
  if (e.target.closest("[data-edit]")) orderForm(o);
  if (e.target.closest("[data-del]")) trashOrders([id]);
  if (e.target.closest("[data-restore]")) restoreOrders([id]);
  if (e.target.closest("[data-purge]")) purgeOrders([id]);
});
$("newOrder").onclick = () => orderForm();
$("trashBtn").onclick = () => { trashMode = !trashMode; picks.clear(); filter = "all"; $("trashBtn").classList.toggle("on", trashMode); $("trashTxt").textContent = trashMode ? "← অর্ডারে ফিরুন" : "ট্র্যাশ"; loadOrders(); };

// একই নম্বরের আগের অর্ডার — ভুয়া/ফেরত অর্ডার ধরতে
function phoneInfo(o) {
  const all = orders.filter(x => x.phone === o.phone && x.id !== o.id); if (!all.length || trashMode) return "";
  const bad = all.filter(x => x.status === "cancelled").length;
  return `<span class="ptag ${bad ? "warn" : ""}" title="একই মোবাইল নম্বরের অন্য অর্ডার">আরও ${bn(all.length)}টি অর্ডার${bad ? `, ${bn(bad)}টি বাতিল` : ""}</span>`;
}

// ---------- রিপোর্ট ও খরচ ----------
const dhaka = (off = 0) => new Date(Date.now() + 6 * 3600e3 - off * 864e5).toISOString().slice(0, 10);
const RANGES = { today: ["আজ", () => [dhaka(), dhaka()]], d7: ["৭ দিন", () => [dhaka(6), dhaka()]], d30: ["৩০ দিন", () => [dhaka(29), dhaka()]], month: ["এই মাস", () => [dhaka().slice(0, 8) + "01", dhaka()]], all: ["শুরু থেকে", () => ["2026-01-01", dhaka()]] };
let range = "month", rFrom, rTo;
[rFrom, rTo] = RANGES.month[1]();
function rangeBar() {
  $("rbar").innerHTML = Object.entries(RANGES).map(([k, [n]]) => `<button data-r="${k}" class="${range === k ? "on" : ""}">${n}</button>`).join("");
  $("rFrom").value = rFrom; $("rTo").value = rTo;
}
$("rbar").onclick = e => { const k = e.target.closest("[data-r]")?.dataset.r; if (!k) return; range = k; [rFrom, rTo] = RANGES[k][1](); loadStats(); };
$("rFrom").onchange = $("rTo").onchange = () => { if (!$("rFrom").value || !$("rTo").value) return; range = ""; rFrom = $("rFrom").value; rTo = $("rTo").value; if (rFrom > rTo) [rFrom, rTo] = [rTo, rFrom]; loadStats(); };

const kpi = (t, v, s, ic, c = "") => `<div class="kpi"><div class="top">${t}<span class="ic ${c}">${icon(ic)}</span></div><div class="val">${v}</div><div class="sub">${s}</div></div>`;
const bars = (rows, val) => { const m = Math.max(1, ...rows.map(r => r[1])); return rows.length ? rows.map(([n, v]) => `<div class="hbar"><span>${esc(n)}</span><div class="track"><div class="fill" style="width:${Math.max(3, v / m * 100)}%"></div></div><span class="v">${val(v)}</span></div>`).join("") : `<p class="muted">এই সময়ে কিছু নেই</p>`; };
async function loadStats() {
  rangeBar();
  try {
    const [d, { expenses: ex }] = await Promise.all([api(`stats?from=${rFrom}&to=${rTo}`), api(`expenses?from=${rFrom}&to=${rTo}`)]);
    const r = d.report, total = r.orders || 1;
    $("kpis2").innerHTML = kpi("মোট অর্ডার", bn(r.orders), `বাতিল ${bn(d.status.cancelled || 0)}টি`, "cart")
      + kpi("বিক্রি (ডেলিভারি সম্পন্ন)", tk(r.sales), `${bn(r.delivered)}টি অর্ডার`, "cash", "ok")
      + kpi("খরচ", tk(r.expense), "নিচে লেখা খরচ", "tag", "new")
      + kpi(r.profit < 0 ? "ক্ষতি" : "লাভ", tk(Math.abs(r.profit)), "গুড়ের দাম − খরচ", "chart", r.profit < 0 ? "new" : "ok");
    dayChart(d.days, rFrom, rTo);
    $("allCount").textContent = `মোট ${bn(r.orders)}টি`;
    $("statusBox").innerHTML = r.orders ? `
      <div class="stack">${Object.keys(STATUS).filter(k => d.status[k]).map(k => `<i class="st-${k}" style="flex:${d.status[k]};--c:var(--s-${k})"></i>`).join("")}</div>
      <div class="legend">${Object.entries(STATUS).map(([k, v]) => `<span class="pill st-${k}">${v} · ${bn(d.status[k] || 0)}</span>`).join("")}</div>
      <p class="muted" style="margin-top:12px">${bn(Math.round((d.status.delivered || 0) / total * 100))}% ডেলিভারি সম্পন্ন, ${bn(Math.round((d.status.cancelled || 0) / total * 100))}% বাতিল</p>` : `<p class="muted">এই সময়ে কোনো অর্ডার নেই</p>`;
    $("byProduct").innerHTML = bars(Object.entries(d.products).map(([n, p]) => [n, Math.round(p.kg * 100) / 100]).sort((a, b) => b[1] - a[1]), v => bn(v) + " কেজি");
    $("byArea").innerHTML = bars(Object.entries(d.areas).map(([n, a]) => [n, a.orders]).sort((a, b) => b[1] - a[1]), v => bn(v) + "টি") + `<h3 class="subh">কোথা থেকে অর্ডার</h3>` + bars(Object.entries(d.sources).map(([n, v]) => [SRC[n] || n, v]).sort((a, b) => b[1] - a[1]), v => bn(v) + "টি");
    $("summary").innerHTML = [["গুড় বিক্রি (ছাড় বাদে)", tk(r.goods)], ["ডেলিভারি চার্জ তোলা", tk(r.delivery)], ["ছাড় দেওয়া", tk(r.discount)], ["মোট খরচ", tk(r.expense)], ["গড় অর্ডার মূল্য", tk(r.active ? r.booked / r.active : 0)], ["মোট অর্ডার হওয়া গুড়", bn(Math.round(r.kg * 100) / 100) + " কেজি"]].map(([a, b]) => `<div class="sumrow"><span>${a}</span><b>${b}</b></div>`).join("");
    $("exList").innerHTML = ex.length ? ex.map(x => `<div class="exrow" data-ex="${x.id}"><div><b>${esc(x.kind)}</b><small>${fmtDate(x.day + "T06:00:00Z")}${x.note ? " · " + esc(x.note) : ""} · ${esc(x.who)}</small></div><b>${tk(x.amount)}</b><button class="icon-btn" data-exdel aria-label="খরচ মুছুন" title="মুছুন">${icon("trash")}</button></div>`).join("") : `<p class="muted">এই সময়ে কোনো খরচ লেখা নেই</p>`;
  } catch (e) { toast(e.message, true); }
}
$("exForm").day.value = dhaka();
onSave($("exForm"), async () => {
  const f = $("exForm");
  await send("expenses", "POST", { day: f.day.value, kind: f.kind.value, amount: f.amount.value, note: f.note.value });
  f.amount.value = f.note.value = ""; toast("খরচ লেখা হয়েছে ✓"); loadStats();
});
$("exList").addEventListener("click", async e => {
  if (!e.target.closest("[data-exdel]")) return;
  const id = e.target.closest("[data-ex]").dataset.ex;
  if (!await ask("খরচ মুছবেন?", "এই খরচটা হিসাব থেকে একেবারে মুছে যাবে।", "মুছুন")) return;
  try { await send("expenses", "DELETE", { id }); toast("মুছে গেছে"); loadStats(); } catch (x) { toast(x.message, true); }
});

// ---------- টিম ----------
const permBoxes = p => Object.entries(PERM_TXT).map(([k, [t, s]]) => `<label class="perm"><input type="checkbox" name="perm" value="${k}" ${p.includes(k) ? "checked" : ""}><span><b>${t}</b><small>${s}</small></span></label>`).join("");
let staff = [];
async function loadTeam() {
  try {
    const [s, a] = await Promise.all([api("staff"), api("activity")]); staff = s.staff;
    $("teamList").innerHTML = staff.length ? staff.map(u => `
      <div class="crow" data-sid="${u.id}"><div><b>${esc(u.name)}</b> <span class="stock ${u.active ? "in" : "out"}">${u.active ? "চালু" : "বন্ধ"}</span><small>ইউজারনেম: ${esc(u.username)} · ${u.last_login ? "শেষ লগইন " + fmtDate(u.last_login) + " " + fmtTime(u.last_login) : "এখনো লগইন করেনি"}</small>
        <small>অর্ডার দেখা ও স্ট্যাটাস${u.perms.map(p => ", " + PERM_TXT[p][0]).join("")}</small></div>
        <div class="cact"><button data-sedit>✏️ এডিট</button><button data-stog>${u.active ? "⏸ বন্ধ করুন" : "▶ চালু করুন"}</button><button data-sdel>🗑 বাদ দিন</button></div></div>`).join("") : `<div class="empty"><b>এখনো কোনো মডারেটর নেই</b>উপরের বাটন দিয়ে যোগ করুন</div>`;
    $("logList").innerHTML = a.activity.length ? a.activity.map(x => `<div class="logrow"><small>${fmtDate(x.at)} ${fmtTime(x.at)}</small><b>${esc(x.who)}</b><span>${esc(x.action)}${x.detail ? ` — ${esc(x.detail)}` : ""}</span></div>`).join("") : `<p class="muted">এখনো কিছু নেই</p>`;
  } catch (e) { toast(e.message, true); }
}
function staffForm(u) {
  const b = dlg(u ? "মডারেটর এডিট" : "মডারেটর যোগ করুন", `
    <form id="sf" autocomplete="off" novalidate>
      <label>নাম<input name="name" value="${esc(u?.name)}"></label>
      <label>ইউজারনেম (ইংরেজিতে)<input name="username" value="${esc(u?.username)}" autocapitalize="none" spellcheck="false" ${u ? "disabled" : ""}></label>
      <label>${u ? "নতুন পাসওয়ার্ড (না বদলালে খালি রাখুন)" : "পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)"}<input name="password" autocomplete="new-password"></label>
      <p class="fh">কী কী করতে পারবে</p>
      <label class="perm"><input type="checkbox" checked disabled><span><b>অর্ডার দেখা ও স্ট্যাটাস বদল</b><small>সবাই পারবে; কুরিয়ার নং ও নোটও</small></span></label>
      ${permBoxes(u ? u.perms : ["edit"])}
      <p class="ferr" role="alert"></p>
      <div class="dfoot"><button type="button" class="btn" data-no>বাতিল</button><button type="submit" class="btn primary">সেভ করুন</button></div>
    </form>`);
  const f = b.querySelector("#sf"); f.querySelector("[data-no]").onclick = closeDlg;
  onSave(f, async () => {
    const perms = [...f.querySelectorAll("[name=perm]:checked")].map(x => x.value);
    await send("staff", u ? "PATCH" : "POST", { id: u?.id, name: f.name.value, username: f.username.value, password: f.password.value, perms });
    closeDlg(); toast(u ? "সেভ হয়েছে ✓" : "মডারেটর যোগ হয়েছে ✓"); loadTeam();
  });
}
$("addStaff").onclick = () => staffForm();
$("teamList").addEventListener("click", async e => {
  const u = staff.find(x => String(x.id) === e.target.closest("[data-sid]")?.dataset.sid); if (!u) return;
  try {
    if (e.target.closest("[data-sedit]")) return staffForm(u);
    if (e.target.closest("[data-stog]")) { await send("staff", "PATCH", { id: u.id, active: !u.active }); toast(u.active ? "বন্ধ — সাথে সাথে লগআউট হয়ে গেছে" : "চালু হয়েছে ✓"); }
    else if (e.target.closest("[data-sdel]")) { if (!await ask("মডারেটর বাদ দেবেন?", `${u.name} আর লগইন করতে পারবে না। তার করা কাজের লগ থেকে যাবে।`, "বাদ দিন")) return; await send("staff", "DELETE", { id: u.id }); toast("বাদ দেওয়া হয়েছে"); }
    else return;
    loadTeam();
  } catch (x) { toast(x.message, true); }
});

// ---------- সেটিংস ----------
async function loadSettings() {
  $("meBox").innerHTML = ME.owner ? `<p>আপনি <b>মালিক</b> হিসেবে লগইন আছেন।</p>` : `<p><b>${esc(ME.name)}</b> (${esc(ME.username)})</p>
    <form id="pf"><div class="f2"><label>এখনকার পাসওয়ার্ড<input type="password" name="o" autocomplete="current-password"></label><label>নতুন পাসওয়ার্ড<input type="password" name="n" autocomplete="new-password"></label></div><p class="ferr" role="alert"></p><button class="btn primary" type="submit">পাসওয়ার্ড বদলান</button></form>`;
  const pf = $("meBox").querySelector("#pf");
  if (pf) onSave(pf, async () => { await send("me", "PATCH", { oldPassword: pf.o.value, newPassword: pf.n.value }); location.reload(); });
  $("setCard").hidden = !can("products"); if (!can("products")) return;
  try {
    const { settings: s } = await api("settings"), f = $("setForm");
    f.notice.value = s.notice; f.closed.checked = s.closed;
    $("feeRows").innerHTML = Object.entries(AREA_KEYS).map(([n, k]) => `<tr data-k="${k}"><th scope="row">${n}</th>${[...s.areas[k].tiers, s.areas[k].extra].map((v, i) => `<td><input type="number" min="0" inputmode="numeric" value="${v}" aria-label="${n} ${["১ কেজি", "১.৫ কেজি", "২ কেজি", "২.৫ কেজি", "৩ কেজি", "প্রতি বাড়তি কেজি"][i]}"></td>`).join("")}</tr>`).join("");
  } catch (e) { toast(e.message, true); }
}
onSave($("setForm"), async () => {
  const f = $("setForm"), areas = {};
  $("feeRows").querySelectorAll("tr").forEach(r => { const v = [...r.querySelectorAll("input")].map(i => i.value); areas[r.dataset.k] = { tiers: v.slice(0, 5), extra: v[5] }; });
  await send("settings", "PUT", { areas, notice: f.notice.value, closed: f.closed.checked });
  toast("সেভ হয়েছে — ওয়েবসাইটে ১ মিনিটের মধ্যে দেখাবে ✓");
});
async function logout() { try { await api("login", { method: "DELETE" }); } catch (_) {} location.reload(); }
document.querySelectorAll("[data-logout]").forEach(b => b.onclick = logout);
$("moreBtn").onclick = () => {
  const b = dlg("আরও", `<div class="morelist">${[["customers", "👥 কাস্টমার", can("customers")], ["team", "🧑‍💼 টিম ও কাজের লগ", ME.owner], ["settings", "⚙️ সেটিংস", true]].filter(x => x[2]).map(([v, t]) => `<button data-go="${v}">${t}</button>`).join("")}<button data-out>↪ লগআউট</button></div>`);
  b.onclick = e => { const v = e.target.closest("[data-go]")?.dataset.go; if (v) { closeDlg(); show(v); } if (e.target.closest("[data-out]")) logout(); };
};

// ---------- শুরু ----------
let ME = { owner: false, perms: [] };
(async () => {
  try { ME = (await api("me")).user; } catch (e) { toast(e.message, true); return; }
  document.querySelectorAll("[data-need]").forEach(el => { const n = el.dataset.need; el.hidden = n === "owner" ? !ME.owner : !can(n); });
  $("whoami").textContent = ME.name;
  paintAlertBtn(); loadOrders();
  setInterval(() => { if (!trashMode) loadOrders(true); }, 20000);
})();
