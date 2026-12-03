---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# sameway app (index.html)

Scope: the whole web app, mobile-first with a desktop two-pane layout. Mode: Operate.
Audience and job: London commuters and late-night travellers find a verified group going their way, join, travel, check in home.
Constraints: static HTML + vanilla ES modules, one /api/state function; verification flows simulated and labelled; no TfL marks.

## Direction contract

THESIS: Your way home is a line; groups are lines that run alongside yours and peel off where they leave. Refuses the category default of map-header plus avatar cards.

OWN-WORLD: Schematic transit-diagram grammar on a flat ground: white #FFFFFF with ink #14161A for Commute (daylight platform), ink-night #0F1115 with white strokes for Late night (1am bus stop, eyes dark-adapted). Mode strokes are flat colours used as line and label only: bus red #D9381E, tube blue #0B6E99, walk purple #7A3E9D, cab green #1F8A5B, rail amber #B8650A. Hanken Grotesk, 800 for times, tabular numerals. Stops are white-filled circles with stroke; filled stop = done, hollow = pending, struck stroke = left. 1.5px ink rules, no shadows on content, no gradients.

STORY: The visitor sees what leaves near them and when, filters to people and modes they are comfortable with, verifies three ways, joins, and the trip stays open until they check in home.

FIRST VIEWPORT: Mobile: wordmark left, Commute/Late night segmented control right; filter chips (gender, modes, leaving within, step-free); verification status line; the route strip: trunk from your origin drawn along a time axis, each filtered departure branching off at 45 degrees at its leave time to a labelled terminus; departures list below, coloured segment, 26px/800 time, destination, meeting point, headcount; bottom tabs Departures / My trip / Verify / Safety. Desktop: same column left, selected departure detail right, tabs move to the top bar.

FORM: Line Diagram, my top-ranked grounded candidate, taken as the pick card. seed:7a61e6fc5a71a885
Signature interaction: tapping a list row or a branch highlights that stroke and dims the others; verification and My trip are drawn as vertical lines of stops in the same grammar.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
