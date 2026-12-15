---
name: Gift Exchange
description: Brutalist editorial zine aesthetic on warm cream, adapted for a zero-prop mobile-first party gift exchange app.
colors:
  ember-orange: "#ff3d00"
  pulse-violet: "#5900cc"
  cobalt-blue: "#2835f8"
  crimson: "#ff003d"
  caution-yellow: "#ffff00"
  voltage-green: "#05ff00"
  forest: "#008163"
  ink: "#0e0e0e"
  charcoal: "#242320"
  bone-cream: "#f4e9e1"
  paper-white: "#ffffff"
  sage: "#cee4cd"
  blush: "#e4d0cd"
  sand: "#e7e4d0"
  sky-tint: "#cddae4"
  celadon: "#ddded3"
  olive-slate: "#444639"
  forest-slate: "#374936"
  cocoa-slate: "#4a3937"
  plum-slate: "#493648"
typography:
  display:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 11vw, 4.5rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 6vw, 2.5rem)"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.38
    letterSpacing: "-0.015em"
  label:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.02em"
  code:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "0.12em"
rounded:
  surface: "16px"
  badge: "24px"
  pill: "9999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  2xl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.bone-cream}"
    typography: "{typography.body}"
    rounded: "{rounded.surface}"
    padding: "14px 20px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.charcoal}"
    textColor: "{colors.paper-white}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.surface}"
    padding: "12px 20px"
    height: "48px"
  mode-card-chain:
    backgroundColor: "{colors.ember-orange}"
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    rounded: "{rounded.surface}"
    padding: "16px 20px"
  mode-card-mystery:
    backgroundColor: "{colors.pulse-violet}"
    textColor: "{colors.paper-white}"
    typography: "{typography.title}"
    rounded: "{rounded.surface}"
    padding: "16px 20px"
  mode-card-scratch:
    backgroundColor: "{colors.cobalt-blue}"
    textColor: "{colors.paper-white}"
    typography: "{typography.title}"
    rounded: "{rounded.surface}"
    padding: "16px 20px"
  mode-card-shuffle:
    backgroundColor: "{colors.crimson}"
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    rounded: "{rounded.surface}"
    padding: "16px 20px"
  mode-card-active:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    rounded: "{rounded.surface}"
    padding: "16px 20px"
  card-surface:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.surface}"
    padding: "20px"
  card-host-pin:
    backgroundColor: "{colors.olive-slate}"
    textColor: "{colors.bone-cream}"
    rounded: "{rounded.surface}"
    padding: "16px 20px"
  input-field:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.surface}"
    padding: "12px 16px"
    height: "48px"
  pill-chip:
    backgroundColor: "{colors.sand}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "8px 14px"
    height: "44px"
  pill-chip-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.bone-cream}"
  banner-alert:
    backgroundColor: "{colors.caution-yellow}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.surface}"
    padding: "14px 16px"
---

# Design System: Gift Exchange

## Overview

**Creative North Star: "The Printed Party Zine"**

Gift Exchange translates Raw Materials' brutalist editorial aesthetic — warm matte paper, oversized display type, vivid chapter-coded color blocks, and strictly flat 16px geometry — into a high-energy, mobile-first party web app built for real rooms, dim lighting, and one-handed thumb play. Instead of relying on festive clichés, glossy gradients, or soft drop-shadows, the interface feels like a crisp risograph party booklet: every mode owns a saturated chapter hue so anyone glancing across a crowded living room immediately knows which game is live and whose turn it is.

Surfaces are completely flat — no drop-shadows, no inner shadows, no blur effects, and no gradients, including the digital scratch card coating. Hierarchy comes from hard contrast, generous 16px-rounded color blocks sitting directly on Bone Cream (`#f4e9e1`), Paper White (`#ffffff`) color inversion for active selections, and an unapologetic split between poster-scale display typography and a disciplined Swiss UI grotesk. Every interactive element is sized for quick thumbs (`>= 44px`, `48px` primary) and verified for WCAG AA+ contrast in low-light venues.

**Key Characteristics:**
- Warm Bone Cream matte canvas anchored by stark Ink borders and flat Paper White active cards
- Chapter-coded color architecture assigning each of the four gift exchange modes its own vivid hue
- Strictly flat elevation — zero drop-shadows, zero gradients, zero backdrop blur across every component
- Universal 16px container/button rounding paired with 24px index badges and full pill status chips
- Three-voice Google Fonts stack separating poster display, workhorse UI controls, and monospace room codes/PINs
- Dim-venue legibility enforced through verified Ink-on-bright and Paper White/Bone Cream-on-dark pairings

## Colors

A finite, print-inspired Raw Materials palette where every hue performs a functional chapter, state, or surface job rather than decorative garnish.

### Primary

Each interactive game mode claims one vivid chapter accent so players recognize the active mode at a glance:

- **Ember Orange** (`#ff3d00`): Chapter `01` — **Chain Spin** accent for mode cards, live turn announcement banners, primary wheel wedges, and Circle Shuffle's rhythm bar. Pair with **Ink** (`#0e0e0e`) text (`5.44:1` AA) for all readable labels and body copy.
- **Pulse Violet** (`#5900cc`): Chapter `02` — **Mystery Box Pick** accent for mode cards, unopened mystery box tiles, and section badges. Pair with **Paper White** (`#ffffff`, `9.14:1` AAA) or **Bone Cream** (`#f4e9e1`, `7.66:1` AAA).
- **Cobalt Blue** (`#2835f8`): Chapter `03` — **Scratch & Trade** accent for mode cards, the player's own held-gift card, and the flat graphic stripes on the scratch card coating. Pair with **Paper White** (`#ffffff`, `7.11:1` AAA) or **Bone Cream** (`#f4e9e1`, `5.95:1` AA).
- **Crimson** (`#ff003d`): Chapter `04` — **Circle Shuffle** accent for mode cards, live shuffle framing, destructive kick confirmations, and error banners. Pair with **Ink** (`#0e0e0e`, `4.89:1` AA) for crisp legibility across all sizes.

### Secondary

High-voltage state accents reserved for pivotal party moments and clear confirmation feedback:

- **Caution Yellow** (`#ffff00`): High-salience alert surface for Mystery Box **Golden Swap** prompts, Scratch & Trade incoming swap offer banners, **Auto-fill missing hints** host callouts, and Circle Shuffle's full-bleed **"STOP!"** Buzzer Finale. Strictly pair with **Ink** (`#0e0e0e`, `17.98:1` AAA).
- **Forest** (`#008163`): Positive confirmation surface for **"You Receive From"** handoff blocks, active **"I'm Happy / Ready"** toggles, accepted swap confirmations, and success toasts. Strictly pair with **Paper White** (`#ffffff`, `4.86:1` AA).
- **Voltage Green** (`#05ff00`): High-contrast micro-badge fill for live active-turn indicators and `"Ready"` status pills on the Trading Floor and Lobby roster. Strictly pair with **Ink** (`#0e0e0e`, `14.07:1` AAA).

### Tertiary

Five warm low-saturation tinted washes separate sections without divider lines, while four hue-tinted dark slates carry host-only and secondary dark surfaces without resorting to sterile pure black:

- **Sage** (`#cee4cd`): Tinted wash for completed reveal banners, positive secondary panels, and Chain Spin wheel wedges. Pair with **Ink** (`14.34:1` AAA).
- **Blush** (`#e4d0cd`): Tinted wash for expired-room (`404`) and session-reset callouts, plus alternating wheel wedges. Pair with **Ink** (`13.06:1` AAA).
- **Sand** (`#e7e4d0`): Tinted wash for unselected hint preset chips, Create Room section framing, and neutral wheel wedges. Pair with **Ink** (`15.08:1` AAA).
- **Sky Tint** (`#cddae4`): Tinted wash for the Home **Join Room** band, informational `ToastBanner`, `"Open to Trade"` pills, and outgoing swap offer cards. Pair with **Ink** (`13.55:1` AAA).
- **Celadon** (`#ddded3`): Tinted wash for muted/disabled states such as a player's own unselectable Mystery Box (`"Your gift"`) during turns $T_1 \dots T_{N-1}$. Pair with **Ink** (`14.22:1` AAA).
- **Olive Slate** (`#444639`): Dark surface for the Host-only **4-digit Host PIN** card, MC-only status banners, and Host Rescue action bars. Pair with **Bone Cream** (`8.07:1` AAA) or **Paper White** (`9.63:1` AAA).
- **Forest Slate** (`#374936`): Dark surface for secondary host confirmation states and completed Chain Spin loop headers. Pair with **Bone Cream** (`8.11:1` AAA).
- **Cocoa Slate** (`#4a3937`): Dark surface for the **"Give Your Gift To"** half of the Two-Way Handoff Card, grounding the receive/give split visually. Pair with **Bone Cream** (`9.11:1` AAA).
- **Plum Slate** (`#493648`): Dark surface for the Scratch & Trade **Host Lock & Reveal** control bar and the **Reclaim Host** PIN drawer. Pair with **Bone Cream** (`9.24:1` AAA).

### Neutral

- **Bone Cream** (`#f4e9e1`): Primary page canvas across all routes. Eliminates harsh pure-white glare in dim rooms while letting Paper White cards pop cleanly (`16.17:1` AAA with Ink).
- **Paper White** (`#ffffff`): Active selected mode cards (color inversion signals selection), form containers, opened Mystery Box tiles, QR code quiet-zone frames, and text inputs (`19.30:1` AAA with Ink).
- **Ink** (`#0e0e0e`): Primary text, `1.5px–2px` Ghost Button borders, active focus outlines, primary CTA fills, QR matrix modules, and the matte base of the flat zine scratch card coating.
- **Charcoal** (`#242320`): Hover/pressed fill for Ink buttons and muted supporting body text on Bone Cream (`13.16:1` AAA) or Paper White (`15.72:1` AAA).

### Chapter & Mode Mapping

| Index | Surface / Mode | Chapter Fill | Required Foreground | Supporting Surface |
|-------|----------------|--------------|---------------------|--------------------|
| `00` | Home & Shared Lobby | Bone Cream (`#f4e9e1`) | Ink (`#0e0e0e`) | Paper White, Sand, Sky Tint, Olive Slate |
| `01` | Chain Spin | Ember Orange (`#ff3d00`) | Ink (`#0e0e0e`) | Paper White, Sand, Sage, Blush |
| `02` | Mystery Box Pick | Pulse Violet (`#5900cc`) | Paper White (`#ffffff`) | Celadon (own gift), Caution Yellow (Golden Swap) |
| `03` | Scratch & Trade | Cobalt Blue (`#2835f8`) | Paper White (`#ffffff`) | Ink + Cobalt (flat scratch), Caution Yellow (offer), Plum Slate (host) |
| `04` | Circle Shuffle | Crimson (`#ff003d`) | Ink (`#0e0e0e`) | Paper White (live prompt), Caution Yellow (`STOP!` finale) |

### Named Rules

**The Chapter-Identity Rule.** Never default to a single generic brand accent across all modes. Each mode carries its own chapter hue (`01`–`04`) into its mode switcher card, header index badge, and signature interaction surfaces.

**The Venue Contrast Rule.** Bright saturates (`Ember Orange`, `Crimson`, `Caution Yellow`, `Voltage Green`) and all five tinted washes ALWAYS carry **Ink** (`#0e0e0e`) text; deep saturates (`Pulse Violet`, `Cobalt Blue`, `Forest`) and all dark slates ALWAYS carry **Paper White** (`#ffffff`) or **Bone Cream** (`#f4e9e1`) text (strictly **Paper White** on `Forest`).

**The Finite Palette Rule.** Do not introduce Tailwind default grays, pastel blues, or ad-hoc festive reds/greens outside these 20 named tokens.

## Typography

**Display Font:** Bricolage Grotesque (with `ui-sans-serif, system-ui, sans-serif` fallback) — loaded via `next/font/google` (`--font-bricolage-grotesque` → `--font-display`, weights `700`, `800`).
**Body Font:** Schibsted Grotesk (with `ui-sans-serif, system-ui, sans-serif` fallback) — loaded via `next/font/google` (`--font-schibsted-grotesk` → `--font-sans`, weights `400`, `500`, `600`, `700`).
**Label/Mono Font:** JetBrains Mono (with `ui-monospace, SFMono-Regular, monospace` fallback) — loaded via `next/font/google` (`--font-jetbrains-mono` → `--font-mono`, weights `500`, `700`).

**Character:** Expressive, high-ink editorial display headlines paired with a taut Scandinavian neo-grotesk workhorse for mobile controls and razor-sharp tabular monospace for codes, PINs, and zine index numbers. Replaces Raw Materials' proprietary display/grotesk cast with freely self-hosted Google Fonts while preserving its hard voice split and poster scale.

### Hierarchy

- **Display** (`800`, `clamp(2.5rem, 11vw, 4.5rem)`, line-height `1.00`, tracking `-0.03em`): Hero titles, live Circle Shuffle prompt cards, and the full-bleed `"STOP!"` Buzzer Finale. Left-aligned on mobile and desktop so multi-line headlines stack tightly like a printed poster.
- **Headline** (`700`, `clamp(1.75rem, 6vw, 2.5rem)`, line-height `1.08`, tracking `-0.025em`): Page headers, active mode banners, revealed giver/receiver names on the Two-Way Handoff Card, and lobby room names.
- **Title** (`600`, `20px` / `1.25rem`, line-height `1.20`, tracking `-0.02em`): Mode switcher card titles, modal/section headers, mystery box hints, and trading floor player names.
- **Body** (`400`–`500`, `16px` / `1rem`, line-height `1.38`, tracking `-0.015em`): Primary UI copy, button labels, form inputs, and helper text. Locked to `16px–18px` (`max-w-[60ch]` for multi-line paragraphs) to prevent iOS Safari zoom on inputs and preserve Raw Materials' tight body scale.
- **Label** (`600`, `13px` / `0.8125rem`, line-height `1.20`, tracking `+0.02em`): Pill tags, status chips (`Scratching`, `Open to Trade`, `Ready`), form field labels, and uppercase micro-kickers (`uppercase tracking-[0.08em]` at `12px`).
- **Code / Index** (`700`, `24px–36px` for 4-char Room Codes & 4-digit Host PINs with `+0.12em` tracking; `500`, `12px–13px` with `tabular-nums` for `01`–`04` chapter indices and `16 / 20` host counters).

### Named Rules

**The Hard Voice Split Rule.** `Schibsted Grotesk` owns every interactive control, form field, button, badge, and body paragraph below `28px`. `Bricolage Grotesque` owns headlines and poster moments (`>= 28px`) and never appears on inputs or small UI chrome.

**The Tight Poster Leading Rule.** Display and Headline type locks to line-height `1.00–1.08` with tight negative tracking (`-0.025em` to `-0.03em`), never airy `leading-relaxed` display headlines.

**The Monospace Signal Rule.** Every 4-character Room Code, 4-digit Host PIN, `01`–`04` section index, and live scratched/ready ratio uses `JetBrains Mono` with `tabular-nums` so numbers never jitter across polling updates.

## Layout

Gift Exchange adapts Raw Materials' asymmetric anchor-plus-content rhythm to a **mobile-first portrait (`360px–430px`)** web app that scales gracefully to a tablet/desktop Host QR stage:

- **Mobile Portrait (default, `360px–639px`):** Single-column full-bleed flow on Bone Cream (`#f4e9e1`) with `16px` horizontal viewport gutters (`px-4`), `24px` vertical section spacing (`space-y-6`), `16px–20px` internal card padding, and `8px–12px` intra-component element gaps. Primary actions span full width (`w-full`, `min-h-12`) in the lower thumb zone.
- **Active Player Shell (`640px+`):** Centered reading/play column (`max-w-md` / `448px` for Home Welcome, Join Room, Room Setup, Chain Spin, Scratch & Trade, and Circle Shuffle; `max-w-2xl` / `672px` for the Home `Select Mode` 2×2 grid on `sm:+` and Mystery Box Pick's 3-column tile grid) so controls never stretch awkwardly across wide viewports.
- **Host Lobby & QR Stage (`768px+` / `md:` & `lg:`):** Expands to an asymmetric 2-column grid (`max-w-4xl` / `896px`, `grid-cols-[320px_1fr]`, `gap-6`) echoing Raw Materials' permanent-anchor model: the left anchor holds the scannable `RoomQrCode` frame and dark `Olive Slate` 4-digit Host PIN card, while the right column holds chapter mode switcher cards, host toggles, anti-spoiler roster, and Start controls.
- **Section Separation:** Alternate between the Bone Cream canvas, Paper White cards, and full-width tinted washes (`Sand`, `Sky Tint`, `Sage`, `Blush`) using `24px–48px` vertical rhythm instead of hairline horizontal dividers (`<hr>`).
- **Touch & Safe-Area Ergonomics:** All interactive targets (buttons, emoji tiles, hint chips, kick buttons, mystery boxes) enforce a hard `>= 44px` (`min-h-11 min-w-11`) hit area, with `48px` (`min-h-12`) for primary CTAs and inputs. Respect `env(safe-area-inset-bottom)` on sticky host bars and Circle Shuffle controls.

## Elevation & Depth

**Strictly flat — zero shadows, zero gradients, zero blur.** Every card, button, wheel, mystery box, scratch card, and toast sits flush on the Bone Cream canvas or a tinted wash with `box-shadow: none`. Depth and interactive hierarchy are communicated entirely through:

1. **Color Saturation Contrast:** Saturated chapter blocks and dark slates sit cleanly against the muted Bone Cream canvas.
2. **Active Color Inversion:** Selecting a numbered chapter mode card inverts its vivid fill to **Paper White** (`#ffffff`) with **Ink** (`#0e0e0e`) text and a crisp `2px` Ink border — instantly reading as `"you are here"` without glowing rings or drop-shadows.
3. **Border Weight Modulation:** Ghost buttons and secondary containers use a `1.5px–2px` Ink border at rest that thickens to `3px` on hover/active press.

### Named Rules

**The Flat-Only Rule.** Never use `shadow-*`, `drop-shadow-*`, `bg-gradient-*`, `backdrop-blur-*`, or glassmorphism anywhere in the app — including overlays, toasts, roulette wheels, and the Scratch & Trade canvas coat.

**The Inversion-Not-Elevation Rule.** Selected cards and active states communicate focus through flat fill inversion (`Paper White` or `Ink`) and `2px–3px` border thickening, never vertical shadow lift.

## Shapes

Every major surface shares one unmistakable rounded-rectangle geometry derived from Raw Materials:

- **Primary Containers & Controls (`16px` / `rounded-2xl`):** Cards, primary buttons, ghost buttons, text inputs, QR frames, mystery box tiles, scratch card canvases, mode switcher blocks, emoji picker tiles, and toast banners all lock to `16px` border radius.
- **Index & Count Badges (`24px` / `rounded-3xl`):** Compact status markers, chapter number badges (`01`–`04`), and player count tags.
- **Pills & Chips (`9999px` / `rounded-full`):** Single-word hint preset chips (`Cozy`, `Sweet`, `Useful`, `Funny`, `Shiny`), Trading Floor status tags (`Scratching`, `Open to Trade`, `Ready`), and toggle switches.
- **Borders & Strokes:** Flat `1.5px` or `2px` solid Ink (`#0e0e0e`) borders for Ghost Buttons, text inputs, active inverted cards, and opened Mystery Boxes; `1.5px` dashed Ink border strictly for a player's own disabled Mystery Box (`"Your gift"`).
- **Iconography:** Sparse, utilitarian single-color flat stroke glyphs (`lucide-react`, `16px–24px`, `strokeWidth={2.25}`) inheriting current text color. Never wrap icons in decorative gradient circles or drop-shadow badges.

### Named Rules

**The 16px Floor Rule.** Never use `4px` (`rounded`), `6px` (`rounded-md`), or `8px` (`rounded-lg`) corners on cards, buttons, inputs, or tiles — containers stay at `16px` (`rounded-2xl`) and pills stay fully rounded (`9999px`).

## Components

Every component is built flat, high-contrast, thumb-sized (`>= 44px`), and strictly bound to the tokens above. Motion across all interactive components honors `@media (prefers-reduced-motion: reduce)` by replacing travel/rotation/pulse animations with instant state swaps or subtle opacity transitions.

### Buttons

Confident, flat, ink-driven controls with zero shadow lift.

- **Shape:** Universal `16px` radius (`rounded-2xl`), minimum height `48px` (`min-h-12`), `14px 20px` padding, `Schibsted Grotesk` `16px` weight `600`.
- **Primary (Ink):** `Ink` (`#0e0e0e`) fill with `Bone Cream` (`#f4e9e1`) text. Hover/active shifts fill to `Charcoal` (`#242320`) + `Paper White` text with a brisk `100ms` transition (subtle `scale-[0.99]` press feedback when motion is allowed).
- **Ghost (Secondary Default):** Transparent fill, `1.5px–2px` `Ink` border, `Ink` text. Hover/active thickens border to `3px` (`outline` or inset border to prevent layout shift) with no background fill change.
- **Semantic / Chapter Confirm:** `Forest` (`#008163`) fill + `Paper White` text for `"Accept"` / `"I'm Happy / Ready"`; `Crimson` (`#ff003d`) fill + `Ink` text for destructive confirmations (`Kick`, `Stop Now`).
- **Focus & Disabled:** `3px` solid `Ink` focus-visible ring with `2px` `Bone Cream` offset; disabled buttons hold `45%` opacity (`cursor-not-allowed`) while keeping text legible.

### Chips

Tactile pill tags for quick one-tap hints and live status scanning.

- **Hint Preset Chips:** `9999px` pill, `min-h-11` (`44px`), `8px 14px` padding, `13px` `Schibsted Grotesk` weight `600`. Unselected: `Sand` (`#e7e4d0`) fill + `Ink` text. Selected: inverts to `Ink` fill + `Bone Cream` text.
- **Status Pills:** `9999px` pill, `4px 12px` padding, `12px–13px` weight `600`:
  - `Scratching` / `Waiting`: `Sand` (`#e7e4d0`) + `Ink`
  - `Open to Trade`: `Sky Tint` (`#cddae4`) + `Ink`
  - `Ready` / `Gift Set`: `Voltage Green` (`#05ff00`) + `Ink` (or `Forest` + `Paper White` on light banners)
  - `MC / Host Only`: `Olive Slate` (`#444639`) + `Bone Cream`

### Cards / Containers

Flat color-blocked shells that replace stacked card shadows with bold surface contrast.

- **Corner Style:** Strictly `16px` (`rounded-2xl`).
- **Paper Surface Card:** `Paper White` (`#ffffff`) fill, `Ink` text, `20px` padding, optional `1.5px` `Ink` border when sitting adjacent to another light surface.
- **Tinted Section Band:** Full-width `Sage`, `Blush`, `Sand`, `Sky Tint`, or `Celadon` fill, `20px–24px` padding, `Ink` text, zero border.
- **Dark Slate Host Card:** `Olive Slate` or `Plum Slate` fill, `Bone Cream` text, `16px–20px` padding, zero shadow.

### Inputs / Fields

High-legibility paper slots engineered to prevent mobile zoom and stay crisp in dim rooms.

- **Style:** `Paper White` (`#ffffff`) fill, `1.5px` solid `Ink` border, `16px` radius, `min-h-12` (`48px`), `12px 16px` padding, `16px` `Schibsted Grotesk` text (`JetBrains Mono` uppercase `+0.12em` tracking for 4-char Room Code and 4-digit Host PIN inputs).
- **Focus:** Border thickens to `2.5px` `Ink` plus `2px` offset focus ring in active chapter accent or `Ink`.
- **Error:** Border shifts to `Crimson` (`#ff003d`) paired with an inline error text message (`Ink` text inside a `Blush` or `Crimson` strip — never low-contrast light red text on cream).

### Navigation

Minimal, borderless chrome that keeps the party content dominant.

- **Top Header Bar:** Sits directly on `Bone Cream` (`#f4e9e1`) with `16px` vertical padding, zero border, zero background fill. Left: `"Gift Exchange"` wordmark (`17px–18px` `Schibsted Grotesk` weight `700` in `Ink`; links back to `/` from inner Home steps). Right: active `JetBrains Mono` step/mode badge (`4 MODES`, `STEP 02 / 02`, `STEP 02 / 03`, `STEP 03 / 03`), room code badge, or Ghost `"Back"` / `"Home"` links (on `/circle-shuffle?from=mode`, `"Back"` returns to `/?step=mode&mode=circle_shuffle` during setup and hides once live).
- **Home Step-by-Step Menu Flow (`/`):** Guided URL-backed wizard (`?step=mode|join|setup` with `mode=` preservation) separating intent (`Welcome`: `Host / Start a Game` or `Join a Room`) → `Select Mode` (`max-w-2xl` 2×2 grid on `sm:+` covering `01`–`04`) → `Room Setup` (`01`–`03`) or `/circle-shuffle?from=mode` (`04`), or `Join Room` (`/?step=join`).
- **Numbered Chapter Mode Switcher (`01`–`04`):** Direct mobile evolution of Raw Materials' Numbered Section Nav Cards. Each mode card (`16px` radius, `16px 20px` padding, zero shadow) displays a two-line stack: tiny `JetBrains Mono` index (`01`, `02`, `03`, `04` at `12px`) over the mode name (`20px` `Schibsted Grotesk` `600`) and 1-line summary in its chapter color (`Ember Orange` + `Ink`, `Pulse Violet` + `Paper White`, `Cobalt Blue` + `Paper White`, `Crimson` + `Ink`). Selecting a mode inverts that card to **Paper White** (`#ffffff`) with `Ink` text and a `2px` `Ink` border.

### Signature Components

#### Room QR & Host PIN Stage (`RoomQrCode` & Host PIN Card)
- **QR Frame:** Crisp `Paper White` (`#ffffff`) `16px`-radius container (`1.5px` `Ink` border, generous `16px` quiet zone) rendering a native `<svg>` QR matrix with `Ink` (`#0e0e0e`) modules, paired with an oversized `JetBrains Mono` 4-character Room Code (`32px–36px`, `+0.12em` tracking) and a `"Copy Link"` Ghost Button.
- **Host PIN Card (Host-only):** Flat `Olive Slate` (`#444639`) `16px` block with `Bone Cream` label `"HOST RECOVERY PIN (KEEP PRIVATE)"` and `JetBrains Mono` 4-digit code. Never rendered for non-host players.

#### Anti-Spoiler Lobby Roster & Gift Hint Picker (`LobbyView` & `GiftHintPicker`)
- **Participant Row:** Flat `Paper White` or `Bone Cream` row (`min-h-12`, `16px` radius) showing **only** player name, host/MC pill, and a flat `"Gift Set"` / `"Needs Hint"` status badge — strictly zero emoji or hint word next to any player's name. Host kick action uses a compact `44px` Ghost/Crimson button.
- **Gift Hint Picker:** 24 curated emoji tiles in a responsive `4`–`6` column grid (`min-h-11`, `16px` radius, `Paper White` unselected → `Ink` fill selected) + custom emoji input + single-word hint input + wrapping `9999px` `Sand`/`Ink` preset chips.

#### Chain Spin Wheel (`ChainSpinView`)
- **Geometry:** Flat SVG roulette (`zero drop-shadow`, `zero gradient`) dividing `unvisitedIds` into alternating chapter hues and tinted washes (`Ember Orange`, `Sand`, `Pulse Violet`, `Sage`, `Cobalt Blue`, `Blush`, `Caution Yellow`, `Sky Tint`) separated by crisp `2px` `Ink` radii, with contrast-matched wedge labels (`Ink` on light/orange/yellow; `Paper White` on violet/cobalt) and a bold `Ink` top pointer triangle.
- **Motion:** Smooth cubic-bezier deceleration (`cubic-bezier(0.12, 0.85, 0.18, 1)`, `~2.4s`) keyed on `lastSpin?.spinId`, collapsing to an immediate highlight under `prefers-reduced-motion`.
- **Live Turn Banner:** Full-width `Ember Orange` (`#ff3d00`) `16px` block with `Ink` typography announcing `"$P_{k+1}$, hand your gift to $P_k$! Next up: $P_{k+1}$ spins."`, paired with full-width `Ink` `"Spin"` / `"Close the Loop"` CTA and a 2-tap `Olive Slate` Host Rescue bar.

#### Mystery Box Tile Grid & Golden Swap Callout (`MysteryBoxView`)
- **Unopened Box (Selectable):** Flat `Pulse Violet` (`#5900cc`) `16px` tile (`min-h-[104px]`) displaying large emoji (`32px`) over `Paper White` 1-word hint (`16px` `600`).
- **Own Box (`isMine`, turns $T_1 \dots T_{N-1}$):** Flat `Celadon` (`#ddded3`) `16px` tile with `1.5px` dashed `Ink` border, muted opacity, and an `Ink` `"Your gift"` badge (`disabled` until $T_N$).
- **Opened Box:** Flat `Paper White` (`#ffffff`) `16px` tile with `1.5px` `Ink` border showing the emoji + hint and clear `"Brought by X · Won by Y"` attribution in `Ink` / `Charcoal`.
- **Golden Swap Panel:** High-salience `Caution Yellow` (`#ffff00`) `16px` block with `Ink` text announcing mandatory swap (`"You found your own gift — pick anyone's gift to swap with!"`) or optional Keep/Swap choices, with crisp `Ink` target buttons.

#### Flat Zine Scratch Card & Trading Floor (`ScratchCard` & `ScratchTradeView`)
- **Flat Zine Scratch Coat (`ScratchCard`):** Strictly honors the zero-gradient rule — `<canvas>` (`16px` radius, `2px` `Ink` border) painted with a solid matte `Ink` (`#0e0e0e`) base, flat diagonal `Cobalt Blue` (`#2835f8`) and `Bone Cream` (`#f4e9e1`) graphic stripes, and bold `"SCRATCH TO REVEAL"` stencil lettering. Rubbing punches through (`destination-out`) to reveal the flat `Paper White` gift card (`emoji + 1-word hint`) beneath, auto-clearing at `>= 45%` rubbed. Directly below sits an accessible `"Tap to Scratch"` Ghost Button (`min-h-12`).
- **Trading Floor:** Incoming swap banner rendered in `Caution Yellow` (`#ffff00`) + `Ink` with `Forest` `"Accept"` and Ghost `"Decline"` buttons; player's own held gift in a `Cobalt Blue` (`#2835f8`) + `Paper White` card with `"I'm Happy / Ready"` toggle; outgoing offer in `Sky Tint`; participant list with `9999px` status pills and `"Offer Swap"` actions; and a `Plum Slate` (`#493648`) + `Bone Cream` Host Lock & Reveal bar with inline `"Confirm Reveal"` step.

#### Circle Shuffle Prompt Poster & Buzzer Finale (`CircleShuffleGame`)
- **Live Round:** Framed by Chapter `04` (`Crimson` `#ff003d` header/band with `Ink` index `04`), centering a large `Paper White` `16px` poster card with left-aligned `Bricolage Grotesque` `display`-scale prompt copy (`1.00–1.05` line-height) legible from several feet away.
- **Mystery Rhythm Bar:** Full-width `6px–8px` flat `Ember Orange` (`#ff3d00`) / `Ink` horizontal pulse strip building suspense without ever displaying remaining seconds (freezes cleanly on Pause; static solid bar under `prefers-reduced-motion`).
- **Buzzer Finale:** Snaps to a full-bleed `Caution Yellow` (`#ffff00`) surface with poster-scale `Ink` (`#0e0e0e`) headline `"STOP! Keep the gift in your hands!"`, a flat `Paper White` self-gift reminder strip (`"Ended up holding your own gift? Swap with the person on your left!"`), `Ink` `"Play Another Round"` CTA, and Ghost `"Change Settings"` button.

#### Two-Way Handoff Card & Toast Banner (`HandoffCard` & `ToastBanner`)
- **Two-Way Handoff Card:** Twin stacked (mobile) or side-by-side (`sm:+`) flat `16px` blocks:
  - **Receive Block:** `Forest` (`#008163`) fill + `Paper White` text — uppercase micro-label `"YOU RECEIVE FROM"`, `Headline`-scale giver name, and optional `emoji + word` pill.
  - **Give Block:** `Cocoa Slate` (`#4a3937`) fill + `Bone Cream` text — uppercase micro-label `"GIVE YOUR GIFT TO"` and `Headline`-scale receiver name.
  - **MC-Only Banner & Replay:** `Olive Slate` info card when `!isPlaying`, plus full-width `Ink` `"Play Again (Same Room)"` host CTA.
- **Toast Banner:** Flat `16px` alert bar (`zero shadow`) with `>= 44px` dismiss button — `info`: `Sky Tint` + `Ink`; `success`: `Forest` + `Paper White`; `error`: `Crimson` + `Ink` (and `Caution Yellow` + `Ink` for neutral blocked-swap or session-expired notices).

## Do's and Don'ts

### Do:
- **Do** anchor every page on `Bone Cream` (`#f4e9e1`) and separate sections using flat `Paper White` cards, saturated chapter blocks, or the five warm tinted washes (`Sage`, `Blush`, `Sand`, `Sky Tint`, `Celadon`).
- **Do** enforce **The Venue Contrast Rule**: pair `Ink` (`#0e0e0e`) text with `Ember Orange`, `Crimson`, `Caution Yellow`, `Voltage Green`, and all tinted washes; pair `Paper White` (`#ffffff`) with `Forest`; pair `Paper White` or `Bone Cream` with `Pulse Violet`, `Cobalt Blue`, `Ink`, and all four Dark Slates.
- **Do** lock all cards, buttons, inputs, QR frames, mystery boxes, and scratch canvases to `16px` (`rounded-2xl`), badges to `24px`, and hint/status chips to `9999px` pills.
- **Do** keep `Schibsted Grotesk` on every button, input, badge, and body copy (`16px–18px`), `Bricolage Grotesque` on headlines/poster prompts (`line-height: 1.00–1.08`), and `JetBrains Mono` (`tabular-nums`) on 4-char Room Codes, 4-digit PINs, and `01`–`04` indices.
- **Do** invert selected mode switcher cards to `Paper White` (`#ffffff`) with `Ink` text and a `2px` `Ink` border so active state is unmistakable without drop-shadows.
- **Do** render the Scratch & Trade scratch layer as a flat matte `Ink` + `Cobalt Blue` + `Bone Cream` graphic print with an accessible `"Tap to Scratch"` Ghost Button directly below.
- **Do** keep all touch targets `>= 44px` (`48px` for primary actions/inputs) and honor `prefers-reduced-motion` across wheel spin, pulse bars, and card flips.

### Don't:
- **Don't** add drop-shadows (`shadow-*`), inner shadows, metallic or color gradients (`bg-gradient-*`), or blur/glassmorphism (`backdrop-blur-*`) anywhere — the entire system is strictly flat.
- **Don't** put white or `Bone Cream` text on `Caution Yellow`, `Voltage Green`, `Ember Orange`, or small `Crimson` labels — they fail dim-venue contrast.
- **Don't** use `4px`, `6px`, or `8px` corner radii (`rounded`, `rounded-md`, `rounded-lg`) on any card, tile, button, or input.
- **Don't** leak any player's gift emoji or 1-word hint inside the Lobby roster UI or show the 4-digit Host PIN card to non-host clients.
- **Don't** display remaining seconds or a countdown bar on Circle Shuffle — only the mystery flat pulsing rhythm bar.
- **Don't** introduce Tailwind stock grays (`gray-*`, `slate-*`, `zinc-*`), generic holiday red/green palettes, or proprietary unbundled fonts.

## Implementation Tokens (Tailwind v4)

Consumed verbatim by `src/app/globals.css` and paired with `next/font/google` CSS variables (`--font-bricolage-grotesque`, `--font-schibsted-grotesk`, `--font-jetbrains-mono`) on `<html>` in `src/app/layout.tsx`. Values match the normative YAML frontmatter above.

```css
@theme inline {
  /* Primary Chapter Accents */
  --color-ember-orange: #ff3d00;
  --color-pulse-violet: #5900cc;
  --color-cobalt-blue: #2835f8;
  --color-crimson: #ff003d;

  /* Secondary Signal Accents */
  --color-caution-yellow: #ffff00;
  --color-voltage-green: #05ff00;
  --color-forest: #008163;

  /* Neutrals */
  --color-ink: #0e0e0e;
  --color-charcoal: #242320;
  --color-bone-cream: #f4e9e1;
  --color-paper-white: #ffffff;

  /* Warm Tinted Washes */
  --color-sage: #cee4cd;
  --color-blush: #e4d0cd;
  --color-sand: #e7e4d0;
  --color-sky-tint: #cddae4;
  --color-celadon: #ddded3;

  /* Hue-Tinted Dark Slates */
  --color-olive-slate: #444639;
  --color-forest-slate: #374936;
  --color-cocoa-slate: #4a3937;
  --color-plum-slate: #493648;

  /* Typography — bound to next/font/google variables on <html> */
  --font-display: var(--font-bricolage-grotesque), ui-sans-serif, system-ui, sans-serif;
  --font-sans: var(--font-schibsted-grotesk), ui-sans-serif, system-ui, sans-serif;
  --font-mono: var(--font-jetbrains-mono), ui-monospace, SFMono-Regular, monospace;

  /* Radii */
  --radius-surface: 16px;
  --radius-badge: 24px;
  --radius-pill: 9999px;

  /* Spacing (8px base) */
  --spacing-xs: 8px;
  --spacing-sm: 12px;
  --spacing-md: 16px;
  --spacing-lg: 24px;
  --spacing-xl: 32px;
  --spacing-2xl: 48px;
}
```
