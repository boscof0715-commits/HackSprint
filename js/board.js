// sameway: Departures screen (filters, route strip, list, detail, start a group).
import {
  S, VIEWS, SHEETS, ACT, RESUME, MIN, MODES, TRACK_MODES, ERR,
  esc, hhmm, until, mins, now, title, stroke, icon, plural, fareEach, api, toast, render,
  isVerified, verifiedCount, requireVerified, mine, D, isWide, poll, pic, gbp, shrink,
} from "./core.js";

const B = (S.ui.board = { draft: null, busy: "", opened: false });

// ---------- helpers ----------
const mixText = (m) => [m.w && `${m.w} W`, m.nb && `${m.nb} NB`, m.m && `${m.m} M`].filter(Boolean).join(" · ");
const clip = (s, n) => (s.length > n ? s.slice(0, Math.max(1, n - 1)).trimEnd() + "…" : s);
const GENDER_CHIPS = [["any", "Any"], ["w", "Women"], ["nb", "Non-binary"], ["m", "Men"]];
const WITHIN = [15, 30, 60];

function passes(d) {
  const f = S.filters, x = d.mix || { w: 0, m: 0, nb: 0 };
  if (f.gender === "w" && !(d.wnb || (x.m === 0 && x.w + x.nb > 0))) return false;
  if (f.gender === "nb" && !(x.nb > 0)) return false;
  if (f.gender === "m" && !(x.m > 0)) return false;
  if (f.modes.length && !f.modes.includes(d.mode)) return false;
  if (f.within && mins(d.at) > f.within) return false;
  if (f.stepfree && !d.stepfree) return false;
  if (f.wnbOnly && !d.wnb) return false;
  return true;
}
const trackDeps = () => S.deps.filter((d) => d.track === S.track).sort((a, b) => a.at - b.at);
const filterCount = () => { const f = S.filters; return (f.gender !== "any") + (f.modes.length > 0) + (f.within > 0) + f.stepfree + f.wnbOnly; };

// ---------- filters ----------
function filtersHTML() {
  const f = S.filters, n = filterCount();
  const gender = GENDER_CHIPS.map(([k, l]) => `<button type="button" class="chip" data-act="board-g" data-v="${k}" aria-pressed="${f.gender === k}">${l}</button>`).join("");
  const modes = TRACK_MODES[S.track].map((k) => `<button type="button" class="chip" data-act="board-mode" data-v="${k}" aria-pressed="${f.modes.includes(k)}"><span class="b-dash" style="background:var(${MODES[k].css})"></span>${MODES[k].label}</button>`).join("");
  const within = WITHIN.map((m) => `<button type="button" class="chip" data-act="board-within" data-v="${m}" aria-pressed="${f.within === m}">${m} min</button>`).join("");
  return `<section class="b-filters" aria-label="Filters">
    <div class="b-frow"><span class="b-flabel" id="b-fl-g">Travelling with</span>
      <div class="b-chips" role="group" aria-labelledby="b-fl-g">${gender}<button type="button" class="chip" data-act="board-wnb" aria-pressed="${f.wnbOnly}">Women &amp; non-binary groups</button></div>
      ${n ? `<button type="button" class="linkbtn b-clear" data-act="board-clear">Clear ${n === 1 ? "filter" : `${n} filters`}</button>` : ""}
    </div>
    <div class="b-scroll" role="group" aria-label="Mode, time and access">
      ${modes}<span class="b-sep" aria-hidden="true"></span>
      <span class="b-flabel" id="b-fl-w">Leaving within</span>${within}<span class="b-sep" aria-hidden="true"></span>
      <button type="button" class="chip" data-act="board-sf" aria-pressed="${f.stepfree}">${icon("stepfree")}Step-free</button>
    </div>
  </section>`;
}

function verifHTML() {
  if (isVerified()) return `<div class="b-verif ok">${icon("shieldok")}<span>Verified three ways</span></div>`;
  const v = S.me.verified;
  const it = (k, l) => `<span class="b-vi ${v[k] ? "ok" : "pend"}">${icon(v[k] ? "check" : "clock")}${l}${v[k] ? "" : " pending"}</span>`;
  return `<div class="b-verif"><b>Verified:</b>${it("id", "ID")}${it("face", "Face")}${it("ticket", "Ticket")}<button type="button" class="linkbtn" data-act="tab" data-v="verify">Finish verifying</button></div>`;
}

// ---------- route strip ----------
function strip(list) {
  const wide = isWide(), W = wide ? 700 : 358, t0 = now();
  const items = list.slice(0, 6);
  if (!items.length) return "";
  const up = [], down = [];
  items.forEach((d, i) => (i % 2 ? down : up).push(d));          // time order, alternating sides
  const m = Math.max(up.length, down.length), laneMax = 22 + 27 * (m - 1);
  const half = Math.max(laneMax + 20, 62), H = half * 2 + 26, Ty = half;
  const XT = W - (wide ? 210 : 136), x0 = 20;
  const dxMax = laneMax - 8 + 0, axEnd = XT - dxMax - 10, aw = axEnd - x0;
  // time axis: nice step so there are at most 5 intervals
  const need = Math.max(60, (Math.max(...items.map((d) => d.at)) - t0) / MIN);
  const step = [15, 30, 60, 120, 180, 240, 360, 720, 1440].find((s) => need / s <= 5) || 1440;
  // ticks sit on round London clock times (e.g. 06:00, 12:00), not "now + n"
  const [hh, mm] = hhmm(t0).split(":").map(Number), first = (step - ((hh * 60 + mm) % step)) % step || step;
  const n = Math.max(1, Math.ceil((need - first) / step) + 1), span = first + (n - 1) * step;
  const X = (t) => Math.min(axEnd, Math.max(x0 + 20, x0 + ((t - t0) / MIN / span) * aw));
  const froms = {}; list.forEach((d) => (froms[d.from] = (froms[d.from] || 0) + 1));
  const origin = Object.keys(froms).sort((a, b) => froms[b] - froms[a])[0] || "Near you";
  const maxCh = wide ? 26 : 19, ph = wide ? 24 : 12;

  let grid = "", notch = "";
  for (let k = 0; k <= n; k++) {
    const off = k === 0 ? 0 : first + (k - 1) * step;
    const x = x0 + (off / span) * aw;
    if (k === 1 && x - x0 < 52) continue;                        // too close to "now" to label cleanly
    const lab = k === 0 ? "now" : hhmm(t0 + off * MIN);
    const show = k === 0 || wide || n <= 4 || k % 2 === 0;
    grid += `<path d="M${x.toFixed(1)} 4V${H - 18}" class="b-grid"/>${show ? `<text x="${x.toFixed(1)}" y="${H - 4}" class="b-tick" text-anchor="${k === 0 ? "start" : "middle"}">${lab}</text>` : ""}`;
    notch += `<path d="M${x.toFixed(1)} ${Ty - 4}v8" class="b-notch"/>`;
  }
  const sides = [[up, -1], [down, 1]];
  let br = "", anySel = false;
  for (const [arr, s] of sides) {
    arr.forEach((d, j) => {
      const k = arr.length - 1 - j;                              // 0 = innermost lane (latest peel)
      const a = 8 + 5 * k, Ya = Ty + s * a, YL = Ty + s * (22 + 27 * k);
      const px = X(d.at), dy = Math.abs(YL - Ya), c = stroke(d);
      const sel = S.sel === d.id; anySel = anySel || sel;
      const path = `M${x0} ${Ya}H${px.toFixed(1)}l${dy} ${YL - Ya}H${XT}`;
      const hit = `M${px.toFixed(1)} ${Ya}l${dy} ${YL - Ya}H${XT}`;
      const meta = `${hhmm(d.at)} · ${d.line && d.line.length <= 6 ? d.line : MODES[d.mode].label}`;
      br += `<g class="b-br${sel ? " sel" : ""}" data-act="board-sel" data-id="${esc(d.id)}" style="--c:${c}">
        <path d="${path}" class="b-bl"/><path d="${hit}" class="b-hit"/>
        <circle cx="${XT}" cy="${YL}" r="5.5" class="b-term"/>
        <text x="${XT + 11}" y="${YL - 1.5}" class="b-dst">${esc(clip(d.to, maxCh))}</text>
        <text x="${XT + 11}" y="${YL + 11.5}" class="b-meta">${esc(clip(meta, maxCh + 4))}</text></g>`;
    });
  }
  const label = `Departures from ${origin} over the next ${span >= 120 ? Math.round(span / 60) + " hours" : span + " minutes"}: ` + items.map((d) => `${title(d)} at ${hhmm(d.at)}`).join("; ");
  return `<figure class="b-strip${anySel ? " has-sel" : ""}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" style="max-width:${W * (wide ? 1.4 : 1.5)}px">
    ${grid}
    <path d="M${x0} ${Ty}H${axEnd.toFixed(1)}" class="b-trunk"/>${notch}
    ${br}
    <circle cx="${x0}" cy="${Ty}" r="9" class="b-origin"/>
    <text x="4" y="12" class="b-ofrom">${esc(clip(origin, ph))}</text>
    <text x="4" y="25" class="b-meta">now ${hhmm(t0)}</text>
  </svg>${list.length > 6 ? `<figcaption class="b-cap">Showing the next 6 of ${list.length} departures. The list has all of them.</figcaption>` : ""}</figure>`;
}

// ---------- list ----------
function rowHTML(d) {
  const sel = S.sel === d.id, c = stroke(d);
  const tags = [
    d.mine ? `<span class="tag ok">${icon("check")}You're in</span>` : "",
    d.requested ? `<span class="tag warn">${icon("clock")}Request pending</span>` : "",
    d.need && !d.mine ? `<span class="tag mute">Needs ${d.need} more</span>` : "",
    d.wnb ? `<span class="tag wnb">Women &amp; non-binary only</span>` : "",
    d.stepfree ? `<span class="tag sf">${icon("stepfree")}Step-free</span>` : "",
    d.recurring ? `<span class="tag mute">${esc(d.recurring)}</span>` : "",
    d.mode === "cab" && d.cap ? `<span class="b-seats">${d.joined} of ${d.cap} seats${d.fare ? ` · about £${fareEach(d)} each` : ""}</span>` : "",
    d.sample ? `<span class="b-sample">Sample</span>` : "",
  ].join("");
  return `<li><button type="button" class="b-row${d.mine ? " mine" : ""}" data-act="board-sel" data-id="${esc(d.id)}" aria-pressed="${sel}" style="--c:${c}">
    <span class="b-seg" aria-hidden="true"></span>
    <span class="b-when"><span class="b-time time">${hhmm(d.at)}</span><span class="b-until">${until(d.at)}</span></span>
    <span class="b-main"><span class="b-dest">${esc(title(d))}</span><span class="b-meet">Meet ${esc(d.meet || d.from)}</span>${tags ? `<span class="b-tags">${tags}</span>` : ""}</span>
    <span class="b-count"><b>${d.joined}</b><span>going</span>${mixText(d.mix || {}) ? `<span class="b-mix">${mixText(d.mix)}</span>` : ""}</span>
  </button></li>`;
}

// ---------- detail ----------
function detailHTML(d, inSheet) {
  const full = d.cap && d.joined >= d.cap, c = stroke(d), cur = mine();
  const meetHasFrom = d.meet && d.from && d.meet.toLowerCase().includes(d.from.toLowerCase());
  const seats = d.cap ? `${d.joined} of ${d.cap} seats${d.fare ? ` · about £${fareEach(d)} each` : ""}` : "";
  const stops = `<ol class="stops" style="--stroke:${c}">
    <li><b>Meet at ${esc(d.meet || d.from)}</b><span>Group leaves at ${hhmm(d.at)}</span></li>
    ${meetHasFrom ? "" : `<li><b>${esc(d.from)}</b><span>${esc(MODES[d.mode].label)}${d.line ? " · " + esc(d.line) : ""}</span></li>`}
    <li><b>${esc(d.to)}</b><span>Arrive together, then check in home</span></li></ol>`;
  // Shared cab: the leader's screenshot of the quoted price, and what each rider pays.
  const cabFare = d.mode === "cab" && d.fare;
  const shot = cabFare ? pic("getshot", d.id, isVerified() && d.hasShot ? 1 : 0) : "";
  const fareBlock = !cabFare ? "" : `<div class="x-fare">${shot ? `<img class="x-shot" src="${esc(shot)}" alt="The leader's screenshot of the quoted cab price">` : `<p class="note">${icon("lock")}<span>${isVerified() ? "Loading the leader's price screenshot." : "Verify to see the leader's screenshot of the quoted price."}</span></p>`}
    <dl class="kv"><dt>Quoted price</dt><dd>${gbp(d.fare)}, from the leader's screenshot</dd><dt>Your share</dt><dd>${gbp(d.fare / Math.max(2, d.joined + (d.mine ? 0 : 1)))} each with ${Math.max(2, d.joined + (d.mine ? 0 : 1))} riders</dd></dl></div>`;
  let cta;
  if (d.mine) cta = `<button type="button" class="btn block" data-act="tab" data-v="trip">Open my trip</button>`;
  else if (d.requested) cta = `<button type="button" class="btn block" disabled>${icon("clock")}Request sent, waiting for the leader</button><button type="button" class="btn quiet block" data-act="board-cancel">Cancel my request</button>`;
  else if (full) cta = `<button type="button" class="btn block" disabled>Group is full</button>`;
  else if (!isVerified()) cta = `<button type="button" class="btn block" data-act="board-join" data-id="${esc(d.id)}">${icon("shield")}Verify to join</button><p class="b-hint">${verifiedCount()} of 3 checks done</p>`;
  else cta = `<button type="button" class="btn block${B.busy === d.id ? " busy" : ""}" data-act="board-join" data-id="${esc(d.id)}">${cabFare ? `Authorise up to ${gbp(d.maxShare)} and ask to join` : "Ask to join"}</button>
    ${cabFare ? `<p class="b-hint">You're charged your exact share when the cab sets off, and nothing if you're declined or leave first. Simulated payment: no money moves.</p>` : ""}${cur ? `<p class="b-hint">If the leader accepts, you'll leave your current group quietly.</p>` : ""}`;
  return `<div class="b-detail" style="--c:${c}">
    <div class="b-dhead"><h2 class="h2"${inSheet ? ' id="sheet-title"' : ""}>${esc(title(d))}</h2>${d.sample ? `<span class="b-sample">Sample</span>` : ""}</div>
    <div class="b-dwhen"><span class="b-bigtime time">${hhmm(d.at)}</span><span class="b-until">${until(d.at)}</span></div>
    <div class="b-tags">${d.wnb ? `<span class="tag wnb">Women &amp; non-binary only</span>` : ""}${d.stepfree ? `<span class="tag sf">${icon("stepfree")}Step-free</span>` : ""}${d.recurring ? `<span class="tag mute">${esc(d.recurring)}</span>` : ""}</div>
    <dl class="kv">
      <dt>Mode</dt><dd class="b-dmode">${icon(MODES[d.mode].icon)}<span>${esc(MODES[d.mode].label)}${d.line ? ", " + esc(d.line) : ""}</span></dd>
      <dt>Leaves</dt><dd>${hhmm(d.at)}, ${until(d.at)}</dd>
      <dt>Meet</dt><dd>${esc(d.meet || d.from)}</dd>
      <dt>From</dt><dd>${esc(d.from)}</dd>
      ${d.info ? `<dt>Route note</dt><dd>${esc(d.info)}</dd>` : ""}
      <dt>Group</dt><dd>${d.joined} going${mixText(d.mix || {}) ? " · " + mixText(d.mix) : ""}</dd>
      ${seats ? `<dt>Seats</dt><dd>${seats}</dd>` : ""}
      ${d.recurring ? `<dt>Repeats</dt><dd>${esc(d.recurring)}</dd>` : ""}
    </dl>
    ${stops}
    ${fareBlock}
    <p class="note">${icon("eyeoff")}<span>This is a private group. The leader sees your first name, your face-check photo and your ticket, then accepts or declines. Everyone inside has passed ID, face and ticket checks.</span></p>
    ${d.need && !d.mine ? `<p class="note">${icon("people")}<span>Groups set off once three people are in, or as a pair only when both agree.</span></p>` : ""}
    ${d.flagged ? `<p class="note bad">${icon("block")}<span>Someone you blocked is in this group. Only you can see this.</span></p>` : ""}
    ${d.wnb && S.me.gender === "" ? `<p class="note warn">${icon("alert")}<span>Women &amp; non-binary only. You confirm your gender during verification; it is never shown to the group.</span></p>` : ""}
    <div class="b-cta">${cta}</div>
  </div>`;
}

function paneHTML() {
  const d = S.sel && D(S.sel);
  if (d) return detailHTML(d, false);
  return `<div class="b-detail">
    <h2 class="h2">How joining works</h2>
    <p class="mute">Pick a departure on the left to see where to meet and who is going.</p>
    <ol class="stops" style="--stroke:var(--rule)">
      <li><b>Verify three ways</b><span>Government ID, a live face check and your ticket or travel card.</span></li>
      <li><b>Join a group</b><span>You see times, routes and headcounts. Names appear once you are in.</span></li>
      <li><b>Travel together, check in home</b><span>Meet at the stop, set off at the leave time, then tell the group you're home.</span></li>
    </ol>
  </div>`;
}

// ---------- view ----------
VIEWS.board = () => {
  if (S.sel && !D(S.sel)) S.sel = null;
  if (!isWide() && B.opened && S.sheet !== "board-detail") { S.sel = null; B.opened = false; }
  if (S.sheet === "board-detail" && !(S.sel && D(S.sel))) S.sheet = null;
  const wide = isWide();
  const all = trackDeps(), list = all.filter(passes);
  if (wide && !S.sel && list.length) S.sel = list[0].id;   // desktop: the pane always shows the next departure
  const people = list.reduce((a, d) => a + d.joined, 0);
  const sub = !S.loaded ? "Finding departures near you" : list.length ? `${plural(list.length, "group", "groups")} · ${plural(people, "person", "people")} travelling` : "Nothing leaving yet";
  const startBtn = `<button type="button" class="btn line b-start-top" data-act="board-create-open">${icon("plus")}Start a group</button>`;
  let body;
  if (!S.loaded) body = S.failed
    ? `<div class="note warn" role="alert">${icon("alert")}<span>Can't reach sameway yet. We'll keep trying, or <button type="button" class="linkbtn" data-act="board-retry">retry now</button>.</span></div>`
    : `<div aria-busy="true" aria-label="Loading departures"><div class="skel"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>`;
  else if (!list.length) body = `<div class="empty">
      <h2 class="h3">${all.length ? "No groups match these filters" : "Nothing is leaving on this track yet"}</h2>
      <p>${all.length ? "Try fewer filters, or start a group and let others find you." : "Be the first: set a time and a meeting point, and verified people going your way can join."}</p>
      <div class="row-gap">${all.length ? `<button type="button" class="btn quiet" data-act="board-clear">Clear filters</button>` : ""}<button type="button" class="btn line" data-act="board-create-open">${icon("plus")}Start a group</button></div></div>`;
  else body = `${strip(list)}<ul class="b-list">${list.map(rowHTML).join("")}</ul>
      <button type="button" class="b-new" data-act="board-create-open">${icon("plus")}Start a group</button>`;
  const failedNote = S.loaded && S.failed ? `<p class="note warn">${icon("alert")}<span>Showing the last update. Trying again.</span></p>` : "";
  return `<div class="b-wrap${wide ? " wide" : ""}">
    <div class="b-left">
      <div class="page-head"><div><h1 class="h1">Leaving near you</h1><p>${sub}</p></div>${wide ? startBtn : ""}</div>
      ${filtersHTML()}${verifHTML()}${failedNote}${body}
    </div>
    ${wide ? `<aside class="b-pane" aria-label="Departure detail">${paneHTML()}</aside>` : ""}
  </div>`;
};

SHEETS["board-detail"] = () => { const d = S.sel && D(S.sel); return d ? detailHTML(d, true) : ""; };

// ---------- create sheet ----------
const blankDraft = () => ({ track: S.track, mode: TRACK_MODES[S.track][0], line: "", from: "", to: "", inMin: "15", recurring: false, meet: "", info: "", stepfree: false, wnb: false, tried: false, err: "", fare: "", shot: "" });
const fareNum = (x) => parseFloat(String(x.fare).replace(/[£,\s]/g, ""));
const LINE_PH = { nightbus: "e.g. N29", bus: "e.g. 73", nighttube: "e.g. Northern line northbound", tube: "e.g. Victoria line southbound", rail: "e.g. Overground" };

SHEETS["board-create"] = () => {
  const x = B.draft || (B.draft = blankDraft());
  const noLine = x.mode === "walk" || x.mode === "cab";
  const canWnb = S.me.gender === "w" || S.me.gender === "nb";
  const wnbWhy = S.me.gender === "m" ? "Only women and non-binary people can start these groups." : "Your verified ID sets this. Finish verifying first.";
  const bad = (k) => x.tried && !x[k].trim();
  const seg = ["commute", "late"].map((k) => `<button type="button" class="seg-btn" data-act="board-d-track" data-v="${k}" aria-pressed="${x.track === k}">${icon(k === "late" ? "moon" : "sun")}<span>${k === "late" ? "Late night" : "Commute"}</span></button>`).join("");
  const modes = TRACK_MODES[x.track].map((k) => `<button type="button" class="chip" data-act="board-d-mode" data-v="${k}" aria-pressed="${x.mode === k}"><span class="b-dash" style="background:var(${MODES[k].css})"></span>${MODES[k].label}</button>`).join("");
  const opts = [10, 15, 20, 30, 45, 60, 90].map((m) => `<option value="${m}"${String(x.inMin) === String(m) ? " selected" : ""}>${m} min</option>`).join("");
  return `<h2 id="sheet-title">Start a group</h2>
    <p class="mute small">Put a departure on the board. You lead the group: verified people going your way ask to join, and you accept or decline each one.</p>
    <form class="b-form" onsubmit="return false" novalidate>
      <div class="field"><span id="b-l-track">Track</span><div class="seg" role="group" aria-labelledby="b-l-track" style="align-self:start">${seg}</div></div>
      <div class="field"><span id="b-l-mode">How you're going</span><div class="b-chips wrap" role="group" aria-labelledby="b-l-mode">${modes}</div></div>
      ${noLine ? "" : `<div class="field"><label for="b-f-line">Line or route</label><input class="input" id="b-f-line" data-model="ui.board.draft.line" value="${esc(x.line)}" placeholder="${LINE_PH[x.mode] || ""}" maxlength="40" autocomplete="off"></div>`}
      <div class="b-two">
        <div class="field"><label for="b-f-from">From</label><input class="input" id="b-f-from" data-model="ui.board.draft.from" data-rerender value="${esc(x.from)}" placeholder="e.g. Old Street" maxlength="60" autocomplete="off" aria-invalid="${bad("from")}" ${bad("from") ? 'aria-describedby="b-e-from"' : ""}>${bad("from") ? `<small class="b-err" id="b-e-from">Add where you're starting.</small>` : ""}</div>
        <div class="field"><label for="b-f-to">To</label><input class="input" id="b-f-to" data-model="ui.board.draft.to" data-rerender value="${esc(x.to)}" placeholder="e.g. Walthamstow Central" maxlength="60" autocomplete="off" aria-invalid="${bad("to")}" ${bad("to") ? 'aria-describedby="b-e-to"' : ""}>${bad("to") ? `<small class="b-err" id="b-e-to">Add where you're going.</small>` : ""}</div>
      </div>
      ${x.mode === "cab" ? `<div class="field"><label for="b-f-fare">Quoted price for the whole cab, in pounds</label><input class="input" id="b-f-fare" inputmode="decimal" data-model="ui.board.draft.fare" data-rerender value="${esc(x.fare)}" placeholder="e.g. 28.50" autocomplete="off" aria-invalid="${x.tried && !(fareNum(x) >= 3)}">
        <small>You book and pay the cab in your own app. Riders see your screenshot, and their shares are paid back to you at set-off.</small></div>
        ${x.shot ? `<img class="x-shot" src="${esc(x.shot)}" alt="Your screenshot of the quoted price">` : ""}
        <label class="btn line block x-up">${icon("upload")}<span>${x.shot ? "Change screenshot" : "Add screenshot of the quoted price"}</span><input class="x-file" type="file" accept="image/*" data-change="board-shot"></label>` : ""}
      <div class="field"><label for="b-f-in">Leaving in</label><select class="input" id="b-f-in" data-model="ui.board.draft.inMin">${opts}</select></div>
      ${x.track === "commute" ? `<label class="check"><input type="checkbox" data-model="ui.board.draft.recurring"${x.recurring ? " checked" : ""}><span>Repeat on weekdays<small>Regular companions for the same trip every weekday.</small></span></label>` : ""}
      <div class="field"><label for="b-f-meet">Meeting point</label><input class="input" id="b-f-meet" data-model="ui.board.draft.meet" value="${esc(x.meet)}" placeholder="e.g. Old Street, exit 2" maxlength="80" autocomplete="off"></div>
      <div class="field"><label for="b-f-info">Route note <small>(optional)</small></label><input class="input" id="b-f-info" data-model="ui.board.draft.info" value="${esc(x.info)}" placeholder="e.g. Top deck, front seats" maxlength="100" autocomplete="off"></div>
      <label class="check"><input type="checkbox" data-model="ui.board.draft.stepfree"${x.stepfree ? " checked" : ""}><span>Step-free route</span></label>
      <label class="check"><input type="checkbox" data-model="ui.board.draft.wnb"${x.wnb && canWnb ? " checked" : ""}${canWnb ? "" : " disabled"}><span>Women &amp; non-binary only<small>${canWnb ? "Hidden from everyone whose verified ID doesn't match." : wnbWhy}</small></span></label>
      ${x.err ? `<p class="note bad" role="alert">${icon("alert")}<span>${esc(x.err)}</span></p>` : ""}
      <button type="button" class="btn block${B.busy === "create" ? " busy" : ""}" data-act="board-create-submit">Put it on the board</button>
    </form>`;
};

function openCreate() {
  if (!B.draft) B.draft = blankDraft();
  S.sheet = "board-create";
}

// ---------- actions ----------
// Joining is a request: the group leader accepts or declines it.
async function doJoin(id) {
  const d = D(id);
  B.busy = id; render();
  const r = await api("request", { id, auth: !!(d && d.mode === "cab" && d.fare) });
  B.busy = "";
  if (r.ok) { S.sel = null; S.sheet = null; B.opened = false; S.tab = "trip"; toast("Request sent. The group leader decides who joins."); }
  else toast(ERR[r.err] || ERR.bad);
}

Object.assign(ACT, {
  "board-g": (e) => { S.filters.gender = S.filters.gender === e.dataset.v ? "any" : e.dataset.v; },
  "board-mode": (e) => { const m = S.filters.modes, k = e.dataset.v; S.filters.modes = m.includes(k) ? m.filter((x) => x !== k) : [...m, k]; },
  "board-within": (e) => { const v = +e.dataset.v; S.filters.within = S.filters.within === v ? 0 : v; },
  "board-sf": () => { S.filters.stepfree = !S.filters.stepfree; },
  "board-wnb": () => { S.filters.wnbOnly = !S.filters.wnbOnly; },
  "board-clear": () => { S.filters = { gender: "any", modes: [], within: 0, stepfree: false, wnbOnly: false }; },
  "board-sel": (e) => {
    const id = e.dataset.id;
    if (isWide()) S.sel = S.sel === id && e.classList.contains("b-row") ? null : id;
    else { S.sel = id; B.opened = true; S.sheet = "board-detail"; }
  },
  "board-retry": () => poll(),
  "board-cancel": async () => { S.me.pendingId = null; const r = await api("cancel"); if (r.ok) toast("Request cancelled."); },
  "board-shot": async (el) => {
    const f = el.files && el.files[0]; el.value = ""; if (!f || !B.draft) return;
    try { B.draft.shot = await shrink(f, 900, 0.7); } catch { toast("That image didn't work. Try another screenshot."); }
  },
  "board-join": (e) => {
    const id = e.dataset.id;
    if (!requireVerified({ join: id })) return;
    return doJoin(id);
  },
  "board-create-open": () => { if (requireVerified({ create: true })) openCreate(); },
  "board-d-track": (e) => { const x = B.draft; x.track = e.dataset.v; if (!TRACK_MODES[x.track].includes(x.mode)) x.mode = TRACK_MODES[x.track][0]; if (x.track !== "commute") x.recurring = false; },
  "board-d-mode": (e) => { B.draft.mode = e.dataset.v; },
  "board-create-submit": async () => {
    const x = B.draft; x.tried = true; x.err = "";
    if (!x.from.trim() || !x.to.trim()) return;
    if (x.mode === "cab" && !(fareNum(x) >= 3 && fareNum(x) <= 500)) { x.err = ERR.fare; return; }
    if (x.mode === "cab" && !x.shot) { x.err = ERR.shot; return; }
    const canWnb = S.me.gender === "w" || S.me.gender === "nb";
    const inMin = +x.inMin || 15, noLine = x.mode === "walk" || x.mode === "cab";
    B.busy = "create"; render();
    const r = await api("create", {
      track: x.track, mode: x.mode, line: noLine ? "" : x.line.trim(), from: x.from.trim(), to: x.to.trim(), inMin,
      meet: x.meet.trim(), info: x.info.trim(), stepfree: !!x.stepfree, wnb: !!(x.wnb && canWnb),
      recurring: x.track === "commute" && x.recurring ? "Weekdays" : "",
      fare: x.mode === "cab" ? fareNum(x) : 0, shot: x.mode === "cab" ? x.shot : "",
    });
    B.busy = "";
    if (r.ok) { S.sheet = null; B.draft = null; S.sel = null; S.tab = "trip"; toast(`Your group is on the board. You're the leader. It leaves at ${hhmm(now() + inMin * MIN)}.`); }
    else { x.err = ERR[r.err] || ERR.bad; toast(x.err); }
  },
});

// After verification completes, bring the user back to the thing they wanted, one tap from done.
RESUME.join = (id) => {
  S.tab = "board";
  const d = D(id);
  if (!d) { toast(ERR.gone); return; }
  S.sel = id;
  if (!isWide()) { B.opened = true; S.sheet = "board-detail"; }
  render();
};
RESUME.create = () => { S.tab = "board"; openCreate(); render(); };

// Re-render when crossing the desktop breakpoint (strip geometry and pane depend on it).
try { matchMedia("(min-width: 960px)").addEventListener("change", () => render()); } catch {}
