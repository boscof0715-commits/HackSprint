# Convoy

A live departure board for one event. See who is leaving, when and from which door, then join with one tap and travel home as a group. Built for HackSprint, Move track.

## How it works

- `index.html` and `app.js`: the phone-first web app. It polls the board every 2.5 seconds.
- `api/state.js`: one serverless function that holds the shared board. Names are only returned to members of a group; everyone else gets headcounts.
- Storage: in memory, persisted to Vercel Blob when a store is connected to the project (`BLOB_READ_WRITE_TOKEN`).

## Demo

- Attendee pass: enter a first name and the demo ticket `HACK26` (override with the `PASS_CODE` env var). It mints a ticket number for that phone. Tickets `HS-1000` to `HS-1099` are pre-issued and work on one phone only.
- Safety rules: groups set off with three or more people, or as a pair when both agree. Members share a group code to check at the meeting point. After a trip, "Would you travel with them again?" answers go to the organisers only.
- Reset the board from the Safety tab with the organiser key (`RESET_KEY` env var, default `RESET-CONVOY`).
- Sample groups keep the board populated. Anyone who joins is a real person on the same link.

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
- Rules (who can join, blocking, pass check): `apply()` in `api/state.js`.

## Deploy

Import the repo into Vercel with no framework preset, then connect a Blob store to the project.
