# Convoy

A live departure board for one event. See who is leaving, when and from which door, then join with one tap and travel home as a group. Built for HackSprint, Move track.

## How it works

- `index.html` and `app.js`: the phone-first web app. It polls the board every 2.5 seconds.
- `api/state.js`: one serverless function that holds the shared board. Names are only returned to members of a group; everyone else gets headcounts.
- Storage: in memory, persisted to Vercel Blob when a store is connected to the project (`BLOB_READ_WRITE_TOKEN`).

## Demo

- Attendee pass code: `HACK26` (override with the `PASS_CODE` env var).
- Reset the board from the Safety tab with the organiser key (`RESET_KEY` env var, default `RESET-CONVOY`).
- Sample groups keep the board populated. Anyone who joins is a real person on the same link.

## Deploy

Import the repo into Vercel with no framework preset, then connect a Blob store to the project.
