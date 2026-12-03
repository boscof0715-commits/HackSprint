// sameway Verify: the hub (three checks drawn as a line of stops) and the ID / face / ticket flows.
// The checks are SIMULATED in this build. Captures stay in memory (object URLs) and are never uploaded.
// The server only receives: verify {kind:"id",name,gender}, verify {kind:"face"}, verify {kind:"ticket",ticketType}, unverify.
import { S, VIEWS, SHEETS, ACT, AFTER, ERR, GENDERS, api, icon, esc, isVerified, verifiedCount, resumePending, render, shrink } from "./core.js";

const DOCS = [["passport", "Passport"], ["licence", "UK driving licence"], ["idcard", "BRP / national ID card"]];
const TICKETS = [
  ["contactless", "Contactless card or device", "Bank card, phone or watch you tap in with"],
  ["oyster", "Oyster card", "Pay as you go or with a Travelcard on it"],
  ["travelcard", "Travelcard or season ticket", "Paper, card or app"],
  ["rail", "Rail ticket (paper or e-ticket)", "Single, return or advance"],
];
const FACE_MS = 6000;
const PROMPTS = [[0, "Look straight ahead"], [.25, "Turn slowly left"], [.5, "Turn slowly right"], [.75, "Hold still"]];
const CAM_MSG = {
  denied: "Camera access was blocked. Allow the camera for this site in your browser settings, then try again.",
  none: "We couldn't find a camera on this device.",
  insecure: "The camera needs a secure (https) connection.",
  unsupported: "This browser can't open the camera.",
  other: "The camera wouldn't start. Another app may be using it.",
};

// ---------- module-level (non-rendered) handles ----------
let stream = null, camToken = 0, timer = 0, runId = 0, faceRun = false, lastFocus = "";
const v = () => (S.ui.verify ||= { step: null, errs: {} });
const label = (list, k) => (list.find((x) => x[0] === k) || [])[1] || "";

function stopCam() {
  camToken++;
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  const el = document.getElementById("v-video"); if (el) el.srcObject = null;
  const V = S.ui.verify; if (V && (V.cam === "live" || V.cam === "starting")) V.cam = "off";
}
function revokePhoto() { const V = v(); if (V.photo) { URL.revokeObjectURL(V.photo); V.photo = ""; } }
function clearRun() { runId++; clearTimeout(timer); faceRun = false; }
function closeFlow() {
  stopCam(); revokePhoto(); clearRun();
  const V = v(); const keep = V.docLabel;
  Object.assign(S.ui.verify, { step: null, stage: null, mode: null, cam: "off", camErr: "", errs: {}, busy: false, name: "", gender: "", dob: "", docType: "", ticketType: "", digits: "", ref: "", retry: "", labels: [], prog: 0, docLabel: keep });
}
function go(stage, extra = {}) { const V = v(); V.stage = stage; V.errs = {}; Object.assign(V, extra); }

// ---------- camera ----------
async function startCam(facing) {
  const V = v(); stopCam(); const my = camToken;
  V.cam = "starting"; V.camErr = ""; render();
  const md = navigator.mediaDevices;
  if (!md || !md.getUserMedia) { V.cam = "err"; V.camErr = window.isSecureContext ? "unsupported" : "insecure"; render(); return; }
  // Some browsers never settle getUserMedia (no device, stuck prompt): fall back after 20 s.
  setTimeout(() => { if (my === camToken && V.cam === "starting") { V.cam = "err"; V.camErr = "other"; render(); } }, 20000);
  try {
    const s = await md.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
    if (my !== camToken || !V.step) { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s; V.cam = "live";
  } catch (e) {
    if (my !== camToken) return;
    const n = e && e.name;
    V.cam = "err";
    V.camErr = n === "NotAllowedError" || n === "SecurityError" ? "denied" : n === "NotFoundError" || n === "OverconstrainedError" || n === "DevicesNotFoundError" ? "none" : "other";
  }
  render();
}

/** step through labelled checks (stops-style progress), then call done() */
function runChecking(labels, ms, done) {
  const V = v(); clearTimeout(timer); const key = ++runId;
  V.stage = "checking"; V.labels = labels; V.prog = 0; V.errs = {};
  const per = ms / labels.length;
  const tick = () => {
    if (key !== runId) return;
    V.prog++; render();
    timer = setTimeout(() => { if (key === runId) { if (V.prog >= labels.length) done(); else tick(); } }, V.prog >= labels.length ? 350 : per);
  };
  timer = setTimeout(tick, per); render();
}

const failCopy = (r) => (r && r.err === "net" ? ERR.net : (r && ERR[r.err]) || "That didn't go through. Try again.");

// ---------- server submits ----------
async function submitTicket() {
  const V = v(); V.retry = "ticket";
  const r = await api("verify", { kind: "ticket", ticketType: V.ticketType, shot: V.ticketShot || "" });
  V.ticketShot = "";
  if (!V.step) return;
  if (r && r.ok) { go("done"); return; }
  go("retry", { errs: { form: failCopy(r) } });
}
async function submitFace() {
  const V = v(); V.retry = "face";
  const r = await api("verify", { kind: "face", photo: V.selfie || "" });
  V.selfie = "";
  if (!V.step) return;
  if (r && r.ok) { go("done"); return; }
  go("retry", { errs: { form: failCopy(r), needid: r && r.err === "needid" } });
}

// ---------- shared view pieces ----------
const sim = () => `<span class="sim">Simulated check</span>`;
function flowHead(title, sub) {
  return `<div class="v-flow-head"><button type="button" class="btn quiet sm" data-act="v-close">${icon("back")}<span>Back to checks</span></button>${sim()}</div>
  <h2 class="v-h" id="v-h" tabindex="-1">${title}</h2>${sub ? `<p class="mute v-sub">${sub}</p>` : ""}`;
}
const live = (t) => `<p class="sr" role="status" aria-live="polite">${esc(t)}</p>`;
const errNote = (t) => (t ? `<div class="note bad" role="alert">${icon("alert")}<span>${esc(t)}</span></div>` : "");
const fieldErr = (id, t) => (t ? `<small class="v-err" id="${id}" role="alert">${esc(t)}</small>` : "");

function radios(name, list, cur, model) {
  return `<div class="v-opts" role="radiogroup" aria-label="${name}">${list.map(([k, l, hint]) => `<label class="v-opt"><input type="radio" name="${name}" value="${k}" data-model="${model}" ${cur === k ? "checked" : ""}><span class="v-opt-in"><b>${l}</b>${hint ? `<small>${hint}</small>` : ""}</span></label>`).join("")}</div>`;
}
const uploadBtn = (txt = "Upload a photo") => `<label class="btn line v-up">${icon("upload")}<span>${txt}</span><input class="v-file" type="file" accept="image/*" capture="environment" data-change="v-file"></label>`;

function camMsg(V, extra = "") {
  const k = V.camErr || "other";
  return `<div class="v-camfail">${errNote(CAM_MSG[k] || CAM_MSG.other)}<div class="v-actions">${extra}</div></div>`;
}

function checkingView(title) {
  const V = v(), L = V.labels || [];
  const cur = Math.min(V.prog, L.length - 1);
  return `${flowHead(title)}${live(`${title}. ${V.prog >= L.length ? "Done" : L[cur]}`)}
  <ol class="stops v-prog" style="--stroke:var(--m-tube)">${L.map((t, i) => `<li class="${i < V.prog ? "done" : i === V.prog ? "now" : "todo"}"><b>${t}</b></li>`).join("")}</ol>`;
}

/** next step after a check passes */
function nextKind() { const vf = S.me.verified; return !vf.id ? "id" : !vf.face ? "face" : !vf.ticket ? "ticket" : null; }
function doneView(kind) {
  const vf = S.me.verified, nx = nextKind();
  const text = {
    id: [`ID verified`, `${esc(S.me.name || "Your")} details are saved for your groups.`],
    face: [`Matched to your ID`, `Your live face check matched the photo on your ID.`],
    ticket: [`Ticket checked`, `${esc(S.me.ticketType || "Your ticket")} is valid for travel.`],
  }[kind];
  const all = isVerified();
  const main = all
    ? `<h2 class="v-h" id="v-h" tabindex="-1">You're verified</h2><p class="mute v-sub">All three checks passed. You can now join or start a group.</p>`
    : `<h2 class="v-h" id="v-h" tabindex="-1">${text[0]}</h2><p class="mute v-sub">${text[1]}</p>`;
  const cta = all
    ? (S.pending ? `<button type="button" class="btn" data-act="v-resume">Continue</button>` : `<button type="button" class="btn" data-act="v-close">See your checks</button>`)
    : `<button type="button" class="btn" data-act="v-next">${nx === "face" ? "Continue to face check" : nx === "ticket" ? "Continue to ticket check" : "Continue to ID check"}</button><button type="button" class="btn quiet" data-act="v-close">Back to checks</button>`;
  return `<div class="v-flow-head">${sim()}</div>${live(all ? "You're verified" : text[0])}
  <div class="v-done"><span class="v-tick">${icon("check")}</span>${main}</div>
  <div class="v-actions">${cta}</div>`;
}
function retryView(title) {
  const V = v();
  return `${flowHead(title)}${errNote(V.errs.form)}<div class="v-actions">
    ${V.errs.needid ? `<button type="button" class="btn" data-act="v-start" data-v="id">Verify ID first</button>` : `<button type="button" class="btn" data-act="v-retry">Try again</button>`}
    <button type="button" class="btn quiet" data-act="v-close">Back to checks</button></div>`;
}

// ---------- flow 1: ID ----------
function idFlow() {
  const V = v(), vf = S.me.verified;
  if (V.stage === "done") return doneView("id");
  if (V.stage === "checking") return checkingView("Checking your document");
  if (V.stage === "type") {
    return `${flowHead("Choose your document", "Use a document issued to you, in date, with your photo on it.")}
    ${radios("Document type", DOCS, V.docType, "ui.verify.docType")}${fieldErr("v-e-type", V.errs.type)}
    <div class="v-actions"><button type="button" class="btn" data-act="v-id-type">Continue</button></div>`;
  }
  if (V.stage === "review") return reviewView("Check your photo", "Is all the text readable, with no glare or cut-off edges?");
  if (V.stage === "confirm") {
    const e = V.errs, age = V.dob;
    return `${flowHead("Confirm your details", "Check these match your document. This build doesn't read documents, so type them in. You can edit anything.")}
    ${errNote(e.form)}
    <div class="v-form">
      <div class="field"><label for="v-name">First name</label><input class="input" id="v-name" data-model="ui.verify.name" data-enter="v-id-confirm" maxlength="20" autocomplete="given-name" value="${esc(V.name)}" ${e.name ? 'aria-invalid="true" aria-describedby="v-e-name"' : ""}>${fieldErr("v-e-name", e.name)}</div>
      <div class="field"><label for="v-dob">Date of birth</label><input class="input" id="v-dob" type="date" data-model="ui.verify.dob" autocomplete="bday" value="${esc(age)}" ${e.dob ? 'aria-invalid="true" aria-describedby="v-e-dob"' : ""}><small>You must be 18 or over.</small>${fieldErr("v-e-dob", e.dob)}</div>
      <div class="field"><label for="v-gender">Your gender</label><select class="input" id="v-gender" data-model="ui.verify.gender" aria-describedby="v-g-hint${e.gender ? " v-e-gender" : ""}" ${e.gender ? 'aria-invalid="true"' : ""}><option value="">Choose</option>${Object.entries(GENDERS).map(([k, l]) => `<option value="${k}" ${V.gender === k ? "selected" : ""}>${l}</option>`).join("")}</select><small id="v-g-hint">Self-declared, so non-binary people can choose Non-binary whatever the document says. Used only for women &amp; non-binary groups and the anonymous group mix, never shown by name.</small>${fieldErr("v-e-gender", e.gender)}</div>
    </div>
    <div class="v-actions"><button type="button" class="btn ${V.busy ? "busy" : ""}" data-act="v-id-confirm">${V.busy ? "Confirming" : "Confirm"}</button><button type="button" class="linkbtn" data-act="v-doc-back">Use a different document</button></div>`;
  }
  // capture
  return captureView(`Photograph your ${esc(label(DOCS, V.docType).toLowerCase())}`, "Lay it flat on a plain surface in good light. Show the photo page and all four edges.", "doc");
}

function reviewView(title, sub) {
  const V = v();
  return `${flowHead(title, sub)}<img class="v-thumb" src="${esc(V.photo)}" alt="The photo you just took, for you to check">
  <div class="v-actions"><button type="button" class="btn" data-act="v-use">Use this photo</button><button type="button" class="btn quiet" data-act="v-retake">Retake</button></div>
  <p class="small mute">This photo stays on your device and is deleted when this check ends.</p>`;
}

/** capture chooser + camera, for "doc" (ID) and "ticket" frames */
function captureView(title, sub, frame) {
  const V = v();
  if (V.mode === "camera") {
    if (V.cam === "err") return `${flowHead(title)}${camMsg(V, `<button type="button" class="btn" data-act="v-cam">Try again</button>${uploadBtn()}<button type="button" class="linkbtn" data-act="v-cam-stop">Choose another way</button>`)}`;
    return `${flowHead(title)}
    <div class="v-cam v-cam-${frame}">${V.cam === "live" ? `<video id="v-video" playsinline muted autoplay></video>` : `<p class="v-cam-wait">Starting camera</p>`}<div class="v-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div>
    <p class="v-tip">Fill the frame, avoid glare</p>
    <div class="v-shutter-row"><button type="button" class="v-shutter" data-act="v-shutter" aria-label="Take photo" ${V.cam === "live" ? "" : "disabled"}></button></div>
    <div class="v-actions"><button type="button" class="linkbtn" data-act="v-cam-stop">Choose another way</button></div>`;
  }
  const ref = frame === "ticket" && V.mode === "ref";
  if (ref) {
    return `${flowHead("Enter your ticket reference", "Find it on your e-ticket or the back of your paper ticket.")}
    <div class="field"><label for="v-ref">Ticket reference</label><input class="input" id="v-ref" data-model="ui.verify.ref" data-enter="v-ticket-go" maxlength="20" autocomplete="off" autocapitalize="characters" value="${esc(V.ref)}" ${V.errs.ref ? 'aria-invalid="true" aria-describedby="v-e-ref"' : ""}>${fieldErr("v-e-ref", V.errs.ref)}</div>
    <div class="v-actions"><button type="button" class="btn" data-act="v-ticket-go">Check ticket</button><button type="button" class="linkbtn" data-act="v-cam-stop">Choose another way</button></div>`;
  }
  return `${flowHead(title, sub)}${errNote(V.errs.file)}
  <div class="v-ways"><button type="button" class="btn" data-act="v-cam" data-facing="environment">${icon("camera")}<span>Take a photo</span></button>${uploadBtn()}
  ${frame === "ticket" ? `<button type="button" class="btn quiet" data-act="v-mode-ref">${icon("ticket")}<span>Enter ticket reference</span></button>` : ""}</div>
  <div class="v-actions"><button type="button" class="linkbtn" data-act="${frame === "ticket" ? "v-ticket-back" : "v-doc-back"}">${frame === "ticket" ? "Choose a different ticket" : "Use a different document"}</button></div>`;
}

// ---------- flow 2: face ----------
function faceFlow() {
  const V = v(), vf = S.me.verified;
  if (V.stage === "done") return doneView("face");
  if (V.stage === "retry") return retryView("Face check didn't finish");
  if (V.stage === "checking") return checkingView("Matching to your ID");
  if (V.stage === "scan") {
    if (V.cam === "err") return `${flowHead("Face check")}${camMsg(V, `<button type="button" class="btn" data-act="v-face-start">Try again</button><button type="button" class="btn line" data-act="v-face-sim">Use simulated check</button><button type="button" class="linkbtn" data-act="v-close">Back to checks</button>`)}<p class="small mute">The simulated check passes without using a camera. It is labelled as simulated everywhere.</p>`;
    const inner = V.cam === "live" ? `<video id="v-video" class="v-mirror" playsinline muted autoplay></video>` : V.cam === "sim" ? `<div class="v-oval-sim">${icon("face")}<span>No camera in use</span></div>` : `<p class="v-cam-wait">Starting camera</p>`;
    return `${flowHead("Face check")}
    <div class="v-oval-wrap"><div class="v-oval">${inner}</div>
      <svg class="v-ring" viewBox="0 0 300 400" aria-hidden="true"><path class="v-ring-bg" d="M150 6A144 194 0 0 1 150 394A144 194 0 0 1 150 6"/><path id="v-ring" class="v-ring-fg" pathLength="100" d="M150 6A144 194 0 0 1 150 394A144 194 0 0 1 150 6" style="stroke-dasharray:100;stroke-dashoffset:100"/></svg></div>
    <p class="v-prompt" id="v-prompt" role="status" aria-live="polite">Look straight ahead</p>
    <div class="v-actions">${V.cam === "starting" ? `<button type="button" class="btn line sm" data-act="v-face-sim">Use simulated check</button>` : ""}<button type="button" class="linkbtn" data-act="v-close">Cancel</button></div>`;
  }
  // intro
  const locked = !vf.id;
  return `${flowHead("Match your face to your ID", "A short live check so we know the person on the ID is you.")}
  ${locked ? `<div class="note warn">${icon("lock")}<span>${ERR.needid} The face check compares against your ID.</span></div>` : errNote(V.errs.form)}
  <ul class="v-tips"><li>Look straight at the camera.</li><li>Then turn your head slowly left, then right.</li><li>Stand in good light, with your face uncovered.</li></ul>
  <div class="v-actions">${locked ? `<button type="button" class="btn" data-act="v-start" data-v="id">Verify ID first</button>` : `<button type="button" class="btn" data-act="v-face-start">${icon("camera")}<span>Start face check</span></button>`}</div>
  <p class="small mute">The video is not recorded. One still frame is kept so a group leader can see who is asking to join, and your group can find you.</p>`;
}

// ---------- flow 3: ticket ----------
function ticketFlow() {
  const V = v();
  if (V.stage === "done") return doneView("ticket");
  if (V.stage === "retry") return retryView("Ticket check didn't finish");
  if (V.stage === "checking") return checkingView("Checking it's valid for travel");
  if (V.stage === "type") {
    return `${flowHead("Choose your ticket or card", "Pick what you'll use for the journey. We never ask for your full card number.")}
    ${radios("Ticket type", TICKETS.map(([k, l, h]) => [k, l, h]), V.ticketKey, "ui.verify.ticketKey")}${fieldErr("v-e-type", V.errs.type)}
    <div class="v-actions"><button type="button" class="btn" data-act="v-ticket-type">Continue</button></div>`;
  }
  if (V.stage === "digits") {
    const oy = V.ticketKey === "oyster";
    return `${flowHead(oy ? "Oyster card" : "Contactless card or device", "We never ask for your full card number.")}
    <div class="field"><label for="v-digits">${oy ? "Last 4 digits of the Oyster number" : "Last 4 digits of the card"}</label><input class="input v-digits" id="v-digits" data-model="ui.verify.digits" data-enter="v-ticket-go" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" value="${esc(V.digits)}" ${V.errs.digits ? 'aria-invalid="true" aria-describedby="v-e-digits"' : ""}>${fieldErr("v-e-digits", V.errs.digits)}</div>
    <p class="small mute">${oy ? "Find it on the back of the card." : "For a phone or watch, use the last 4 digits of the card in its wallet. Never enter the CVV."}</p>
    <div class="v-actions"><button type="button" class="btn" data-act="v-ticket-go">${oy ? "Check card" : "Check card"}</button><button type="button" class="linkbtn" data-act="v-ticket-back">Choose a different ticket</button></div>`;
  }
  if (V.stage === "review") return reviewView("Check your ticket photo", "Can you read the ticket type, dates and stations?");
  return captureView(`Scan your ${esc(label(TICKETS, V.ticketKey).toLowerCase())}`, "Show the whole ticket, flat, with the dates and stations readable.", "ticket");
}

// ---------- hub ----------
function stopsHTML() {
  const vf = S.me.verified, V = v(), cur = nextKind();
  const idSt = `Verified${V.docLabel ? ` · ${esc(V.docLabel)}` : ""}${S.me.name ? ` · Name: ${esc(S.me.name)}` : ""}`;
  const rows = [
    ["id", "ID document", "Passport, UK driving licence or BRP / national ID card.", idSt],
    ["face", "Face match", "A short live check that you match your ID.", "Matched to your ID"],
    ["ticket", "Ticket or travel card", "Contactless, Oyster, Travelcard or rail ticket.", S.me.ticketType || "Ticket checked"],
  ];
  const li = rows.map(([k, t, ex, st]) => {
    const done = vf[k], locked = k === "face" && !vf.id, now = cur === k;
    const open = V.step === k;
    const btn = done ? `<button type="button" class="btn line sm" data-act="v-start" data-v="${k}" aria-label="Redo ${t}">Redo</button>`
      : locked ? `<button type="button" class="btn line sm" disabled aria-label="${t} is locked until your ID is verified">${icon("lock")}<span>Locked</span></button>`
      : `<button type="button" class="btn sm ${now ? "" : "line"}" data-act="v-start" data-v="${k}" aria-label="Start ${t}">Start</button>`;
    return `<li class="${done ? "done" : now ? "now" : "todo"}${open ? " v-open" : ""}" ${open ? 'aria-current="step"' : ""}>
      <b>${t}</b><span>${done ? st : locked ? "Locked until your ID is verified, so we can match your face to it." : ex}</span><div class="v-act">${btn}</div></li>`;
  }).join("");
  const all = isVerified();
  const end = `<li class="${all ? "done" : "todo"}"><b>Ready to travel</b><span>${all ? "All three checks passed. Others see you as verified three ways." : `${3 - verifiedCount()} to go before you can join a group.`}</span>${all ? `<div class="v-act">${S.pending ? `<button type="button" class="btn sm" data-act="v-resume">Continue to your group</button>` : `<button type="button" class="btn sm" data-act="v-find">Find a group</button>`}</div>` : ""}</li>`;
  return `<ol class="stops v-stops" style="--stroke:var(--m-tube)" aria-label="Your three checks">${li}${end}</ol>`;
}

function profileHTML() {
  if (!isVerified()) return "";
  return `<section class="panel v-profile" aria-labelledby="v-prof-h"><h2 class="h3" id="v-prof-h">Your verified profile</h2>
  <dl class="kv"><dt>First name</dt><dd>${esc(S.me.name)}</dd><dt>Gender</dt><dd>${esc(GENDERS[S.me.gender] || "Not set")}</dd><dt>Ticket</dt><dd>${esc(S.me.ticketType)}</dd></dl>
  <div><button type="button" class="linkbtn" data-act="v-reset">Start over</button></div></section>`;
}
function privacyHTML() {
  return `<section class="panel v-priv" aria-labelledby="v-priv-h"><h2 class="h3" id="v-priv-h">What each check is for</h2>
  <ul>
    <li><b>ID document</b><span>Proves you are an adult and gives us your first name and gender. Nobody else sees your document.</span></li>
    <li><b>Face match</b><span>Proves the person using this phone is the person on the ID. Nobody else sees your face.</span></li>
    <li><b>Ticket or travel card</b><span>Proves you can travel. Nobody else sees card details.</span></li>
  </ul>
  <p class="small mute">Everyone else sees only “Verified three ways”. Your name shows only inside your group. Gender shows only as part of a group's anonymous mix, and decides who can join women &amp; non-binary groups.</p></section>`;
}

VIEWS.verify = () => {
  const V = v(), open = !!V.step;
  const flow = !open ? "" : `<div class="v-flow" id="v-flow">${{ id: idFlow, face: faceFlow, ticket: ticketFlow }[V.step]()}</div>`;
  return `<div class="v-page${open ? " v-opening" : ""}">
    <header class="page-head v-head"><div><h1 class="h1">Verify three ways</h1><p>Everyone you travel with has done the same three checks. Nobody can join a group until all three pass.</p></div></header>
    <div class="v-wrap">
      <section class="v-line" aria-label="Your checks">${stopsHTML()}<p class="small mute v-simline">This build simulates the checks. Your face photo and ticket image are shown only to a group leader you ask to join.</p></section>
      <section class="v-side">${open ? flow : `${profileHTML()}${privacyHTML()}`}</section>
    </div></div>`;
};

SHEETS["v-reset"] = () => `<h2 id="sheet-title">Start over?</h2>
  <p>This removes your ID, face and ticket checks. You'll need to do all three again before you can join or start a group.</p>
  <div class="btns"><button type="button" class="btn line" data-act="close">Keep my checks</button><button type="button" class="btn danger fill" data-act="v-reset-do">Remove checks</button></div>`;

// ---------- actions ----------
Object.assign(ACT, {
  "v-start": (el) => {
    const k = el.dataset.v; closeFlow(); const V = v();
    V.step = k; V.stage = k === "face" ? "intro" : "type"; V.docLabel = k === "id" ? "" : V.docLabel;
    if (k === "id") V.docLabel = "";
    V.errs = {};
  },
  "v-close": () => closeFlow(),
  "v-next": () => { const k = nextKind(); closeFlow(); if (k) ACT["v-start"]({ dataset: { v: k } }); },
  "v-resume": () => { closeFlow(); return resumePending(); },
  "v-find": () => { S.tab = "board"; },
  "v-reset": () => { S.sheet = "v-reset"; },
  "v-reset-do": async () => { closeFlow(); S.ui.verify.docLabel = ""; S.sheet = null; await api("unverify"); },

  // ID
  "v-id-type": () => { const V = v(); if (!V.docType) return void (V.errs = { type: "Choose a document to continue." }); V.docLabel = label(DOCS, V.docType); go("capture", { mode: null }); },
  "v-doc-back": () => { stopCam(); go("type", { mode: null }); },
  "v-cam": (el) => { const V = v(); V.mode = "camera"; V.errs = {}; return startCam(V.step === "face" ? "user" : "environment"); },
  "v-cam-stop": () => { stopCam(); const V = v(); V.mode = null; V.cam = "off"; V.errs = {}; },
  "v-mode-ref": () => { const V = v(); V.mode = "ref"; V.errs = {}; },
  "v-shutter": () => {
    const V = v(), vid = document.getElementById("v-video");
    if (!vid || !vid.videoWidth) return;
    const w = Math.min(1280, vid.videoWidth), h = Math.round(w * vid.videoHeight / vid.videoWidth);
    const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(vid, 0, 0, w, h);
    return new Promise((res) => c.toBlob((b) => { if (b && V.step) { revokePhoto(); V.photo = URL.createObjectURL(b); stopCam(); go("review"); } res(); }, "image/jpeg", 0.85));
  },
  "v-file": (el) => {
    const V = v(), f = el.files && el.files[0]; if (!f) return;
    el.value = "";
    if (!/^image\//.test(f.type)) { V.errs = { file: "That file isn't a photo. Choose a JPG, PNG or HEIC image." }; V.mode = null; return; }
    if (f.size > 15e6) { V.errs = { file: "That photo is too large. Choose one under 15 MB." }; V.mode = null; return; }
    revokePhoto(); stopCam(); V.photo = URL.createObjectURL(f); go("review");
  },
  "v-retake": () => { revokePhoto(); go("capture", { mode: null }); },
  "v-use": () => {
    const V = v();
    if (V.step === "id") runChecking(["Reading document", "Checking security features", "Confirming it's in date"], 1800, () => { revokePhoto(); go("confirm"); render(); });
    else {
      // Keep a small copy of the ticket image: a group leader sees it when this person asks to join.
      shrink(V.photo, 900, 0.7).then((d) => { V.ticketShot = d; }, () => {});
      runChecking(["Reading ticket", "Checking it's valid for travel"], 1800, () => { revokePhoto(); submitTicket(); });
    }
  },
  "v-id-confirm": async () => {
    const V = v(); if (V.busy) return;
    const name = (V.name || "").trim().replace(/\s+/g, " "), e = {};
    if (!name) e.name = "Enter your first name as it appears on your document.";
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(V.dob || "");
    if (!m || +m[1] < 1900) e.dob = "Enter your date of birth.";
    else {
      const d = new Date(+m[1], +m[2] - 1, +m[3]), n = new Date();
      let a = n.getFullYear() - d.getFullYear(); if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a--;
      if (d > n) e.dob = "That date is in the future. Check your document.";
      else if (a < 18) e.dob = "sameway is for people aged 18 and over, so we can't verify this document.";
    }
    if (!GENDERS[V.gender]) e.gender = "Choose the gender shown on your document.";
    V.errs = e; if (Object.keys(e).length) return;
    V.busy = true; render();
    const r = await api("verify", { kind: "id", name, gender: V.gender });
    V.busy = false;
    if (!V.step) return;
    if (r && r.ok) { V.dob = ""; go("done"); } else V.errs = { form: failCopy(r) };
  },

  // face
  "v-face-start": () => {
    const V = v(); if (!S.me.verified.id) { V.errs = { form: ERR.needid }; return; }
    faceRun = false; V.errs = {}; V.stage = "scan"; V.mode = null; return startCam("user");
  },
  "v-face-sim": () => { stopCam(); const V = v(); V.cam = "sim"; V.stage = "scan"; },
  "v-retry": () => {
    const V = v();
    if (V.retry === "face") { go("intro"); return; }
    if (V.retry === "ticket") { runChecking(["Checking it's valid for travel"], 900, submitTicket); }
  },

  // ticket
  "v-ticket-type": () => {
    const V = v(), k = V.ticketKey;
    if (!k) { V.errs = { type: "Choose a ticket or card to continue." }; return; }
    V.ticketType = label(TICKETS, k); V.mode = null; V.digits = ""; V.ref = "";
    go(k === "contactless" || k === "oyster" ? "digits" : "capture");
  },
  "v-ticket-back": () => { stopCam(); go("type", { mode: null }); },
  "v-ticket-go": () => {
    const V = v();
    if (V.stage === "digits") {
      if (!/^\d{4}$/.test((V.digits || "").trim())) { V.errs = { digits: "Enter exactly 4 digits." }; return; }
      runChecking(["Finding your card", "Checking it's valid for travel"], 1800, submitTicket);
    } else {
      if (!/^[A-Za-z0-9 -]{6,20}$/.test((V.ref || "").trim())) { V.errs = { ref: "Enter the reference exactly as printed, 6 to 20 letters or numbers." }; return; }
      runChecking(["Reading ticket reference", "Checking it's valid for travel"], 1800, submitTicket);
    }
  },
});

// ---------- after-render wiring ----------
AFTER.push(() => {
  const V = S.ui.verify; if (!V) return;
  if (S.tab !== "verify" && (V.step || stream)) { closeFlow(); return; }
  const needCam = V.step && ((V.mode === "camera" && V.stage === "capture") || (V.step === "face" && V.stage === "scan"));
  if (!needCam && stream) stopCam();
  const vid = document.getElementById("v-video");
  if (vid && stream && vid.srcObject !== stream) { vid.srcObject = stream; const p = vid.play(); if (p && p.catch) p.catch(() => {}); }
  if (V.step === "face" && V.stage === "scan" && (V.cam === "live" || V.cam === "sim") && !faceRun) beginFaceRun();
  const key = V.step ? `${V.step}|${V.stage}` : "";
  if (key && key !== lastFocus) { const h = document.getElementById("v-h"); if (h) h.focus({ preventScroll: false }); }
  lastFocus = key;
});

function beginFaceRun() {
  faceRun = true; const t0 = performance.now(); let shown = "";
  const frame = () => {
    const V = S.ui.verify;
    if (!faceRun || !V || V.step !== "face" || V.stage !== "scan") { faceRun = false; return; }
    const t = Math.min(1, (performance.now() - t0) / FACE_MS);
    const ring = document.getElementById("v-ring"); if (ring) ring.style.strokeDashoffset = String(100 * (1 - t));
    const txt = PROMPTS.filter((p) => t >= p[0]).pop()[1];
    if (txt !== shown) { const el = document.getElementById("v-prompt"); if (el) { el.textContent = txt; shown = txt; } }
    if (t >= 1) {
      // Keep one frame of the face check: a group leader sees it when this person asks to join.
      const vid = document.getElementById("v-video"); V.selfie = "";
      if (vid && vid.videoWidth) { try { const w = 360, hh = Math.round(w * vid.videoHeight / vid.videoWidth), c = document.createElement("canvas"); c.width = w; c.height = hh; const g = c.getContext("2d"); g.translate(w, 0); g.scale(-1, 1); g.drawImage(vid, 0, 0, w, hh); V.selfie = c.toDataURL("image/jpeg", 0.72); } catch {} }
      faceRun = false; stopCam(); runChecking(["Comparing with your ID"], 1300, submitFace); return;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
