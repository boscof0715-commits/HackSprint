---
name: sameway
description: Verified companions going your way, drawn as lines on a transit diagram.
colors:
  commute-ground: "#FFFFFF"
  commute-raise: "#F3F4F5"
  commute-raise-2: "#E9EBED"
  commute-ink: "#14161A"
  commute-mute: "#555B64"
  commute-faint: "#8A9099"
  commute-line: "#E1E4E8"
  commute-bus: "#D9381E"
  commute-tube: "#0B6E99"
  commute-walk: "#7A3E9D"
  commute-cab: "#1F8A5B"
  commute-rail: "#B35F06"
  commute-ok: "#18794A"
  commute-ok-soft: "#E3F3EA"
  commute-warn: "#8F5300"
  commute-warn-soft: "#FFF1D9"
  commute-bad: "#C0262D"
  commute-bad-soft: "#FDE7E7"
  late-ground: "#0F1115"
  late-raise: "#181B21"
  late-raise-2: "#22262E"
  late-ink: "#F1F2F4"
  late-mute: "#A3A9B3"
  late-faint: "#737A85"
  late-line: "#262A32"
  late-bus: "#FF6A4D"
  late-tube: "#43AEE0"
  late-walk: "#B98AE6"
  late-cab: "#43C487"
  late-rail: "#F0A045"
  late-ok: "#4CCB8A"
  late-ok-soft: "#12261C"
  late-warn: "#F3B455"
  late-warn-soft: "#2A2112"
  late-bad: "#FF7A75"
  late-bad-soft: "#2C1616"
typography:
  display:
    fontFamily: "Hanken Grotesk, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "96px"
    fontWeight: 800
    lineHeight: 0.95
    letterSpacing: "-0.05em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Hanken Grotesk, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "26px"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  time:
    fontFamily: "Hanken Grotesk, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "26px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
  title:
    fontFamily: "Hanken Grotesk, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 750
    lineHeight: 1.25
    letterSpacing: "-0.005em"
  body:
    fontFamily: "Hanken Grotesk, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "tnum"
  label:
    fontFamily: "Hanken Grotesk, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "12.5px"
    fontWeight: 700
    lineHeight: 1.45
rounded:
  sm: "6px"
  md: "10px"
  lg: "16px"
  sheet: "20px"
  pill: "999px"
spacing:
  gutter: "16px"
  gutter-desktop: "28px"
  stack: "12px"
  bar: "60px"
  tabs: "64px"
  target: "48px"
components:
  button-primary:
    backgroundColor: "{colors.commute-ink}"
    textColor: "{colors.commute-ground}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "48px"
  button-line:
    backgroundColor: "transparent"
    textColor: "{colors.commute-ink}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "48px"
  button-quiet:
    backgroundColor: "{colors.commute-raise}"
    textColor: "{colors.commute-ink}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "48px"
  button-danger:
    backgroundColor: "transparent"
    textColor: "{colors.commute-bad}"
    rounded: "{rounded.md}"
    height: "48px"
  chip:
    backgroundColor: "transparent"
    textColor: "{colors.commute-ink}"
    rounded: "{rounded.pill}"
    padding: "0 14px"
    height: "40px"
  chip-pressed:
    backgroundColor: "{colors.commute-ink}"
    textColor: "{colors.commute-ground}"
    rounded: "{rounded.pill}"
  input:
    backgroundColor: "{colors.commute-ground}"
    textColor: "{colors.commute-ink}"
    rounded: "{rounded.md}"
    padding: "11px 13px"
    height: "48px"
  panel:
    backgroundColor: "{colors.commute-ground}"
    rounded: "{rounded.lg}"
    padding: "16px"
  departure-row:
    typography: "{typography.time}"
    height: "76px"
    padding: "12px 4px"
---

# Design System: sameway

## Overview

**Creative North Star: "The Line Diagram"**

Your way home is a line; groups are lines that run alongside yours and peel off where they leave. The whole app is drawn in schematic transit-diagram grammar on a flat ground: thick mode-coloured strokes, white-filled stop circles, 1.5px rules, and big tabular departure times. Nothing floats, nothing glows; hierarchy comes from stroke weight, ink weight and the time.

Two tracks are two lightings of the same diagram, switched on `html[data-track]`. Commute is a daylight platform: white ground, near-black ink. Late night is a 1am bus stop: ink-night ground, light strokes, mode colours lifted so they read to dark-adapted eyes. Every token flips together; layout and geometry never change between tracks.

Density is moderate and one-handed: 48px controls, 76px departure rows, sticky top bar, bottom tabs on mobile that move into the top bar at 960px.

**Key Characteristics:**
- Mode colour is stroke and label only, never a fill behind text.
- Stops are circles on a 6px line: filled = done, hollow = pending, larger ring = now, dashed line = left.
- Times in Hanken Grotesk 800 with tabular numerals are the loudest element on every screen.
- Flat ground, ruled with 1.5px lines; no content shadows, no gradients as decoration.
- Selecting a line highlights its stroke and dims the others.

## Colors

Two neutral grounds carry five flat mode strokes and three status colours; each value has a Commute and a Late night twin.

### Primary
- **Platform Ink / Night White** (commute-ink / late-ink): the rule colour. Primary buttons, pressed chips, selected segment, the route-strip trunk, the active tab bar, strong panel borders, toasts.

### Secondary (mode strokes)
- **Bus Red** (commute-bus / late-bus): bus and night bus lines; also the Women and non-binary tag and the logo's second stroke.
- **Tube Blue** (commute-tube / late-tube): Tube and Night Tube lines; doubles as the focus ring, caret, input focus border, selection tint, face-check progress ring and step-free tag.
- **Walk Purple** (commute-walk / late-walk): walking lines.
- **Cab Green** (commute-cab / late-cab): shared-cab lines and seat counts.
- **Rail Amber** (commute-rail / late-rail): Overground and rail lines.

### Tertiary (status)
- **Verified Green** (commute-ok / late-ok, with ok-soft): passed checks, check-in done, live sync dot.
- **Pending Amber** (commute-warn / late-warn, with warn-soft): simulated-flow labels, verification count badges, pending checks.
- **Alarm Red** (commute-bad / late-bad, with bad-soft): errors, danger buttons, the SOS block.

### Neutral
- **Ground** (commute-ground / late-ground): page, sheets, stop fills.
- **Raise / Raise 2**: hover rows, quiet buttons, notes, close buttons, the "you" tag.
- **Mute / Faint**: secondary text and meta; faint for ticks, placeholders and hovered chip borders.
- **Line** (commute-line / late-line): default 1.5px rules, row dividers, pending stops, unselected chip borders.

### Named Rules
**The Stroke-Only Rule.** Mode colour appears as a line, a 6px segment, a stop ring, a tag outline or label text. It never fills a surface behind text.

**The Twin Token Rule.** Every colour is authored once per track under `html[data-track]`. Components reference the custom property (`--ink`, `--m-bus`), never a track-specific hex.

## Typography

**Display Font:** Hanken Grotesk (with system-ui, -apple-system, Segoe UI)
**Body Font:** Hanken Grotesk
**Label/Mono Font:** none; numerals use `tabular-nums` throughout.

**Character:** One grotesk across the whole range, worked through weight (400 to 800) rather than family. The 800 weight is reserved for times, counts, headings and the wordmark.

### Hierarchy
- **Display** (800, 72px mobile / 96px desktop, 0.95, -0.05em): the My trip countdown only.
- **Headline** (800, 26–28px, 1.15, -0.02em): page titles; detail time at 44px.
- **Time** (800, 26px mobile / 28px desktop, 1, -0.03em, tabular): departure times and headcounts (24px) in rows.
- **Title** (750, 15–17px, 1.25–1.3): destinations, stop titles, member names.
- **Body** (400, 15px, 1.45): running text; long copy capped near 38–60ch.
- **Label** (700, 12.5px): filter labels, field labels, meta under times. Sentence case, no tracking.

### Named Rules
**The Time Is The Headline Rule.** On any departure, the leave time is set larger and heavier than its destination. Never demote it to meta.

## Layout

Single column at mobile with a 16px gutter (`--gut`), sticky 60px top bar holding the wordmark and the Commute/Late night segmented control, and fixed 64px bottom tabs. At 960px the gutter becomes 28px, the bar 68px, tabs move into the top bar, and screens split into two panes: Departures 3fr list / 2fr sticky detail pane (40px gap); Verify 340–440px sticky stop line / flexible flow (64px gap); My trip 1.15fr / 1fr with a ruled divider (56px gap). Max content width 1280px. Vertical rhythm is 12–16px between stacked controls, 24–28px between sections. Every interactive target is at least 44px; primary actions are 48px, trip actions 64px.

## Elevation & Depth

Flat. Content surfaces have no shadows; depth is ruled, not lifted. Panels are separated by 1.5px line or ink borders and by Raise tones. The only shadow is the toast, an overlay above everything, and the camera viewfinder's dimming mask.

### Shadow Vocabulary
- **Toast lift** (`box-shadow: 0 10px 28px rgba(0, 0, 0, .28)`): toasts only.
- **Focus halo** (`box-shadow: 0 0 0 3px var(--sel)`): focused inputs.

### Named Rules
**The Ruled Not Raised Rule.** Separate content with a 1.5px rule or a Raise tone. A shadow on a card, row or panel is off-system.

## Shapes

Lines are the primary shape. Rules are 1.5px everywhere (borders, dividers, segmented control). Mode strokes are 6px in HTML (stop lines, row segments, member strands) and 4.5px in the route-strip SVG, 6–6.5px when selected; the trunk is 8px with butt caps. Branches leave the trunk at 45 degrees. Stops are 20px circles with a 4px ring filled with ground; done stops fill with the stroke; the current stop grows to 24px with a 5px ring. Corners: 6px small, 10px controls, 16px panels and camera frames, 20px sheet tops, pill for chips. Icons are authored on a 24px grid with 2px round-capped strokes.

## Components

### Buttons
- **Shape:** gently rounded (10px), 1.5px ink border, 48px min height (40px small, 64px trip-critical).
- **Primary:** ink fill, ground text, 750 weight.
- **Hover / Focus:** press scales to 0.98; focus is a 2.5px Tube Blue outline offset 2px.
- **Line / Quiet / Ok / Danger:** transparent with ink border; Raise fill with no border; Verified Green fill; Alarm Red outline, filled for the 999 call.

### Chips
- **Style:** pill, 40px, 1.5px Line border, 600 weight; mode chips lead with a 10x4 colour dash.
- **State:** pressed chips fill ink with ground text. Tags are smaller 5px-radius outlines in currentColor.

### Cards / Containers
- **Corner Style:** 16px.
- **Background:** ground; notes use Raise or the status soft tones.
- **Shadow Strategy:** none (see Elevation).
- **Border:** 1.5px Line; strong panels and the desktop detail pane use ink.
- **Internal Padding:** 16px; 24px for the desktop pane. Never nested.

### Inputs / Fields
- **Style:** 48px, 1.5px Line border, 10px radius, 16px text on ground.
- **Focus:** border turns Tube Blue with a 3px selection halo.
- **Error / Disabled:** Alarm Red border with a red 650-weight message; disabled at 45% opacity.

### Navigation
- **Mobile:** four bottom tabs, 22px icon over 12px label; current tab is ink 800 with a 3px ink bar on the top rule.
- **Desktop:** text tabs in the top bar; current tab gets a 3px inset ink underline. Badges use warn-soft pills; a live trip shows a green pip.

### Route Strip (signature)
The origin is a 9px ring on an 8px ink trunk along a dashed-grid time axis with round clock ticks. Each departure peels off at 45 degrees at its leave time, alternating above and below, into a labelled terminus ring with destination and time/line meta. Tapping a branch or its list row thickens that stroke and dims the others to 25% opacity.

### Stop Line (signature)
A vertical line of stops (`.stops`) in the active stroke colour, used for verification progress, departure detail and My trip. Done, now, todo and struck states as described in Shapes.

### Departure Row
A 6px mode segment, a 26px/800 time with "in N min" below, destination over meeting point and tags, and the headcount right-aligned at 24px/800. Selected rows get a Raise fill and a 1.5px inset ring in the mode colour.

## Do's and Don'ts

### Do:
- **Do** draw every journey, group and progress state as a stroke with stops; reuse the stop-line primitive rather than inventing a stepper.
- **Do** key every colour off `html[data-track]` tokens so Commute and Late night flip together.
- **Do** set times in 800 weight with tabular numerals, larger than the destination.
- **Do** separate content with 1.5px rules and keep controls at 48px or taller.
- **Do** label simulated verification and sample data visibly (Pending Amber dot, dashed sample tag).

### Don't:
- **Don't** fill a surface with a mode colour behind text; mode colour is line and label only.
- **Don't** put shadows on content surfaces; the toast is the only lifted element.
- **Don't** use decorative gradients; gradients appear only as technical stroke patterns (dashed struck lines, select chevrons, skeleton shimmer).
- **Don't** nest panels inside panels.
- **Don't** use TfL roundels or official line marks; the mode colours are our own.
