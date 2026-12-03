// sameway core: state, server sync, rendering shell, shared helpers and icons.
// View modules register into VIEWS / SHEETS / ACT and read/write S. See README for the module contract.

export const MIN = 60000;
export const VIEWS = {};   // tab id -> () => html string for <main>
export const SHEETS = {};  // sheet id -> () => html string for the sheet body
export const ACT = {};     // action name -> (el, event) => void | Promise
export const AFTER = [];   // callbacks run after every render (for focus, canvas, video wiring)

// ---------- storage ----------
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
let UID = ls.get("sameway-uid");
if (!UID) { UID = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join(""); ls.set("sameway-uid", UID); }
let local = {};
try { local = JSON.parse(ls.get("sameway-local") || "{}") || {}; } catch { local = {}; }
export const saveLocal = () => ls.set("sameway-local", JSON.stringify({ contact: S.contact, track: S.trackSet ? S.track : undefined }));

// ---------- clock ----------
let OFF = 0;
export const now = () => Date.now() + OFF;
const HM = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short" });
const YMD = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });
export const hhmm = (t) => HM.format(new Date(t));
export const mins = (t) => Math.max(0, Math.round((t - now()) / MIN));
export const londonHour = () => +HM.format(new Date(now())).slice(0, 2);
/** "in 12 min", "leaving now", "in 1 h 20", "tomorrow", "Mon" */
export function until(t) {
  const m = mins(t);
  if (m <= 0) return "leaving now";
  if (m < 60) return `in ${m} min`;
  if (YMD.format(new Date(t)) === YMD.format(new Date(now()))) return `in ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
  const tomorrow = YMD.format(new Date(now() + 864e5));
  return YMD.format(new Date(t)) === tomorrow ? "tomorrow" : DAY.format(new Date(t));
}

// ---------- text ----------
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---------- domain ----------
/** Mode metadata. `css` is the custom property holding its stroke colour. */
export const MODES = {
  nightbus: { label: "Night bus", noun: "night bus", icon: "bus", css: "--m-bus" },
  bus: { label: "Bus", noun: "bus", icon: "bus", css: "--m-bus" },
  nighttube: { label: "Night Tube", noun: "Night Tube", icon: "tube", css: "--m-tube" },
  tube: { label: "Tube", noun: "Tube", icon: "tube", css: "--m-tube" },
  rail: { label: "Rail", noun: "train", icon: "rail", css: "--m-rail" },
  walk: { label: "Walk", noun: "walk", icon: "walk", css: "--m-walk" },
  cab: { label: "Shared cab", noun: "shared cab", icon: "cab", css: "--m-cab" },
};
export const TRACK_MODES = {
  late: ["nightbus", "nighttube", "walk", "cab", "rail"],
  commute: ["tube", "bus", "rail", "walk", "cab"],
};
export const GENDERS = { w: "Woman", m: "Man", nb: "Non-binary" };
export const stroke = (d) => `var(${(MODES[d.mode] || MODES.walk).css})`;
/** Human title: "N55 night bus to Walthamstow Central", "Walk to Angel", "Shared cab to Peckham Rye". */
export function title(d) {
  if (d.mode === "walk") return `Walk to ${d.to}`;
  if (d.mode === "cab") return `Shared cab to ${d.to}`;
  if (d.mode === "nightbus" || d.mode === "bus") return `${d.line ? d.line + " " : ""}${MODES[d.mode].noun} to ${d.to}`;
  return `${d.line || MODES[d.mode].label} to ${d.to}`;
}
export const fareEach = (d, extra = 0) => (d.fare / Math.max(2, d.joined + extra)).toFixed(2);
export const isVerified = () => S.me.verified.id && S.me.verified.face && S.me.verified.ticket;
export const verifiedCount = () => ["id", "face", "ticket"].filter((k) => S.me.verified[k]).length;
export const D = (id) => S.deps.find((d) => d.id === id);
export const mine = () => S.deps.find((d) => d.mine);
export const meIn = (d) => d && d.members && d.members.find((m) => m.me);

// ---------- state ----------
const h = londonHour();
export const S = {
  tab: "board",
  track: local.track || (h >= 20 || h < 5 ? "late" : "commute"),
  trackSet: !!local.track,
  filters: { gender: "any", modes: [], within: 0, stepfree: false, wnbOnly: false },
  sel: null,            // selected departure id (detail pane / sheet)
  sheet: null,          // open sheet id
  pending: null,        // action to resume after verification, e.g. {join: id} or {create: true}
  me: { name: "", gender: "", verified: { id: false, face: false, ticket: false }, ticketType: "", photoAt: 0, pendingId: null, declined: "" },
  contact: local.contact || "",
  deps: [], loaded: false, live: false, failed: false,
  toast: "",
  ui: {},               // free scratch space for view modules, namespaced: S.ui.board, S.ui.verify, S.ui.trip
};

// ---------- server ----------
let seq = 0, applied = 0, polling = false, declAck = false;
function apply(v, n) {
  if (!v || !v.deps || n < applied) return;
  applied = n; OFF = v.now - Date.now();
  const had = S.me.pendingId, wasMine = S.deps.some((d) => d.mine);
  S.deps = v.deps; S.me = { ...S.me, ...v.me, verified: { ...v.me.verified } };
  // A request to join is decided by the group leader: tell the person quietly either way.
  if (had && !S.me.pendingId && !v.me.declined && !wasMine) {
    const inNow = S.deps.some((d) => d.mine);
    if (inNow) S.tab = "trip";
    setTimeout(() => toast(inNow ? "You're in. The group leader accepted you." : "That group is no longer available."), 0);
  }
  if (v.me.declined && !declAck) {
    declAck = true; const t = v.me.declined;
    setTimeout(() => { toast(`${t}: the leader didn't accept your request. Nobody else was told.`); api("ackdecline").then(() => { declAck = false; }); }, 0);
  }
  S.loaded = true; S.live = true; S.failed = false;
}
export const ERR = {
  verify: "Finish the three checks first: ID, face and ticket.",
  gone: "That group has already left.",
  full: "That group is full.",
  restricted: "That group is for women and non-binary people only.",
  empty: "Add where you're starting and where you're going.",
  busy: "sameway is busy right now. Try again in a moment.",
  badkey: "That reset key isn't right.",
  needid: "Verify your ID before the face check.",
  bad: "Something in that form is missing.",
  net: "Can't reach sameway. Check your connection.",
  declined: "This group's leader didn't accept your request earlier.",
  notleader: "Only the group leader can do that.",
  few: "Groups set off with three or more people, or as a pair when both agree.",
  fare: "Enter the quoted price in pounds, for example 28.50.",
  shot: "Add a screenshot of the quoted price first.",
  auth: "Authorise your share of the fare to ask to join this cab.",
  revoked: "Your verification was removed by sameway. Contact support.",
};

// Images (face photos, tickets, fare screenshots) are fetched one at a time, only when the server allows it.
const pics = {};
/** pic("getphoto", memberKey, version) -> data URL or "" while loading / not allowed. */
export function pic(op, key, ver = 1) {
  if (!key || !ver) return "";
  const id = `${op}:${key}:${ver}`;
  if (pics[id] === undefined) {
    pics[id] = "";
    api(op, op === "getshot" ? { id: key } : { k: key }).then((v) => { if (v && typeof v.img === "string" && v.img.startsWith("data:image/jpeg;base64,")) { pics[id] = v.img; render(); } });
  }
  return pics[id];
}
export const gbp = (n) => "£" + Number(n).toFixed(2);
/** Resize an image (File, blob: or data: URL) to a small JPEG data URL. */
export async function shrink(src, max = 360, q = 0.72) {
  const url = typeof src === "string" ? src : URL.createObjectURL(src);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", q);
  } finally { if (typeof src !== "string") URL.revokeObjectURL(url); }
}
/** POST an op. Resolves to the server reply ({ok, err, ...view}) or {ok:false, err:"net"}. Re-renders. */
export async function api(op, data = {}) {
  const n = ++seq;
  try {
    const r = await fetch("/api/state", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op, uid: UID, ...data }) });
    const v = await r.json(); apply(v, n); render(); return v;
  } catch (e) {
    S.live = false; toast(ERR.net); return { ok: false, err: "net" };
  }
}
/** Fetch the latest state now (also used by retry buttons). */
export async function poll() {
  if (document.hidden || polling) return;
  polling = true; const n = ++seq;
  try { const r = await fetch("/api/state", { headers: { "x-sw-uid": UID }, cache: "no-store" }); apply(await r.json(), n); }
  catch { S.live = false; if (!S.loaded) S.failed = true; }
  polling = false;
  const a = document.activeElement; if (a && a.tagName === "SELECT") return;
  render();
}

let toastT;
export function toast(m) { S.toast = m; clearTimeout(toastT); toastT = setTimeout(() => { S.toast = ""; render(); }, 4200); render(); }

// ---------- icons (authored, 24px grid, 2px stroke) ----------
const P = {
  bus: '<rect x="5" y="3" width="14" height="15" rx="3"/><path d="M5 11h14M8 21v-3M16 21v-3M8.5 14.5h.01M15.5 14.5h.01M9 6.5h6"/>',
  tube: '<circle cx="12" cy="12" r="7.5"/><path d="M3 12h18"/>',
  rail: '<rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 10h12M9 21l1.5-4M15 21l-1.5-4M9.5 13.5h.01M14.5 13.5h.01"/>',
  walk: '<circle cx="13" cy="4.5" r="2"/><path d="M10 21l2-6-2.5-2.5L11 8l3.5 3 3 1M8 13l1.5-4.5M13.5 15.5L16 21"/>',
  cab: '<path d="M4 16v-3l2-5h12l2 5v3M4 16h16M5 16v2.5M19 16v2.5M7.5 13h.01M16.5 13h.01M10 5h4"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  shieldok: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  route: '<circle cx="5" cy="17" r="2.5"/><path d="M7.5 17H12l5-9h3"/>',
  trip: '<path d="M4 12h6l4-6h6M10 12l4 6h6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0C18.5 15.4 12 21 12 21z"/><circle cx="12" cy="10" r="2.3"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19c.5-3.2 2.8-5 5.5-5s5 1.8 5.5 5M16 5.5a3 3 0 010 5.5M17.5 14c1.8.6 2.8 2.2 3 5"/>',
  stepfree: '<circle cx="10" cy="4.5" r="1.8"/><path d="M10 8v6h5l2.5 5.5M10 11h5"/><path d="M7.5 11.5a5 5 0 105.8 7.2"/>',
  id: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="11" r="2"/><path d="M5.5 16c.6-1.6 1.7-2.4 3-2.4s2.4.8 3 2.4M14 10h4M14 13.5h4"/>',
  face: '<path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2"/><circle cx="12" cy="11" r="3"/><path d="M8 17c1-1.7 2.4-2.5 4-2.5s3 .8 4 2.5"/>',
  ticket: '<path d="M4 7a1 1 0 011-1h14a1 1 0 011 1v3a2 2 0 000 4v3a1 1 0 01-1 1H5a1 1 0 01-1-1v-3a2 2 0 000-4z"/><path d="M14 6v12" stroke-dasharray="2 2"/>',
  camera: '<path d="M4 8.5A1.5 1.5 0 015.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0120 8.5v9a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 17.5z"/><circle cx="12" cy="13" r="3.5"/>',
  upload: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 15v3.5A1.5 1.5 0 006.5 20h11a1.5 1.5 0 001.5-1.5V15"/>',
  phone: '<path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 005.5 5.5l1.5-2 4 1.5v3a2 2 0 01-2 2A16 16 0 014.5 5.5a2 2 0 012-2z"/>',
  alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.5v.01"/>',
  home: '<path d="M4 11l8-7 8 7v8.5a.5.5 0 01-.5.5H15v-6H9v6H4.5a.5.5 0 01-.5-.5z"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="6" r="2.5"/><circle cx="17" cy="18" r="2.5"/><path d="M8.3 10.8l6.4-3.6M8.3 13.2l6.4 3.6"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 018 0v2.5"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0112 6c5 0 8.5 4.5 9.5 6-.5.8-1.6 2.3-3.2 3.6M6.4 7.6C4.6 8.9 3.3 10.7 2.5 12c1 1.5 4.5 6 9.5 6 1.5 0 2.9-.4 4.1-1"/><path d="M9.9 9.9a3 3 0 004.2 4.2"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  refresh: '<path d="M19 8a8 8 0 00-14 1M5 16a8 8 0 0014-1"/><path d="M19 3.5V8h-4.5M5 20.5V16h4.5"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6"/>',
  block: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M19.5 14.5A8 8 0 019.5 4.5a8 8 0 1010 10z"/>',
};
/** icon("bus") -> inline SVG. Size via CSS (.ic is 20px). Extra class optional. */
export const icon = (n, cls = "") => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[n] || ""}</svg>`;

// ---------- shell render ----------
const TABS = [["board", "Departures", "route"], ["trip", "My trip", "trip"], ["verify", "Verify", "shieldok"], ["safety", "Safety", "shield"]];
const last = {};
function put(id, html) { if (last[id] === html) return false; last[id] = html; document.getElementById(id).innerHTML = html; return true; }

export const logoMark = () => `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><path d="M3 19h9l7-9h10" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 25h11l6-7h9" fill="none" stroke="var(--m-bus)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function barHTML() {
  const seg = (k, l, ic) => `<button type="button" class="seg-btn" data-act="track" data-v="${k}" aria-pressed="${S.track === k}">${icon(ic)}<span>${l}</span></button>`;
  const tabs = TABS.map(([k, l]) => `<button type="button" class="toptab" data-act="tab" data-v="${k}" aria-current="${S.tab === k ? "page" : "false"}">${l}${k === "trip" && (mine() || S.me.pendingId) ? '<span class="pip" aria-label="active trip"></span>' : ""}${k === "verify" && !isVerified() ? `<span class="count">${verifiedCount()}/3</span>` : ""}</button>`).join("");
  return `<div class="bar-in">
    <a class="logo" href="#" data-act="tab" data-v="board" aria-label="sameway, departures">${logoMark()}<span>sameway</span></a>
    <div class="toptabs" role="navigation" aria-label="Sections">${tabs}</div>
    <div class="seg" role="group" aria-label="Track">${seg("commute", "Commute", "sun")}${seg("late", "Late night", "moon")}</div>
    <span class="live ${S.live ? "on" : ""}" title="${S.live ? "Live: updates every few seconds" : "Offline: retrying"}">${S.live ? "Live" : "Offline"}</span>
  </div>`;
}

function tabsHTML() {
  return TABS.map(([k, l, ic]) => `<button type="button" class="tab" data-act="tab" data-v="${k}" aria-current="${S.tab === k ? "page" : "false"}">${icon(ic)}<span>${l}</span>${k === "trip" && (mine() || S.me.pendingId) ? '<span class="pip" aria-hidden="true"></span>' : ""}${k === "verify" && !isVerified() ? `<span class="badge">${verifiedCount()}/3</span>` : ""}</button>`).join("");
}

function layerHTML() {
  if (!S.sheet || !SHEETS[S.sheet]) return "";
  const body = SHEETS[S.sheet]();
  if (!body) return "";
  return `<div class="scrim" data-act="close-scrim"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
    <button type="button" class="sheet-x" data-act="close" aria-label="Close">${icon("x")}</button>${body}</div></div>`;
}

let firstSheetFocus = null;
export function render() {
  document.documentElement.dataset.track = S.track;
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = S.track === "late" ? "#0F1115" : "#FFFFFF";
  const a = document.activeElement, fid = a && a.id, sel = a && a.selectionStart;
  const main = document.getElementById("main"), top = main.scrollTop;
  put("bar", barHTML());
  const view = VIEWS[S.tab] ? VIEWS[S.tab]() : "";
  const changed = put("main", view);
  if (changed) main.scrollTop = top;
  put("tabs", tabsHTML());
  const sheetChanged = put("layer", layerHTML());
  put("toast", S.toast ? `<div class="toast">${esc(S.toast)}</div>` : "");
  if (fid) { const el = document.getElementById(fid); if (el && el !== document.activeElement) { el.focus({ preventScroll: true }); try { if (sel != null && el.setSelectionRange) el.setSelectionRange(sel, sel); } catch {} } }
  if (sheetChanged && S.sheet && firstSheetFocus !== S.sheet) {
    firstSheetFocus = S.sheet;
    const f = document.querySelector("#layer .sheet [autofocus], #layer .sheet h2"); if (f) { if (f.tagName === "H2") f.setAttribute("tabindex", "-1"); f.focus({ preventScroll: true }); }
  }
  if (!S.sheet) firstSheetFocus = null;
  AFTER.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
}

export function openSheet(id) { S.sheet = id; render(); }
export function closeSheet() { S.sheet = null; render(); }
export const isWide = () => matchMedia("(min-width: 960px)").matches;

// ---------- core actions ----------
Object.assign(ACT, {
  tab: (e, ev) => { ev && ev.preventDefault(); S.tab = e.dataset.v; S.sheet = null; document.getElementById("main").scrollTop = 0; },
  track: (e) => { S.track = e.dataset.v; S.trackSet = true; S.filters.modes = []; S.sel = null; saveLocal(); },
  close: () => { S.sheet = null; },
  "close-scrim": (e, ev) => { if (ev.target === e) S.sheet = null; },
});

/** Ensure the user is fully verified before an action. Stores `then` in S.pending and routes to Verify. */
export function requireVerified(then) {
  if (isVerified()) return true;
  S.pending = then; S.sheet = null; S.tab = "verify";
  toast("Three quick checks first: ID, face and ticket.");
  return false;
}
/** Resume a pending action after verification completes. View modules register handlers on RESUME. */
export const RESUME = {};
export function resumePending() {
  const p = S.pending; S.pending = null;
  if (!p) return;
  for (const k of Object.keys(p)) if (RESUME[k]) return RESUME[k](p[k]);
}

// ---------- events ----------
document.addEventListener("click", (ev) => {
  const e = ev.target.closest("[data-act]"); if (!e) return;
  const f = ACT[e.dataset.act]; if (!f) return;
  const r = f(e, ev); render(); if (r && r.then) r.then(render, render);
});
/** data-model="a.b.c" writes the control value into S at that path; data-rerender re-renders on input. */
function setPath(path, val) { const ks = path.split("."); let o = S; while (ks.length > 1) o = o[ks.shift()]; o[ks[0]] = val; }
function onField(ev) {
  const e = ev.target; if (!e.dataset || !e.dataset.model) return;
  setPath(e.dataset.model, e.type === "checkbox" ? e.checked : e.value);
  if (e.dataset.model === "contact") saveLocal();
  if (e.dataset.rerender !== undefined || e.tagName === "SELECT" || e.type === "checkbox" || e.type === "radio") render();
}
document.addEventListener("input", onField);
document.addEventListener("change", (ev) => { const e = ev.target; if (e.dataset && e.dataset.change && ACT[e.dataset.change]) { const r = ACT[e.dataset.change](e, ev); render(); if (r && r.then) r.then(render, render); } });
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && S.sheet) { S.sheet = null; render(); }
  if (ev.key === "Enter" && ev.target.dataset && ev.target.dataset.enter && ACT[ev.target.dataset.enter]) { ev.preventDefault(); const r = ACT[ev.target.dataset.enter](ev.target, ev); render(); if (r && r.then) r.then(render, render); }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });

export function start() {
  render();
  poll();
  setInterval(poll, 2500);
  setInterval(() => { const a = document.activeElement; if (!(a && a.tagName === "SELECT")) render(); }, 15000);
}
