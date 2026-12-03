# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People travelling in London who would rather not do the journey alone:

- **Commuters** making the same trip most weekdays (same line, same window, same stations) who want a regular, known companion.
- **Late-night travellers** heading home after a shift, a night out, or a late lecture, on the Night Tube, night buses, the last trains, or on foot, for whom company is a safety decision, not a social one.

They use it on a phone, standing at a station entrance, a bus stop, or a venue door, often at night, often in a hurry.

## Product Purpose

sameway matches verified people going the same way at the same time so they can travel together. Success is a person who would have travelled alone instead travelling with someone verified, and checking in home safe.

## Positioning

Every companion is verified three ways before they can join anyone: government ID, a live face check matched to that ID, and a valid ticket or travel card for the journey. Browsing shows times, routes and headcounts, never names or faces, until you are inside a group.

## Operating Context

- Two tracks: **Commute** (recurring, weekday windows, regular companions) and **Late night** (one-off, roughly 22:00 to 05:00, safety features foregrounded).
- Departures have a fixed leave time, a meeting point (station entrance, bus stop, named corner), a mode, a destination and a headcount.
- Modes: Tube, Night Tube, bus, night bus, Overground / rail, walking, shared cab.
- During a trip: mark yourself at the meeting point, set off together, check in home. No check-in by the expected time prompts once, then alerts a trusted contact.
- Emergencies: 999; British Transport Police text 61016.

## Capabilities and Constraints

- Filters: companion gender (Women, Men, Non-binary, Any), mode of transport, track (Commute / Late night), leaving within, step-free routes, verified level, group size.
- Group setting: **Women and non-binary only**. Such groups are hidden from users whose verified gender does not match. Gender comes from the verified ID/profile, not free text at join time.
- Verification: ID document capture, face liveness check, ticket / travel card check. In this build the flows are full UI (camera, upload, review states, badges) but the checks are **simulated** and labelled as such, ready to swap for a provider (Persona, Onfido, Stripe Identity).
- Privacy: names visible only inside a group; leave or block without notifying anyone; trusted contact stays on the device.
- Stack: static `index.html` + vanilla JS, one Vercel serverless function (`api/state.js`) holding shared state, persisted to Vercel Blob when connected. No build step.
- Currency £; London stations and lines.

## Brand Commitments

- Name: **sameway**, always lower case.

## Evidence on Hand

- No real users, testimonials, partnerships, ratings or safety statistics exist. Do not invent them.
- Sample departures and sample companions are demonstration data and must read as samples.
- No TfL, police or provider partnership exists; reference 999 and BTP 61016 only as public emergency numbers.

## Product Principles

1. Verification before visibility: nobody joins until all three checks pass, and nobody sees names until they join.
2. The fixed time is the promise: groups leave on the minute, so nobody is stranded waiting.
3. Exit is always quiet: leaving, blocking and reporting never notify the other person.
4. The trip is open until you are home.
5. Late night is a safety product first; commute is a habit product first.

## Accessibility & Inclusion

Step-free routes are a first-class filter. Used one-handed at night, outdoors: large targets, high contrast, readable in low light and bright daylight.
