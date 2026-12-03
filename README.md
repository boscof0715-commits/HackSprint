# sameway

Travel with verified people going your way. sameway matches people in London who are making the same journey at the same time (the daily **commute**, or the trip home **late at night**), so they can travel together and check in when they're home.

Every companion passes three checks before they can join anyone: **ID document**, **face match** and **ticket or travel card**. Browsing shows times, routes, headcounts and an anonymous gender mix, never names, until you're inside a group.

> Verification is **simulated** in this build: the camera, upload and review flows are real UI, but nothing you capture leaves the device and the pass is simulated. See [Swapping in a real verification provider](#swapping-in-a-real-verification-provider).

## Run it

```bash
npm install
node dev.mjs          # http://localhost:5173 — static app + /api/state, state in memory
```

Deploy: import the repo into Vercel with no framework preset. Connect a Blob store (`BLOB_READ_WRITE_TOKEN`) to persist state across function instances; without it, state lives in memory per instance.

| Env var | Default | Purpose |
|---|---|---|
| `BLOB_READ_WRITE_TOKEN` | unset | Persist shared state to Vercel Blob (`sameway-state.json`) |
| `RESET_KEY` | `RESET-SAMEWAY` | Key for **Safety → Reset demo data** |

## What the app does

| Screen | What's there |
|---|---|
| **Departures** | Commute / Late night switch (also switches the theme: white for daylight, ink for night). Filters: travelling with (Any / Women / Non-binary / Men), mode (Tube, Night Tube, bus, night bus, rail, walk, shared cab), leaving within, step-free, women & non-binary groups. The **route strip**: a time-axis line diagram where each group branches off at its leave time. List of departures with time, route, meeting point, headcount and gender mix. Detail sheet (mobile) or pane (desktop), join, and **Start a group**. |
| **Verify** | The three checks as a line of stops. **ID**: document type, camera or upload, a checking stage, then confirm name, date of birth (18+) and gender on the document. **Face**: front camera in an oval with liveness prompts and a progress ring, with a simulated fallback when there's no camera. **Ticket**: contactless, Oyster, Travelcard / season, or rail ticket, checked by last 4 digits, scan, upload or reference (never a full card number). Afterwards it resumes the join or create you were trying to do. |
| **My trip** | Before set-off: countdown, meeting point, the trip as a line of stops, group members as strokes alongside, at-the-meeting-point toggle, set off, leave quietly, block. En route: progress, *I'm home safe*, share trip, help. Home: check-ins. |
| **Safety** | 999 and British Transport Police text 61016, trusted contact (kept on the device), first name, verification summary, how sameway protects you, report a concern, demo reset. |

Product rules enforced by the server (`api/state.js`):

- Join and create require all three checks.
- **Women & non-binary only** groups are hidden from, and can't be joined or created by, users whose verified gender is "man". Gender comes from the ID step, not from free text at join time.
- Names are only returned to members of the same group. Everyone else gets headcounts and a gender mix.
- Leave, block and report never notify anyone. Cabs cap at 4 seats.
- Sample departures (marked **Sample** in the UI) keep the board populated. Late-night samples roll forward relative to now; commute samples recur at fixed weekday London times.

## Private groups, approvals and shared cabs

Added on top of the redesign (server rules in `api/state.js`, screens in `js/board.js` and `js/trip.js`, styles in `css/extra.css`):

- **The board starts empty.** Every group is made by a real person. Set `SAMPLE_GROUPS=1` to pre-fill sample departures.
- **Every group is private and has a leader** (whoever started it). Joining is a request: the leader sees the person's first name, the still frame from their face check and their ticket image, then accepts or declines. A decline is told only to that person.
- **Images are restricted server-side.** A face photo is served only to the leader being asked and to members of the same group. A ticket image is served only to the leader being asked.
- **Never two strangers alone.** A group sets off with three or more people, or as a pair only when both agree. Members share a group code to check at the meeting point.
- **Shared cabs.** The leader enters the quoted price and uploads a screenshot of it. Riders authorise up to half the fare when they ask to join, are charged an equal share at set-off, and the leader is paid back. This is a simulated ledger: no bank, card or ride API is connected and no money moves.
- **After a trip** each person is asked "Would you travel with them again?". Answers are private.
- **Organiser view:** Safety, "Organiser sign-in", key `RESET-SAMEWAY` (the `RESET_KEY` env var). Shows groups, check-ins, reports and private feedback, and can remove a person or clear the board.

Extra ops: `request` (alias `join`), `cancel`, `decide`, `ackdecline`, `pairok`, `feedback`, `getphoto`, `getticket`, `getshot`, `admin`, `revoke`.

## Code map

No build step: static HTML, vanilla ES modules, one serverless function.

```
index.html          shell: header, <main>, bottom tabs, sheet layer, toast
css/base.css        tokens (two themes on html[data-track]), shell, buttons, chips, tags, fields, .stops primitive, sheet, toast
css/board.css       Departures (.b-*)
css/verify.css      Verify (.v-*)
css/trip.css        My trip + Safety (.t-*)
js/core.js          state S, api(), polling, render(), registries, helpers, icon set
js/main.js          imports the view modules, then start()
js/board.js         Departures, route strip, detail, create
js/verify.js        Verify hub + ID / face / ticket flows, camera handling
js/trip.js          My trip, Safety, help / leave / reset sheets
api/state.js        shared state, ops, visibility rules, seed data, Blob persistence
dev.mjs             local dev server (static files + /api/state)
PRODUCT.md          product truth (users, positioning, rules, what not to invent)
DESIGN.md           visual system, written from the shipped build
```

**Module contract.** View modules import from `core.js` and register themselves:

- `VIEWS[tab] = () => html`: tabs are `board`, `trip`, `verify`, `safety`.
- `SHEETS[id] = () => html` (start the body with `<h2 id="sheet-title">`), opened with `S.sheet = id`.
- `ACT[name] = (el, event) => …`, wired by `data-act="name"`. Use a prefix per module (`board-`, `v-`, `trip-`).
- `data-model="path.in.S"` binds a field, `data-change` / `data-enter` call an ACT.
- `RESUME.join` / `RESUME.create` continue an action after verification (`requireVerified({join:id})`).
- `AFTER` callbacks run after each render (used for camera wiring).

`render()` only replaces a region when its HTML string changed, so templates must stay stable between the 2.5 s polls. Anything live, like the camera, rings or countdown seconds, updates through the DOM in an `AFTER` hook.

**API.** One endpoint, `/api/state`. `GET` with header `x-sw-uid` returns the view, and `POST {op, uid, ...}` runs an op. The ops are `verify` (kind `id` / `face` / `ticket`), `unverify`, `name`, `join`, `create`, `leave`, `here`, `setoff`, `home`, `block`, `report` and `reset`. Each returns `{ok, err, now, me, deps}`.

## Swapping in a real verification provider

The client only ever sends the server `verify {kind:"id", name, gender}`, `verify {kind:"face"}` and `verify {kind:"ticket", ticketType}`, so the trust boundary is a single op. To make the checks real:

1. Pick a provider (Persona, Onfido, Stripe Identity, Veriff). Create the verification session server-side and use the provider's web SDK in `js/verify.js` in place of the simulated capture → checking stages.
2. Mark `verified.id` / `verified.face` from the provider's **webhook** (a new function, e.g. `api/verify-webhook.js`), never from the client. Remove the client-trusted `verify` op.
3. Take name, date of birth and gender marker from the provider's extracted document data instead of the confirm form.
4. Ticket checks have no off-the-shelf provider. Options are a manual ticket photo review, or treating a contactless/Oyster card as a payment-method check through a payments provider. Decide before launch.

## Known gaps / next steps

- **Verification is simulated** (see above). The flows are labelled "Simulated check" in the UI.
- **The trusted contact isn't messaged.** The UI says so. It needs SMS (e.g. Twilio) plus a scheduled check for missed check-ins.
- **Reports are stored but nobody is paged.** The UI says so. It needs a moderation inbox.
- **No accounts.** Identity is a random device id in `localStorage` (`sameway-uid`). Clearing storage starts over. It needs real auth before launch.
- **There's no geography.** Departures are matched by text (from / to / meeting point), and the route strip is a time axis, not a map. Real matching needs stop IDs (TfL Unified API) and origin/destination proximity.
- **The camera path is only lightly tested.** It was tested in desktop Chrome with simulated and upload fallbacks, but not on iOS Safari / Android Chrome hardware. A 20 s timeout falls back if `getUserMedia` never settles.
- **State is one JSON blob.** That's fine for a pilot. Move to a database (e.g. Postgres via the Vercel Marketplace) for concurrency and history.

## Handoff: what changed from the hackathon prototype

This repo started as **Convoy**, a single-event departure board built for a hackathon (event pass code, venue doors, organiser contact). This pass:

- **Rebranded to sameway.** It's a general London commuting and late-night product. All event, organiser and pass-code wording is gone.
- **Replaced the event pass with three-way verification**: ID, face and ticket, each with a full UI flow (simulated).
- **Added tracks and filters.** Commute / Late night, gender (plus women & non-binary only groups enforced server-side), mode, leaving within, step-free.
- **Redesigned the UI in a new visual system.** The "Line Diagram" direction: schematic transit-line grammar, mode colours as strokes, verification and trips drawn as lines of stops, a time-axis route strip, light theme for Commute and dark for Late night, and a real desktop two-pane layout. See `DESIGN.md`.
- **Split the code into modules.** The single `app.js` became `js/` modules, the inline CSS moved to `css/`, and `dev.mjs` was added for local runs.
- **Rewrote the backend data model** (`api/state.js`). It now has tracks, modes, lines, origin/destination, women & non-binary restrictions, gender mix, recurring commute times on London time, and verification state.

Design records live in `PRODUCT.md`, `DESIGN.md` and `.impeccable/` (direction contract in `.impeccable/surfaces/`, decision sketches in `.impeccable/mocks/decision/`).
