// sameway shared board: one JSON state, kept in memory and persisted to Vercel Blob when a store is connected.
// Names are only ever returned to members of a group. Everyone else gets headcounts and a gender mix.
import { put, list } from "@vercel/blob";

const KEY = "sameway-state.json";
const RESET_KEY = process.env.RESET_KEY || "RESET-SAMEWAY";
const HAS_BLOB = !!process.env.BLOB_READ_WRITE_TOKEN;
const MIN = 60000;
const TRACKS = ["commute", "late"];
const MODES = ["tube", "nighttube", "bus", "nightbus", "rail", "walk", "cab"];
const GENDERS = ["w", "m", "nb"];
const BOTS = [
  ["Aisha", "w"], ["Tom", "m"], ["Mei", "w"], ["Priya", "w"], ["Jonas", "m"], ["Sofia", "w"], ["Kwame", "m"], ["Lena", "w"],
  ["Dan", "m"], ["Yuki", "nb"], ["Zara", "w"], ["Omar", "m"], ["Ines", "w"], ["Ravi", "m"], ["Alex", "nb"], ["Robin", "nb"],
];

let mem = null, blobUrl = null, synced = 0, chain = Promise.resolve();
const rid = (p) => p + Math.random().toString(36).slice(2, 10);
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);

// --- Europe/London clock helpers (DST aware, via Intl) ---
const LDN = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
function ldnParts(ts) {
  const o = {}; for (const p of LDN.formatToParts(new Date(ts))) if (p.type !== "literal") o[p.type] = +p.value;
  return o;
}
function ldnOffset(ts) { // ms to add to UTC to get London wall clock
  const p = ldnParts(ts);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - (ts - (((ts % 1000) + 1000) % 1000));
}
// Next weekday occurrence of "HH:MM" London time strictly after `after`.
function nextOcc(clock, after) {
  const [hh, mm] = clock.split(":").map(Number), p = ldnParts(after);
  for (let i = 0; i < 9; i++) {
    const day = new Date(Date.UTC(p.year, p.month - 1, p.day + i)), wd = day.getUTCDay();
    if (wd === 0 || wd === 6) continue;
    const guess = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hh, mm);
    let t = guess - ldnOffset(guess); t = guess - ldnOffset(t);
    if (t > after) return t;
  }
  return after + 24 * 60 * MIN;
}

function bots(n, wnb) {
  return BOTS.filter(([, g]) => !wnb || g !== "m").sort(() => Math.random() - 0.5).slice(0, n)
    .map(([name, g]) => ({ k: "b:" + name, n: name, g, bot: true, th: 1 + Math.floor(Math.random() * 14) }));
}
function seedDeps() {
  const t = Date.now();
  const d = (track, mode, line, from, to, when, nBots, o = {}) => ({
    id: rid("s"), sample: true, nBots, track, mode, line, from, to, meet: o.meet || "", info: o.info || "",
    clock: typeof when === "string" ? when : "", recurring: typeof when === "string" ? "Weekdays" : "",
    at: typeof when === "string" ? nextOcc(when, t) : t + when * MIN, cap: o.cap || null, stepfree: !!o.stepfree,
    wnb: !!o.wnb, fare: o.fare || 0, started: 0, members: bots(nBots, !!o.wnb),
  });
  return [
    d("late", "nightbus", "N55", "Old Street", "Walthamstow Central", 5, 4, { meet: "Old Street, bus stop K", wnb: true, info: "Top deck, front seats" }),
    d("late", "nighttube", "Northern line northbound", "Old Street", "Camden Town", 9, 3, { meet: "Old Street, exit 2", stepfree: true, info: "Last stretch is a 3 min walk to the barriers" }),
    d("late", "walk", "", "Old Street", "Angel", 14, 2, { meet: "City Road at Old Street roundabout", info: "About 20 min, main roads only" }),
    d("late", "cab", "", "Shoreditch High Street", "Peckham Rye", 20, 2, { meet: "Shoreditch High Street station, main entrance", cap: 4, fare: 34, info: "One car, fare split evenly" }),
    d("late", "nightbus", "N29", "Tottenham Court Road", "Wood Green", 27, 3, { meet: "Tottenham Court Road, stop Q", info: "Downstairs near the doors" }),
    d("late", "nighttube", "Victoria line northbound", "Oxford Circus", "Walthamstow Central", 35, 3, { meet: "Oxford Circus, Victoria line platform entrance", wnb: true, stepfree: false, info: "Meet at the top of the escalators" }),
    d("late", "nightbus", "N133", "Liverpool Street", "Streatham", 42, 2, { meet: "Liverpool Street, bus stop at Bishopsgate", info: "Long route, sit together" }),
    d("commute", "rail", "Elizabeth line eastbound", "Farringdon", "Canary Wharf", "07:45", 4, { meet: "Farringdon, Cowcross Street entrance", stepfree: true, info: "Middle of the platform, near the stairs" }),
    d("commute", "rail", "Thameslink", "Kentish Town", "Blackfriars", "08:05", 3, { meet: "Kentish Town station, main ticket hall", stepfree: true, info: "Front of the train" }),
    d("commute", "bus", "38", "Clapton Pond", "Angel", "08:15", 3, { meet: "Clapton Pond, bus stop", info: "Top deck, front seats" }),
    d("commute", "tube", "Northern line southbound", "Archway", "Bank", "08:30", 5, { meet: "Archway, by the ticket gates", info: "Carriage nearest the exit at Bank" }),
    d("commute", "tube", "Jubilee line", "London Bridge", "West Hampstead", "17:45", 3, { meet: "London Bridge, Jubilee line platform entrance", stepfree: true, info: "Evening return" }),
    d("commute", "walk", "", "Bermondsey", "London Bridge", "08:00", 2, { meet: "Bermondsey station, main exit", info: "About 15 min along Tooley Street" }),
  ];
}
const freshState = (users = {}) => ({ rv: 0, deps: seedDeps(), users, blocks: {}, reports: [] });

async function persist() {
  mem.rv++;
  if (!HAS_BLOB) return;
  try {
    const r = await put(KEY, JSON.stringify(mem), { access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 60 });
    blobUrl = r.url; synced = Date.now();
  } catch (e) { console.error("persist failed", e); }
}
async function load(force) {
  if (mem && (!HAS_BLOB || (!force && Date.now() - synced < 15000))) return mem;
  if (HAS_BLOB) {
    try {
      if (!blobUrl) { const r = await list({ prefix: KEY, limit: 1 }); blobUrl = r.blobs[0]?.url || null; }
      if (blobUrl) {
        const r = await fetch(blobUrl + "?t=" + Date.now(), { cache: "no-store" });
        if (r.ok) { const s = await r.json(); if (!mem || s.rv >= mem.rv) mem = s; }
      }
    } catch (e) { console.error("load failed", e); }
  }
  if (!mem) { mem = freshState(); await persist(); }
  synced = Date.now();
  return mem;
}

// Roll sample departures forward once they have left, and drop empty or stale user-made ones.
function normalize(s) {
  const now = Date.now(); let changed = false;
  s.deps = s.deps.filter((d) => {
    const real = d.members.filter((m) => !m.bot).length;
    if (d.sample) {
      if (real === 0 && (d.started || d.at < now - 2 * MIN)) {
        d.at = d.clock ? nextOcc(d.clock, now) : now + (20 + Math.floor(Math.random() * 26)) * MIN;
        d.started = 0;
        d.members = bots(Math.max(1, Math.min(d.nBots || 2, d.cap ? d.cap - 1 : 9, 1 + Math.floor(Math.random() * 3) + (d.clock ? 2 : 0))), d.wnb);
        changed = true;
      }
      return true;
    }
    if (real === 0 || d.at < now - 180 * MIN) { changed = true; return false; }
    return true;
  });
  return changed;
}

const allVerified = (u) => !!(u.verified?.id && u.verified?.face && u.verified?.ticket);

function view(s, uid) {
  const now = Date.now(), me = s.users[uid], mine = (d) => d.members.some((m) => m.uid === uid);
  const blocked = (me && s.blocks[me.pid]) || [];
  const deps = s.deps.filter((d) => (!d.started || mine(d)) && !(d.wnb && me?.gender === "m" && !mine(d))).map((d) => {
    const left = (d.at - now) / MIN, isMine = mine(d);
    const here = (m) => (m.bot ? !!d.started || left < m.th : !!m.here);
    const home = (m) => (m.bot ? (d.started && now - d.started > (20 + m.th * 5) * 1000 ? d.started + (20 + m.th * 5) * 1000 : 0) : m.home || 0);
    const mix = { w: 0, m: 0, nb: 0 }; d.members.forEach((m) => { if (mix[m.g] !== undefined) mix[m.g]++; });
    return {
      id: d.id, track: d.track, mode: d.mode, line: d.line, from: d.from, to: d.to, at: d.at, meet: d.meet, info: d.info,
      recurring: d.recurring || "", cap: d.cap, stepfree: d.stepfree, wnb: d.wnb, fare: d.fare, started: d.started || 0,
      joined: d.members.length, here: d.members.filter(here).length, mix, mine: isMine,
      flagged: d.members.some((m) => blocked.includes(m.k)), sample: !!d.sample,
      members: isMine ? d.members.map((m) => ({ k: m.k, n: m.n, g: m.g, here: here(m), home: home(m), me: m.uid === uid, blocked: blocked.includes(m.k) })) : undefined,
    };
  });
  return {
    now,
    me: { name: me?.name || "", gender: me?.gender || "", verified: { id: !!me?.verified?.id, face: !!me?.verified?.face, ticket: !!me?.verified?.ticket }, ticketType: me?.ticketType || "" },
    deps,
  };
}

function leaveAll(s, uid) { s.deps.forEach((d) => { d.members = d.members.filter((m) => m.uid !== uid); }); }
function addMember(s, d, uid) {
  const u = s.users[uid];
  leaveAll(s, uid);
  d.members.push({ k: u.pid, uid, n: u.name || "Guest", g: u.gender, here: false, home: 0 });
}

function apply(s, uid, b) {
  if (Object.keys(s.users).length > 3000 && !s.users[uid]) return "busy";
  const u = (s.users[uid] ||= { pid: rid("p"), name: "", gender: "", verified: { id: false, face: false, ticket: false }, ticketType: "" });
  const myDep = s.deps.find((d) => d.members.some((m) => m.uid === uid));
  const meIn = myDep && myDep.members.find((m) => m.uid === uid);
  switch (b.op) {
    case "verify": {
      if (b.kind === "id") {
        const name = clean(b.name, 20);
        if (!name || !GENDERS.includes(b.gender)) return "bad";
        u.name = name; u.gender = b.gender; u.verified.id = true;
        if (meIn) { meIn.n = name; meIn.g = u.gender; }
        if (u.gender === "m") s.deps.filter((d) => d.wnb).forEach((d) => { d.members = d.members.filter((m) => m.uid !== uid); });
        return;
      }
      if (b.kind === "face") { if (!u.verified.id) return "needid"; u.verified.face = true; return; }
      if (b.kind === "ticket") {
        const t = clean(b.ticketType, 40); if (!t) return "bad";
        u.ticketType = t; u.verified.ticket = true; return;
      }
      return "bad";
    }
    case "unverify": u.verified = { id: false, face: false, ticket: false }; u.gender = ""; u.ticketType = ""; return;
    case "name": u.name = clean(b.name, 20); if (meIn) meIn.n = u.name || "Guest"; return;
    case "join": {
      if (!allVerified(u)) return "verify";
      const d = s.deps.find((x) => x.id === b.id);
      if (!d || d.started) return "gone";
      if (d.wnb && u.gender === "m") return "restricted";
      if (d === myDep) return;
      const theirBlocks = d.members.some((m) => !m.bot && (s.blocks[m.k] || []).includes(u.pid));
      if ((d.cap && d.members.length >= d.cap) || d.members.length >= 30 || theirBlocks) return "full";
      addMember(s, d, uid); return;
    }
    case "create": {
      if (!allVerified(u)) return "verify";
      const track = TRACKS.includes(b.track) ? b.track : "late";
      const mode = MODES.includes(b.mode) ? b.mode : track === "late" ? "nightbus" : "tube";
      const from = clean(b.from, 40), to = clean(b.to, 40);
      if (!from || !to) return "empty";
      if (s.deps.length >= 80) return "busy";
      const wnb = !!b.wnb; if (wnb && u.gender === "m") return "restricted";
      const cab = mode === "cab", walk = mode === "walk", fare = cab ? Math.max(0, Math.min(300, Math.round(+b.fare) || 24)) : 0;
      const d = { id: rid("u"), sample: false, track, mode, line: walk || cab ? "" : clean(b.line, 40), from, to,
        at: Date.now() + Math.max(5, Math.min(120, +b.inMin || 15)) * MIN, meet: clean(b.meet, 80), info: clean(b.info, 100),
        recurring: track === "commute" && clean(b.recurring, 20) ? "Weekdays" : "", cap: cab ? 4 : null,
        stepfree: !!b.stepfree, wnb, fare, started: 0, members: [] };
      s.deps.push(d); addMember(s, d, uid); return;
    }
    case "leave": leaveAll(s, uid); return;
    case "here": if (meIn) meIn.here = !!b.on; return;
    case "setoff": if (myDep && !myDep.started) { myDep.started = Date.now(); myDep.members.forEach((m) => { m.here = true; }); } return;
    case "home": if (meIn) meIn.home = Date.now(); return;
    case "block": {
      const k = clean(b.k, 40); if (!k || k === u.pid) return;
      const l = (s.blocks[u.pid] ||= []); if (!l.includes(k) && l.length < 50) l.push(k); return;
    }
    case "report": s.reports.push({ at: Date.now(), dep: myDep?.id || null, by: u.pid, note: clean(b.note, 200) }); s.reports = s.reports.slice(-200); return;
    case "reset": {
      if (clean(b.key, 40) !== RESET_KEY) return "badkey";
      const users = s.users; mem = freshState(users); mem.rv = s.rv; return;
    }
    default: return "op";
  }
}

async function handle(req) {
  if (req.method === "POST") {
    let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
    b = b || {};
    const uid = clean(b.uid, 64); if (uid.length < 16) return { ok: false, err: "uid" };
    const s = await load(true); normalize(s);
    const err = apply(s, uid, b);
    await persist();
    return { ok: !err, err: err || null, ...view(mem, uid) };
  }
  const uid = clean(req.headers["x-sw-uid"], 64);
  const s = await load(false);
  if (normalize(s)) await persist();
  return { ok: true, ...view(s, uid) };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const p = chain.then(() => handle(req), () => handle(req));
  chain = p.catch(() => {});
  try { res.status(200).json(await p); } catch (e) { console.error(e); res.status(500).json({ ok: false, err: "server" }); }
}
