// Convoy shared board: one JSON state, kept in memory and persisted to Vercel Blob when a store is connected.
// Names are only ever returned to members of a group. Everyone else gets headcounts.
import { put, list } from "@vercel/blob";

const KEY = "convoy-state.json";
const PASS_CODE = process.env.PASS_CODE || "HACK26";
const RESET_KEY = process.env.RESET_KEY || "RESET-CONVOY";
const HAS_BLOB = !!process.env.BLOB_READ_WRITE_TOKEN;
const MIN = 60000;
const MEETS = ["Main doors, by the registration desk", "Side exit on Gordon Street", "Pick-up bay outside the main doors"];
const ONWARD = ["I finish at the station", "Northern line, northbound", "Northern line, southbound", "Victoria line, northbound", "Victoria line, southbound", "Piccadilly line", "Overground or rail"];
const NAMES = ["Aisha", "Tom", "Mei", "Priya", "Jonas", "Sofia", "Kwame", "Lena", "Dan", "Yuki", "Zara", "Omar", "Ines", "Ravi", "Chloe", "Ben"];
const TYPES = ["station", "walk", "ride"];

let mem = null, blobUrl = null, synced = 0, chain = Promise.resolve();
const rid = (p) => p + Math.random().toString(36).slice(2, 10);
const rnd = (a) => a[Math.floor(Math.random() * a.length)];
const CODE_A = ["Amber", "Teal", "Coral", "Indigo", "Olive", "Silver", "Scarlet", "Violet"];
const CODE_B = ["Fox", "Heron", "Otter", "Lynx", "Wren", "Badger", "Hare", "Swift"];
const mkCode = () => `${rnd(CODE_A)} ${rnd(CODE_B)} ${10 + Math.floor(Math.random() * 90)}`;
const MIN_GROUP = 3;
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);

function bots(n) {
  return [...NAMES].sort(() => Math.random() - 0.5).slice(0, n)
    .map((name) => ({ k: "b:" + name, n: name, bot: true, pairOk: true, onward: rnd(ONWARD), th: 1 + Math.floor(Math.random() * 14) }));
}
function seedDeps() {
  const t = Date.now();
  const d = (type, to, inMin, nBots, o = {}) => ({
    id: rid("s"), seed: true, nBots, type, to, at: t + inMin * MIN, meet: o.meet || MEETS[0], cap: o.cap || null,
    stepfree: !!o.stepfree, info: o.info || "", fare: o.fare || 0, started: 0, code: mkCode(), members: bots(nBots),
  });
  return [
    d("station", "King's Cross St Pancras", 6, 7, { stepfree: true, info: "12 min walk, step-free route checked by organisers" }),
    d("station", "Euston", 9, 5, { info: "7 min walk along Gower Street" }),
    d("walk", "Camden Town", 12, 3, { meet: MEETS[1], info: "25 min, main roads only" }),
    d("ride", "Stratford", 15, 2, { meet: MEETS[2], cap: 4, fare: 28, info: "One car, fare split evenly" }),
    d("station", "Warren Street", 18, 4, { info: "6 min walk" }),
    d("station", "King's Cross St Pancras", 26, 2, { stepfree: true, info: "12 min walk, step-free route checked by organisers" }),
    d("walk", "Angel", 30, 1, { meet: MEETS[1], info: "30 min, main roads only" }),
    d("ride", "Brixton", 35, 1, { meet: MEETS[2], cap: 4, fare: 24, info: "One car, fare split evenly" }),
  ];
}
const freshState = (users = {}) => ({ rv: 0, deps: seedDeps(), users, blocks: {}, reports: [], feedback: [], tickets: {}, tseq: 2000 });
// A group may set off with three or more people, or as a pair only when both have agreed.
const canGo = (d) => d.members.length >= MIN_GROUP || (d.members.length === 2 && d.members.every((m) => m.pairOk));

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

// Roll sample departures forward once they have left, and drop empty user-made ones.
function normalize(s) {
  const now = Date.now(); let changed = false;
  s.deps = s.deps.filter((d) => {
    const real = d.members.filter((m) => !m.bot).length;
    if (d.seed) {
      if (real === 0 && (d.started || d.at < now - 2 * MIN)) {
        d.at = now + (20 + Math.floor(Math.random() * 20)) * MIN; d.started = 0; d.code = mkCode();
        d.members = bots(Math.max(1, Math.min(d.nBots || 2, d.cap ? d.cap - 1 : 9, 1 + Math.floor(Math.random() * 3))));
        changed = true;
      }
      return true;
    }
    if (real === 0 || d.at < now - 180 * MIN) { changed = true; return false; }
    return true;
  });
  return changed;
}

function view(s, uid) {
  const now = Date.now(), me = s.users[uid], mine = (d) => d.members.some((m) => m.uid === uid);
  const blocked = (me && s.blocks[me.pid]) || [];
  const deps = s.deps.filter((d) => !d.started || mine(d)).map((d) => {
    const left = (d.at - now) / MIN, isMine = mine(d), myFb = (isMine && d.members.find((m) => m.uid === uid).fb) || {};
    const here = (m) => (m.bot ? !!d.started || left < m.th : !!m.here);
    const home = (m) => (m.bot ? (d.started && now - d.started > (20 + m.th * 5) * 1000 ? d.started + (20 + m.th * 5) * 1000 : 0) : m.home || 0);
    return {
      id: d.id, type: d.type, to: d.to, at: d.at, meet: d.meet, cap: d.cap, stepfree: d.stepfree, info: d.info, fare: d.fare,
      started: d.started || 0, joined: d.members.length, here: d.members.filter(here).length, mine: isMine,
      flagged: d.members.some((m) => blocked.includes(m.k)),
      need: Math.max(0, MIN_GROUP - d.members.length), canGo: canGo(d), code: isMine ? d.code : undefined,
      members: isMine ? d.members.map((m) => ({ k: m.k, n: m.n, here: here(m), onward: m.onward, home: home(m), me: m.uid === uid, blocked: blocked.includes(m.k), pairOk: !!m.pairOk, fb: myFb[m.k] })) : undefined,
    };
  });
  return { now, me: { pass: !!me?.pass, name: me?.name || "", ticket: me?.ticket || "", passAt: me?.passAt || 0 }, deps };
}

function leaveAll(s, uid) { s.deps.forEach((d) => { d.members = d.members.filter((m) => m.uid !== uid); }); }
function addMember(s, d, uid, b) {
  const u = s.users[uid];
  leaveAll(s, uid);
  d.members.push({ k: u.pid, uid, n: u.name || "Guest", here: false, onward: ONWARD.includes(b.onward) ? b.onward : ONWARD[0], home: 0, pairOk: false });
}

function apply(s, uid, b) {
  if (Object.keys(s.users).length > 3000 && !s.users[uid]) return "busy";
  const u = (s.users[uid] ||= { pid: rid("p"), name: "", pass: false });
  const myDep = s.deps.find((d) => d.members.some((m) => m.uid === uid));
  const meIn = myDep && myDep.members.find((m) => m.uid === uid);
  switch (b.op) {
    case "pass": {
      // The pass is tied to one named ticket and one phone. HS-1000 to HS-1099 are pre-issued tickets;
      // the demo code mints a fresh ticket so anyone can try it.
      if (u.pass) return;
      const name = clean(b.name, 20), c = clean(b.code, 20).toUpperCase();
      s.tickets ||= {};
      if (!name && (c === PASS_CODE || /^HS-10\d\d$/.test(c))) return "noname";
      let ref;
      if (c === PASS_CODE) { s.tseq = (s.tseq || 2000) + 1; ref = "HS-" + s.tseq; }
      else if (/^HS-10\d\d$/.test(c)) { if (s.tickets[c] && s.tickets[c] !== u.pid) return "used"; ref = c; }
      else return "badcode";
      if (!name) return "noname";
      s.tickets[ref] = u.pid; u.pass = true; u.ticket = ref; u.passAt = Date.now(); u.name = name; return;
    }
    case "pairok": if (meIn) meIn.pairOk = !!b.on; return;
    case "feedback": {
      const k = clean(b.k, 40);
      if (!meIn || !meIn.home || k === u.pid || !myDep.members.some((m) => m.k === k)) return;
      (meIn.fb ||= {})[k] = !!b.ok;
      (s.feedback ||= []).push({ at: Date.now(), dep: myDep.id, by: u.pid, about: k, ok: !!b.ok }); s.feedback = s.feedback.slice(-500); return;
    }
    case "onward": if (meIn && ONWARD.includes(b.onward)) meIn.onward = b.onward; return;
    case "join": {
      if (!u.pass) return "pass";
      const d = s.deps.find((x) => x.id === b.id);
      if (!d || d.started) return "gone";
      if (d === myDep) return;
      const theirBlocks = d.members.some((m) => !m.bot && (s.blocks[m.k] || []).includes(u.pid));
      if ((d.cap && d.members.length >= d.cap) || d.members.length >= 30 || theirBlocks) return "full";
      addMember(s, d, uid, b); return;
    }
    case "create": {
      if (!u.pass) return "pass";
      const to = clean(b.to, 40); if (!to) return "empty";
      if (s.deps.length >= 60) return "busy";
      const type = TYPES.includes(b.type) ? b.type : "station", ride = type === "ride";
      const d = { id: rid("u"), seed: false, type, to, at: Date.now() + Math.max(5, Math.min(90, +b.inMin || 15)) * MIN,
        meet: MEETS.includes(b.meet) ? b.meet : MEETS[0], cap: ride ? 4 : null, stepfree: !!b.stepfree,
        info: ride ? "One car, fare split evenly" : "Route set by the group starter", fare: ride ? 22 : 0, started: 0, code: mkCode(), members: [] };
      s.deps.push(d); addMember(s, d, uid, b); return;
    }
    case "leave": leaveAll(s, uid); return;
    case "here": if (meIn) meIn.here = !!b.on; return;
    case "setoff": if (myDep && !myDep.started) {
      if (!canGo(myDep)) return "few"; myDep.started = Date.now(); myDep.members.forEach((m) => { m.here = true; }); } return;
    case "home": if (meIn) meIn.home = Date.now(); return;
    case "block": {
      const k = clean(b.k, 40); if (!k || k === u.pid) return;
      const l = (s.blocks[u.pid] ||= []); if (!l.includes(k) && l.length < 50) l.push(k); return;
    }
    case "report": s.reports.push({ at: Date.now(), dep: myDep?.id || null, by: u.pid }); s.reports = s.reports.slice(-200); return;
    case "reset": {
      if (clean(b.key, 40) !== RESET_KEY) return "badkey";
      const users = s.users; mem = freshState(users); mem.rv = s.rv; mem.tickets = s.tickets || {}; mem.tseq = s.tseq || 2000; mem.feedback = s.feedback || []; return;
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
  const uid = clean(req.headers["x-convoy-uid"], 64);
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
