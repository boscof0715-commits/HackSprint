// sameway: My trip and Safety screens, help / leave / reset sheets.
import { S, VIEWS, SHEETS, ACT, MIN, api, esc, hhmm, mins, now, title, MODES, stroke, icon, isVerified, verifiedCount, mine, meIn, toast, ERR, fareEach, plural } from "./core.js";

const T = () => (S.ui.trip ||= { note: "", key: "", busy: false });
const STEP_MS = 9000; // demo pacing: one step of the journey every few seconds

// ---------- helpers ----------
const lineName = (d) => (d.line ? d.line : MODES[d.mode].noun);
const waitLabel = (d) => { const m = mins(d.at); return m <= 0 ? "Now" : String(m); };

function journey(d) {
  const mid = d.mode === "walk" ? "Halfway, staying on main roads"
    : d.mode === "cab" ? `Car on its way to ${d.to}`
    : d.mode === "tube" || d.mode === "nighttube" || d.mode === "rail" ? `On the ${lineName(d)}`
    : `On the ${lineName(d)} ${MODES[d.mode].noun === lineName(d) ? "" : MODES[d.mode].noun}`.trim();
  return [`Left ${d.from}`, mid, `Arrived at ${d.to}`, "You: home and checked in"];
}

/** Members as short parallel strokes beside their names; a filled terminus once home. */
function memberList(d, started) {
  const rows = d.members.map((m) => {
    const state = m.home ? `Home at ${hhmm(m.home)}` : started ? "Still travelling" : m.here ? "At the meeting point" : "On the way";
    const act = m.me ? "" : m.blocked ? '<span class="tag warn">Blocked</span>'
      : started ? "" : `<button type="button" class="linkbtn" data-act="trip-block" data-k="${esc(m.k)}" data-n="${esc(m.n)}" aria-label="Block ${esc(m.n)}">Block</button>`;
    return `<li class="t-mem${m.home ? " is-home" : ""}${m.here || m.home ? " is-here" : ""}">
      <span class="t-strand" aria-hidden="true"></span>
      <span class="t-mem-main"><b>${esc(m.n || "Member")}${m.me ? ' <span class="t-you">You</span>' : ""}</b><span>${state}</span></span>${act}</li>`;
  }).join("");
  return `<ul class="t-members" style="--stroke:${stroke(d)}">${rows}</ul>`;
}

function head(d, sub) {
  return `<header class="t-head" style="--stroke:${stroke(d)}">
    <p class="t-mode">${icon(MODES[d.mode].icon)}<span>${esc(MODES[d.mode].label)}${d.line ? " · " + esc(d.line) : ""}</span>${d.wnb ? ' <span class="tag wnb">Women &amp; non-binary</span>' : ""}</p>
    <h1 class="h1">${esc(title(d))}</h1>${sub ? `<p class="mute">${sub}</p>` : ""}</header>`;
}

function checkInLine(d) {
  const who = S.contact && S.contact.trim() ? esc(S.contact.trim()) : "your trusted contact";
  return `No check-in by ${hhmm(d.at + 75 * MIN)}? sameway asks you once, then alerts ${who}.`;
}

// ---------- My trip ----------
VIEWS.trip = () => {
  const d = mine(), me = meIn(d);
  if (!S.loaded) return '<div class="skel"></div><div class="skel"></div>';
  if (!d || !me) {
    return `<section class="empty t-empty"><h1 class="h1">No trip yet</h1>
      <p>Pick a group on Departures. You can leave at any time and nobody is told.</p>
      <div class="row-gap"><button type="button" class="btn" data-act="tab" data-v="board">See departures</button></div>
      ${isVerified() ? "" : `<p class="small">You also need to finish verification (${verifiedCount()} of 3 done) before you can join. <button type="button" class="linkbtn" data-act="tab" data-v="verify">Go to Verify</button></p>`}</section>`;
  }
  if (me.home) return homeView(d, me);
  return d.started ? enRoute(d, me) : beforeView(d, me);
};

function beforeView(d, me) {
  const stops = `<ol class="stops t-line" style="--stroke:${stroke(d)}">
    <li class="${me.here ? "done" : "now"}"><b>Meet at ${esc(d.meet)}</b><span>${me.here ? "You are marked at the meeting point" : `${d.here} of ${d.joined} here`}</span></li>
    <li class="todo"><b>Set off together</b><span>${hhmm(d.at)} sharp</span></li>
    <li class="todo"><b>${esc(d.from)}</b>${d.info ? `<span>${esc(d.info)}</span>` : ""}</li>
    <li class="todo"><b>${esc(d.to)}</b></li>
    <li class="todo"><b>Home, checked in</b><span>Your group sees when you arrive</span></li></ol>`;
  const m = mins(d.at);
  return `<div class="t-wrap">
    <div class="t-main">
      ${head(d, d.recurring ? esc(d.recurring) : "")}
      <div class="t-clock" style="--stroke:${stroke(d)}">
        <div class="t-count"><span class="t-num time">${waitLabel(d)}</span>${m > 0 ? `<span class="t-unit">${m === 1 ? "minute" : "minutes"}</span>` : ""}</div>
        <p class="t-when"><b>Leaves ${hhmm(d.at)} sharp</b><span>Meet ${esc(d.meet)}</span></p>
      </div>
      ${d.fare ? `<p class="t-fare">About £${fareEach(d)} each with ${Math.max(2, d.joined)} riders</p>` : ""}
      ${stops}
      <div class="t-actions">
        <button type="button" class="btn ${me.here ? "line" : ""} block" data-act="trip-here" aria-pressed="${!!me.here}">${me.here ? icon("check") + "At the meeting point. Tap to undo" : "I'm at the meeting point"}</button>
        <button type="button" class="btn ok block" data-act="trip-setoff">We're setting off</button>
        <div class="btns"><button type="button" class="btn quiet" data-act="trip-leave-ask">Leave quietly</button>
        <button type="button" class="btn danger" data-act="trip-help">${icon("alert")}I need help</button></div>
      </div>
    </div>
    <aside class="t-side">
      <h2 class="h2">Your group</h2>
      <p class="mute small">${plural(d.joined, "person", "people")}, ${d.here} at the meeting point. Names are only shown inside the group.</p>
      ${memberList(d, false)}
    </aside></div>`;
}

function enRoute(d, me) {
  const steps = journey(d);
  const idx = Math.min(steps.length - 1, Math.floor((now() - d.started) / STEP_MS));
  const sub = (i) => i === 0 ? hhmm(d.started) : "";
  const stops = `<ol class="stops t-line" style="--stroke:${stroke(d)}">${steps.map((s, i) => `<li class="${i < idx ? "done" : i === idx ? "now" : "todo"}"><b>${esc(s)}</b>${sub(i) ? `<span>${sub(i)}</span>` : ""}</li>`).join("")}</ol>`;
  return `<div class="t-wrap">
    <div class="t-main">
      ${head(d, `On the way. Set off at ${hhmm(d.started)}.`)}
      
      ${stops}
      <div class="t-actions">
        <button type="button" class="btn ok block t-big" data-act="trip-home">${icon("home")}I'm home safe</button>
        <div class="btns"><button type="button" class="btn line" data-act="trip-share">${icon("share")}Share my trip</button>
        <button type="button" class="btn danger" data-act="trip-help">${icon("alert")}I need help</button></div>
      </div>
      <p class="note">${icon("clock")}<span>${checkInLine(d)}</span></p>
    </div>
    <aside class="t-side"><h2 class="h2">Check-ins</h2>${memberList(d, true)}</aside></div>`;
}

function homeView(d, me) {
  return `<div class="t-wrap">
    <div class="t-main">
      ${head(d, "")}
      <div class="t-done"><span class="t-done-mark" aria-hidden="true">${icon("check")}</span><div><h2 class="h1">Home safe at ${hhmm(me.home)}</h2><p class="mute">Your group can see that you checked in.</p></div></div>
      <p class="note">${icon("lock")}<span>${S.contact && S.contact.trim() ? `Your trusted contact, ${esc(S.contact.trim())}, is only alerted if you miss a check-in. In this build no message is sent.` : "Add a trusted contact on Safety. It stays on this device. In this build no message is sent."}</span></p>
      <div class="t-actions"><button type="button" class="btn block" data-act="trip-done">Done</button></div>
    </div>
    <aside class="t-side"><h2 class="h2">Group check-ins</h2>${memberList(d, true)}</aside></div>`;
}

Object.assign(ACT, {
  "trip-here": () => { const me = meIn(mine()); return api("here", { on: !(me && me.here) }); },
  "trip-setoff": async () => { const v = await api("setoff"); if (v.ok) toast("Trip started. Check in when you're home."); else if (v.err !== "net") toast(ERR[v.err] || "Couldn't start the trip. Try again."); },
  "trip-home": async () => { const v = await api("home"); if (v.ok) toast("Checked in. Glad you're home."); },
  "trip-done": async () => { await api("leave"); S.tab = "board"; },
  "trip-leave-ask": () => { S.sheet = "trip-leave"; },
  "trip-leave": async () => { const v = await api("leave"); if (v.ok) { S.sheet = null; S.tab = "board"; toast("You left. Nobody was told."); } },
  "trip-help": () => { S.sheet = "trip-help"; },
  "trip-block": async (e) => { const n = e.dataset.n; const v = await api("block", { k: e.dataset.k }); if (v.ok) toast(`${n} is blocked. You won't be matched with them again. Leave quietly if you want out now.`); },
  "trip-share": async () => {
    const d = mine(); if (!d) return;
    const text = `I'm travelling with a sameway group: ${title(d)} leaving ${d.from} at ${hhmm(d.at)}. I'll check in when I'm home.`;
    try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(text); toast("Trip message copied. Paste it to someone you trust."); }
    catch { toast("Couldn't copy on this device."); }
  },
  "trip-report": async () => {
    const t = T(); const v = await api("report", { note: (t.note || "").trim() });
    if (v.ok) { t.note = ""; S.sheet = null; toast("Report logged. In this build reports are stored but nobody is paged."); }
    else if (v.err !== "net") toast(ERR[v.err] || "Couldn't send the report.");
  },
  "trip-name": async (e) => { const name = e.value.trim(); const t = T(); t.name = name; if (name !== S.me.name) await api("name", { name }); t.name = undefined; },
  "trip-reset-ask": () => { T().key = ""; S.sheet = "trip-reset"; },
  "trip-reset": async () => {
    const v = await api("reset", { key: T().key });
    if (v.ok) { T().key = ""; S.sheet = null; S.tab = "board"; toast("Demo data reset."); }
    else if (v.err !== "net") toast(ERR[v.err] || "Couldn't reset.");
  },
});

// ---------- Safety ----------
function mark(k, label, ic) {
  const ok = S.me.verified[k];
  return `<li class="t-mark ${ok ? "ok" : ""}"><span class="t-mark-ic">${icon(ok ? "check" : ic)}</span><b>${label}</b><span>${ok ? "Verified" : "Not yet"}</span></li>`;
}
const PROMISES = [
  ["Verified three ways", "Government ID, a live face check matched to it, and a valid ticket or travel card, before anyone can join a group."],
  ["Private until you join", "Departures show times, routes, headcounts and an anonymous gender mix. Names appear only inside your group."],
  ["Fixed leave times", "Groups leave on the minute, so you can still make your train if nobody else joins."],
  ["Quiet exit", "Leave or block and nobody is told."],
  ["Women & non-binary groups", "Hidden from men, and checked against verified ID, not a box ticked at join time."],
  ["Open until home", "A trip stays open until you check in. Miss it and sameway asks you once, then alerts your trusted contact."],
];

VIEWS.safety = () => {
  const blocked = (mine() && mine().members || []).filter((m) => m.blocked && !m.me).length;
  return `<div class="t-safety">
    <div class="page-head"><div><h1 class="h1">Safety</h1><p>Help, your trusted contact and how sameway keeps you private.</p></div></div>
    <section class="t-sos" aria-labelledby="t-sos-h">
      <h2 class="h2" id="t-sos-h">In immediate danger, call 999</h2>
      <div class="t-sos-btns">
        <a class="btn danger fill block" href="tel:999">${icon("phone")}Call 999</a>
        <a class="btn line block" href="sms:61016">${icon("alert")}Text BTP on 61016</a>
      </div>
      <p class="small">British Transport Police: text 61016 if you're on a train or at a station. Public emergency numbers, free to use.</p>
    </section>
    <div class="t-cols">
      <section class="t-sec"><h2 class="h2">You</h2>
        <div class="field"><label for="t-contact">Trusted contact</label>
          <input id="t-contact" class="input" data-model="contact" data-rerender autocomplete="off" maxlength="40" placeholder="Name or phone number" value="${esc(S.contact)}">
          <small>Stays on this device. It is never sent to the departures board or to your group.</small></div>
        <div class="field"><label for="t-name">First name shown inside your group</label>
          <input id="t-name" class="input" data-model="ui.trip.name" data-change="trip-name" autocomplete="off" maxlength="20" placeholder="e.g. Alex" value="${esc(T().name ?? S.me.name)}"></div>
        <h3 class="h3 t-sub">Verification ${isVerified() ? "" : `<span class="mute small">(${verifiedCount()} of 3)</span>`}</h3>
        <ul class="t-marks">${mark("id", "ID", "id")}${mark("face", "Face", "face")}${mark("ticket", "Ticket", "ticket")}</ul>
        <button type="button" class="btn line sm" data-act="tab" data-v="verify">${isVerified() ? "Review verification" : "Finish verification"}</button>
      </section>
      <section class="t-sec"><h2 class="h2">How sameway protects you</h2>
        <ul class="t-promises">${PROMISES.map(([h, p]) => `<li><b>${h}</b><span>${p}</span></li>`).join("")}</ul>
      </section>
    </div>
    <section class="t-sec t-report"><h2 class="h2">Report a concern</h2>
      <p class="mute">Tell us about someone or something that didn't feel right. The person isn't told who reported.</p>
      <div class="row-gap"><button type="button" class="btn line" data-act="trip-help">${icon("alert")}Report a concern</button></div>
      <h3 class="h3 t-sub">Blocked people</h3>
      <p class="mute small">Blocking is per person and stays for this device's account. They aren't told, and you can block someone from the member list on My trip.${blocked ? ` You have blocked ${plural(blocked, "person", "people")} in your current group.` : ""}</p>
    </section>
    <footer class="t-foot"><button type="button" class="linkbtn" data-act="trip-reset-ask">Reset demo data (developer control)</button></footer>
  </div>`;
};

// ---------- Sheets ----------
SHEETS["trip-help"] = () => {
  const t = T();
  return `<h2 id="sheet-title">What do you need?</h2>
    <a class="btn danger fill block" href="tel:999">${icon("phone")}In danger? Call 999</a>
    <a class="btn line block" href="sms:61016">${icon("alert")}Text British Transport Police: 61016</a>
    <p class="small mute">61016 works on trains and at stations.</p>
    <div class="field"><label for="t-note">Tell sameway about a concern (optional note)</label>
      <textarea id="t-note" class="input" rows="3" maxlength="200" data-model="ui.trip.note" placeholder="What happened?">${esc(t.note)}</textarea>
      <small>The person isn't told who reported. In this build reports are stored but nobody is paged.</small></div>
    <button type="button" class="btn block" data-act="trip-report">Send report</button>
    ${mine() ? '<button type="button" class="btn quiet block" data-act="trip-leave-ask">Leave this group quietly</button>' : ""}`;
};
SHEETS["trip-leave"] = () => `<h2 id="sheet-title">Leave this group?</h2>
  <p class="mute">Nobody is told. Your spot is released and you can join another group at any time.</p>
  <button type="button" class="btn block" data-act="trip-leave">Leave quietly</button>
  <button type="button" class="btn quiet block" data-act="close">Stay in the group</button>`;
SHEETS["trip-reset"] = () => `<h2 id="sheet-title">Reset demo data</h2>
  <p class="mute">Developer control for this demo. Clears every group and restores the sample departures.</p>
  <div class="field"><label for="t-key">Reset key</label><input id="t-key" class="input" data-model="ui.trip.key" data-enter="trip-reset" autocomplete="off" value="${esc(T().key)}" autofocus></div>
  <button type="button" class="btn danger block" data-act="trip-reset">Reset demo data</button>`;
