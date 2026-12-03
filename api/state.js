// Sameway shared board: one JSON state, kept in memory and persisted to Vercel Blob when a store is connected.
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
  // The board starts empty: real people create every group. Set SAMPLE_GROUPS=1 to pre-fill it with sample groups.
  if (process.env.SAMPLE_GROUPS !== "1") return [];
  const t = Date.now();
  const d = (type, to, inMin, nBots, o = {}) => ({
    id: rid("s"), seed: true, nBots, type, to, at: t + inMin * MIN, meet: o.meet || MEETS[0], cap: o.cap || null,
    stepfree: !!o.stepfree, info: o.info || "", fare: o.fare || 0, started: 0, code: mkCode(), members: bots(nBots), requests: [],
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
// Every group is private and has a leader who accepts or declines each request to join.
function ensureLeader(d) {
  if (d.members.some((m) => m.k === d.leader)) return;
  const next = d.members.find((m) => !m.bot) || d.members[0];
  d.leader = next ? next.k : null;
}
const isFull = (d) => (d.cap && d.members.length >= d.cap) || d.members.length >= 30;
const dropRequests = (s, uid) => s.deps.forEach((d) => { d.requests = (d.requests || []).filter((r) => r.uid !== uid); });
function accept(s, d, r) {
  d.requests = d.requests.filter((x) => x !== r);
  if (isFull(d) || d.started) return false;
  leaveAll(s, r.uid);
  d.members.push({ k: r.k, uid: r.uid, n: r.n, here: false, onward: r.onward, home: 0, pairOk: false, auth: r.auth || 0 });
  return true;
}
// Shared rides: the leader books and pays the ride in their own app and posts a screenshot of the quoted price.
// Each rider authorises a hold of at most half the fare (the share if only two ride) when they ask to join.
// At set-off every rider is charged an equal share and the leader is paid back. This file only keeps the ledger:
// moving real money goes through a payment provider (see README), never through this code.
const money = (n) => Math.round(n * 100) / 100;
const maxShare = (d) => money(d.fare / 2);
function settle(d) {
  if (d.type !== "ride" || !d.fare) return;
  const each = money(d.fare / d.members.length);
  d.members.forEach((m) => { m.paid = m.k === d.leader ? 0 : each; });
  d.pay = { each, riders: d.members.length, back: money(each * (d.members.length - 1)), at: Date.now() };
}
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
        d.at = now + (20 + Math.floor(Math.random() * 20)) * MIN; d.started = 0; d.code = mkCode(); d.requests = [];
        d.members = bots(Math.max(1, Math.min(d.nBots || 2, d.cap ? d.cap - 1 : 9, 1 + Math.floor(Math.random() * 3))));
        changed = true;
      }
      return true;
    }
    if (real === 0 || d.at < now - 180 * MIN) { changed = true; return false; }
    return true;
  });
  for (const d of s.deps) {
    d.requests ||= [];
    const before = d.leader; ensureLeader(d); if (d.leader !== before) changed = true;
    // Sample groups are led by a sample person, who accepts after a few seconds so the demo keeps moving.
    const lead = d.members.find((m) => m.k === d.leader);
    if (lead && lead.bot) for (const r of [...d.requests]) if (now - r.at > 5000) { accept(s, d, r); changed = true; }
  }
  return changed;
}

function view(s, uid) {
  const now = Date.now(), me = s.users[uid], mine = (d) => d.members.some((m) => m.uid === uid);
  const blocked = (me && s.blocks[me.pid]) || [];
  const phAt = (m) => (m.uid && s.users[m.uid]?.photoAt) || 0;
  const deps = s.deps.filter((d) => !d.started || mine(d)).map((d) => {
    const left = (d.at - now) / MIN, isMine = mine(d), myFb = (isMine && d.members.find((m) => m.uid === uid).fb) || {};
    const here = (m) => (m.bot ? !!d.started || left < m.th : !!m.here);
    const home = (m) => (m.bot ? (d.started && now - d.started > (20 + m.th * 5) * 1000 ? d.started + (20 + m.th * 5) * 1000 : 0) : m.home || 0);
    return {
      id: d.id, type: d.type, to: d.to, at: d.at, meet: d.meet, cap: d.cap, stepfree: d.stepfree, info: d.info, fare: d.fare,
      started: d.started || 0, joined: d.members.length, here: d.members.filter(here).length, mine: isMine,
      flagged: d.members.some((m) => blocked.includes(m.k)),
      need: Math.max(0, MIN_GROUP - d.members.length), canGo: canGo(d), code: isMine ? d.code : undefined,
      hasShot: !!d.shot, maxShare: d.fare ? maxShare(d) : 0, pay: isMine ? d.pay || null : undefined,
      requested: (d.requests || []).some((r) => r.uid === uid), leaderMe: !!me && d.leader === me.pid,
      requests: me && d.leader === me.pid ? (d.requests || []).map((r) => ({ k: r.k, n: r.n, at: r.at, onward: r.onward, ph: phAt(r), via: s.users[r.uid]?.via || "venue", tk: !!s.users[r.uid]?.ticketShot })) : undefined,
      members: isMine ? d.members.map((m) => ({ k: m.k, n: m.n, here: here(m), onward: m.onward, home: home(m), me: m.uid === uid, blocked: blocked.includes(m.k), pairOk: !!m.pairOk, fb: myFb[m.k], leader: m.k === d.leader, ph: phAt(m), auth: m.auth || 0, paid: m.paid || 0 })) : undefined,
    };
  });
  return { now, me: { pass: !!me?.pass, name: me?.name || "", ticket: me?.ticket || "", passAt: me?.passAt || 0, photoAt: me?.photoAt || 0, via: me?.via || "",
    pendingId: s.deps.find((d) => (d.requests || []).some((r) => r.uid === uid))?.id || null, declined: me?.declined || "" }, deps };
}

function leaveAll(s, uid) { s.deps.forEach((d) => { d.members = d.members.filter((m) => m.uid !== uid); ensureLeader(d); }); }
const titleOf = (d) => (d.type === "station" ? d.to : d.type === "walk" ? "Walk to " + d.to : "Shared ride to " + d.to);

// What the organisers see: real names and tickets, check-ins, reports and private feedback.
function adminView(s) {
  const byPid = {}; for (const u of Object.values(s.users)) byPid[u.pid] = u;
  const who = (k) => { const u = byPid[k]; return u ? { n: u.name || "Guest", t: u.ticket || "" } : { n: String(k || "").replace(/^b:/, ""), t: "sample" }; };
  const real = s.deps.flatMap((d) => d.members.filter((m) => !m.bot).map((m) => ({ d, m })));
  const noCount = {}; for (const f of s.feedback || []) if (!f.ok) noCount[f.about] = (noCount[f.about] || 0) + 1;
  return {
    stats: { passes: Object.values(s.users).filter((u) => u.pass).length, inGroups: real.length,
      travelling: real.filter((x) => x.d.started && !x.m.home).length, home: real.filter((x) => x.m.home).length },
    trips: s.deps.filter((d) => d.members.some((m) => !m.bot)).map((d) => ({ title: titleOf(d), at: d.at, started: d.started || 0, code: d.code,
      leader: who(d.leader).n, pending: (d.requests || []).length, fare: d.fare || 0, pay: d.pay || null, samples: d.members.filter((m) => m.bot).length,
      members: d.members.filter((m) => !m.bot).map((m) => ({ n: m.n, t: byPid[m.k]?.ticket || "", here: !!m.here, home: m.home || 0 })) })),
    reports: (s.reports || []).slice(-30).reverse().map((r) => ({ at: r.at, by: who(r.by), trip: titleOf(s.deps.find((d) => d.id === r.dep) || { type: "station", to: "No group" }) })),
    concerns: (s.feedback || []).filter((f) => !f.ok).slice(-30).reverse().map((f) => ({ at: f.at, about: who(f.about), by: who(f.by) })),
    passes: Object.values(s.users).filter((u) => u.ticket).map((u) => ({ pid: u.pid, n: u.name, t: u.ticket, at: u.passAt, revoked: !!u.revoked, no: noCount[u.pid] || 0 })),
  };
}
function addMember(s, d, uid, b) {
  const u = s.users[uid];
  leaveAll(s, uid); dropRequests(s, uid);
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
      if (u.revoked) return "revoked";
      if (u.pass) return;
      const name = clean(b.name, 20), c = clean(b.code, 20).toUpperCase(), tk = String(b.ticket || "");
      s.tickets ||= {};
      // Works without the venue: a photo or screenshot of the person's own ticket. The group leader sees it
      // next to the venue photo when this person asks to join.
      if (tk) {
        if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(tk) || tk.length > 300000) return "badticket";
        if (!name) return "noname";
        s.tseq = (s.tseq || 2000) + 1;
        u.ticketShot = tk; u.via = "ticket"; u.pass = true; u.ticket = "T-" + s.tseq; u.passAt = Date.now(); u.name = name;
        s.tickets[u.ticket] = u.pid; return;
      }
      if (!name && (c === PASS_CODE || /^HS-10\d\d$/.test(c))) return "noname";
      let ref;
      if (c === PASS_CODE) { s.tseq = (s.tseq || 2000) + 1; ref = "HS-" + s.tseq; }
      else if (/^HS-10\d\d$/.test(c)) { if (s.tickets[c] && s.tickets[c] !== u.pid) return "used"; ref = c; }
      else return "badcode";
      if (!name) return "noname";
      s.tickets[ref] = u.pid; u.pass = true; u.ticket = ref; u.passAt = Date.now(); u.name = name; u.via = "venue"; return;
    }
    case "pairok": if (meIn) meIn.pairOk = !!b.on; return;
    case "feedback": {
      const k = clean(b.k, 40);
      if (!meIn || !meIn.home || k === u.pid || !myDep.members.some((m) => m.k === k)) return;
      (meIn.fb ||= {})[k] = !!b.ok;
      (s.feedback ||= []).push({ at: Date.now(), dep: myDep.id, by: u.pid, about: k, ok: !!b.ok }); s.feedback = s.feedback.slice(-500); return;
    }
    case "onward": if (meIn && ONWARD.includes(b.onward)) meIn.onward = b.onward; return;
    case "photo": {
      // A photo of yourself taken inside the venue. Only a group leader you apply to, and then your group, can see it.
      const ph = String(b.photo || "");
      if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(ph) || ph.length > 90000) return "badphoto";
      u.photo = ph; u.photoAt = Date.now(); return;
    }
    case "getshot": {
      const d = s.deps.find((x) => x.id === b.id);
      b.out = { shot: u.pass && d ? d.shot || "" : "" }; return;
    }
    case "getticket": {
      // Only the leader of a group this person is asking to join may see their ticket.
      const k = clean(b.k, 40), owner = Object.values(s.users).find((x) => x.pid === k);
      const allowed = k === u.pid || s.deps.some((d) => d.leader === u.pid && (d.requests || []).some((r) => r.k === k));
      b.out = { ticket: allowed && owner ? owner.ticketShot || "" : "" }; return;
    }
    case "getphoto": {
      const k = clean(b.k, 40), owner = Object.values(s.users).find((x) => x.pid === k);
      const allowed = k === u.pid || s.deps.some((d) => (d.members.some((m) => m.uid === uid) && d.members.some((m) => m.k === k))
        || (d.leader === u.pid && (d.requests || []).some((r) => r.k === k)));
      b.out = { photo: allowed && owner ? owner.photo || "" : "" }; return;
    }
    case "request": {
      if (!u.pass) return "pass";
      if (!u.photo) return "photo";
      const d = s.deps.find((x) => x.id === b.id);
      if (!d || d.started) return "gone";
      if (d === myDep) return;
      if ((d.declined || []).includes(u.pid)) return "declined";
      const theirBlocks = d.members.some((m) => !m.bot && (s.blocks[m.k] || []).includes(u.pid));
      if (isFull(d) || theirBlocks) return "full";
      if (d.type === "ride" && d.fare && !b.auth) return "auth";
      dropRequests(s, uid);
      d.requests.push({ k: u.pid, uid, n: u.name || "Guest", at: Date.now(), onward: ONWARD.includes(b.onward) ? b.onward : ONWARD[0],
        auth: d.type === "ride" && d.fare ? maxShare(d) : 0 });
      u.declined = ""; return;
    }
    case "cancel": dropRequests(s, uid); return;
    case "ackdecline": u.declined = ""; return;
    case "decide": {
      if (!myDep || myDep.leader !== u.pid) return "notleader";
      const r = (myDep.requests || []).find((x) => x.k === clean(b.k, 40));
      if (!r) return "gone";
      if (b.ok) { if (isFull(myDep)) return "full"; accept(s, myDep, r); return; }
      myDep.requests = myDep.requests.filter((x) => x !== r);
      (myDep.declined ||= []).push(r.k);
      const ru = s.users[r.uid]; if (ru) ru.declined = titleOf(myDep); return;
    }
    case "admin": if (clean(b.key, 40) !== RESET_KEY) return "badkey"; b.out = { admin: adminView(s) }; return;
    case "revoke": {
      if (clean(b.key, 40) !== RESET_KEY) return "badkey";
      const e = Object.entries(s.users).find(([, x]) => x.pid === clean(b.pid, 40));
      if (e) { e[1].pass = false; e[1].revoked = true; leaveAll(s, e[0]); dropRequests(s, e[0]); }
      b.out = { admin: adminView(s) }; return;
    }
    case "create": {
      if (!u.pass) return "pass";
      if (!u.photo) return "photo";
      const to = clean(b.to, 40); if (!to) return "empty";
      if (s.deps.length >= 60) return "busy";
      const type = TYPES.includes(b.type) ? b.type : "station", ride = type === "ride";
      const fare = ride ? money(+b.fare) : 0, shot = ride ? String(b.shot || "") : "";
      if (ride && !(fare >= 3 && fare <= 500)) return "fare";
      if (ride && (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(shot) || shot.length > 300000)) return "shot";
      const d = { id: rid("u"), seed: false, type, to, at: Date.now() + Math.max(5, Math.min(90, +b.inMin || 15)) * MIN,
        meet: MEETS.includes(b.meet) ? b.meet : MEETS[0], cap: ride ? 4 : null, stepfree: !!b.stepfree,
        info: ride ? "One car, fare split evenly" : "Route set by the group starter", fare, shot, started: 0, code: mkCode(), members: [], requests: [], leader: u.pid };
      s.deps.push(d); addMember(s, d, uid, b); d.leader = u.pid; return;
    }
    case "leave": leaveAll(s, uid); dropRequests(s, uid); return;
    case "here": if (meIn) meIn.here = !!b.on; return;
    case "setoff": if (myDep && !myDep.started) {
      if (!canGo(myDep)) return "few"; myDep.started = Date.now(); myDep.requests = []; settle(myDep); myDep.members.forEach((m) => { m.here = true; }); } return;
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
    if (b.op === "getphoto" || b.op === "getticket" || b.op === "getshot" || b.op === "admin") return { ok: !err, err: err || null, ...(b.out || {}) };
    await persist();
    return { ok: !err, err: err || null, ...(b.out || {}), ...view(mem, uid) };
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
