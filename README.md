# Sameway

A live departure board for one event. See who is leaving, when and from which door, then join with one tap and travel home as a group. Built for HackSprint, Move track.

## How it works

- `index.html` and `app.js`: the phone-first web app. It polls the board every 2.5 seconds.
- `api/state.js`: one serverless function that holds the shared board. Names are only returned to members of a group; everyone else gets headcounts.
- Storage: in memory, persisted to Vercel Blob when a store is connected to the project (`BLOB_READ_WRITE_TOKEN`).

## Demo

The board starts empty. Every group on it is made by a real person.

1. **Presenter:** open the link, tap "Start a departure", add your ticket screenshot, take a venue photo, and create the group. You are its leader.
2. **Audience:** open the same link, scan the QR code on the presenter's screen, tap the group, add a first name and a ticket screenshot, take a photo inside the venue and tap "Ask to join".
3. **Presenter:** requests appear at the top of "My group" with each person's name and photo. Accept or decline.
4. Everyone in the group sees the same group code. Set off once three people are in (or two who both agree), then check in with "I'm home safe".

Check-in: people prove they belong at the event by adding a screenshot or photo of their own ticket, with the barcode covered. Nothing is needed from the venue. The group leader sees the ticket next to the person's venue photo before accepting. A venue that does cooperate can show a link ending in `?v=HACK26`, which checks people in without a ticket image.

Other details:

- Tickets `HS-1000` to `HS-1099` work on one phone only, to show the "one ticket, one phone" check. `HACK26` mints a new ticket for any phone (override with `PASS_CODE`).
- Organiser view: Safety tab, "Organiser sign-in", key `RESET-CONVOY` (override with `RESET_KEY`). It shows passes, groups, check-ins, reports and "would not travel again" answers, and can revoke a pass or clear the board.
- Set `SAMPLE_GROUPS=1` to pre-fill the board with sample groups for testing alone.

## Shared rides and payment

- The ride leader enters the Uber price and uploads a screenshot of it. Anyone with a pass can see the screenshot before asking to join.
- Asking to join a ride means authorising a hold of up to half the fare (the share if only two ride).
- At set-off each rider is charged an equal share and the total is paid back to the leader, who booked and paid Uber in their own app.
- **This is a simulated ledger. No bank, card or Uber API is connected and no money moves.** Uber has no public API that lets a third-party app pay for a ride, so the leader pays Uber and Sameway reimburses the leader. To make it real, replace `settle()` in `api/state.js` with a payment provider that holds and routes the money (for example Stripe Connect, or Open Banking payments), so Sameway never holds funds itself.

## Work on it together

Everyone on the team edits the same repo. Three ways in, easiest first:

1. **In the browser, nothing to install.** On the repo page click **Code > Codespaces > Create codespace on main**. It installs, starts the app and opens a preview. Edit a file, refresh the preview, then commit and push from the Source Control panel.
2. **On your laptop.** `git clone` the repo, then `npm install` and `npm start`. Open http://localhost:3000. Phones on the same Wi-Fi can use the second address it prints.
3. **Quick text fix.** Press `.` on the repo page to open the web editor, change the file and commit.

Before you start, `git pull`. Keep commits small and push often so nobody works on stale code.

Where things live:

- Wording, colours and layout: `index.html` (styles at the top) and `app.js` (each screen is one function: `boardView`, `groupView`, `safetyView`).
- Event name, venue, meeting points, onward lines: the constants at the top of `app.js` and `api/state.js`.
- Sample departures: `seedDeps()` in `api/state.js`.
- Rules (pass check, join requests, leader approval, blocking): `apply()` in `api/state.js`.

## Deploy

Import the repo into Vercel with no framework preset, then connect a Blob store to the project.
