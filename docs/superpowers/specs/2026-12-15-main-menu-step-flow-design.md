# Main Menu Step-by-Step Navigation — Design Document

**Date:** 2026-12-15  
**Scope:** Small change (home menu flow, `/circle-shuffle` back link, and UI tests; no API or game-engine changes)

---

## 1. Intent & Why

Currently, [src/app/page.tsx](file:///d:/Project/gift-exchange/src/app/page.tsx) dumps every main-menu action onto one long scrolling screen: 3 room modes, the full room creation form, Join Room, and `04 Circle Shuffle` separated at the bottom. Guests holding a 4-letter code have to scroll past host setup, and Circle Shuffle feels disconnected from the rest of the modes. Replacing that wall of controls with a focused, step-by-step flow makes it immediately clear how to start or join a game on both desktop and mobile.

---

## 2. Goals, Non-Goals & Anti-Goals

- **Goals:**
  - Guided step-by-step main menu starting with **Host / Start a Game** vs. **Join a Room** on Step 1.
  - Unified **Select Mode** step listing all 4 modes together (`01 Chain Spin`, `02 Mystery Box Pick`, `03 Scratch & Trade`, `04 Circle Shuffle`).
  - Deliberate card-highlight + **Continue** progression on Step 1 and Step 2, with `← Back` and browser Back-button support at every step.
  - Clean desktop fit (2×2 mode grid on `sm:`+ so all 4 modes fit without scrolling) while staying mobile-first.
- **Non-Goals:**
  - Changing room creation APIs, Redis/in-memory store logic, `/room/[code]` lobby/game flows, or the `DESIGN.md` visual palette/typography system.
- **Anti-Goals:**
  - Breaking direct links or bookmarks to `/room/[code]` or `/circle-shuffle`.
  - Losing half-typed host form fields when navigating back and forth within the wizard.

---

## 3. Constraints

- Must preserve `DESIGN.md` rules: strictly flat (`box-shadow: none`), `rounded-2xl` containers, `Paper White` + `2px Ink` inversion for highlighted/selected cards, chapter hues (`01` Ember Orange, `02` Pulse Violet, `03` Cobalt Blue, `04` Crimson), and `min-h-11`/`min-h-12` hit targets.
- Must work cleanly in Next.js App Router (`useSearchParams` wrapped in `<Suspense>` on `/`) and keep `<CircleShuffleGame />` testable standalone without requiring router mocks.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs |
|---|---|---|
| **1. Pure local React state on `/`** | Track `step` and selections in `useState`; `Continue` on Circle Shuffle pushes `/circle-shuffle`. | Simplest code, **but** browser Back leaves the site instead of stepping backward, and returning from `/circle-shuffle` resets to Step 1. |
| **2. URL-synced step wizard on `/` (`?step=...`) + `/circle-shuffle` *(Chosen)*** | Sync steps via query params (`/` → `/?step=mode` → `/?step=setup&mode=...` or `/?step=join`) while keeping form inputs in component state; `04 Circle Shuffle` navigates to `/circle-shuffle?from=mode` with `← Back` returning to `/?step=mode&mode=circle_shuffle`. | Requires `<Suspense>` around `useSearchParams()`, **but** browser Back/Forward and refresh work at every step (including back from Circle Shuffle to Select Mode) with zero network fetches between steps. |
| **3. Separate App Router pages per step** | Split into `/`, `/mode`, `/setup/[mode]`, `/join`, `/circle-shuffle`. | Path-based URLs, **but** spreads one short menu across 4+ route files, adds route loads on venue Wi-Fi, and drops typed fields on back navigation. |

**Decision:** The user selected **Approach 2** for real Back-button support across every step and instant transitions without extra route fetches.

---

## 5. Step Flow & Behavior

```text
[ Step 1: Welcome (/) ]
  (Highlight card + Continue)
  ├── "Host / Start a Game" ──▶ [ Step 2: Select Mode (/?step=mode) ]
  │                               (Highlight 01–04 card + Continue)
  │                               ├── 01–03 (Room modes) ──▶ [ Step 3: Room Setup (/?step=setup&mode=...) ] ──▶ /room/CODE
  │                               └── 04 Circle Shuffle  ──▶ [ Step 3: Round Setup (/circle-shuffle?from=mode) ] ──▶ Live Game
  │
  └── "Join a Room" ──────────▶ [ Step 2: Enter Code (/?step=join) ] ──▶ /room/CODE
```

### User-Confirmed Behavior
- **Intent-first Step 1:** Two large selectable cards — **Host / Start a Game** and **Join a Room** — plus a **Continue** CTA.
- **4-Mode Step 2:** **Select Mode** displays all 4 modes (`01 Chain Spin`, `02 Mystery Box Pick`, `03 Scratch & Trade`, `04 Circle Shuffle`) together.
- **Highlight-then-Continue:** On Step 1 and Step 2, clicking a card highlights it (using `Paper White` fill + `2px Ink` border + `Selected` pill); clicking **Continue** advances to the next step.

### Agent Calls (for confirmation)
- **Unselected initial state on Step 1 & Step 2:** Both steps start with no card highlighted and **Continue** disabled until the user selects a card, ensuring deliberate confirmation. When navigating back from Step 3 (or from `/circle-shuffle?from=mode`), the previously chosen mode remains highlighted via the `mode` query param so **Continue** is immediately enabled.
- **Desktop & mobile layout:**
  - Step 1 (`/`), Join (`/?step=join`), and Room Setup (`/?step=setup&mode=...`) stay in the focused `max-w-md` (`448px`) column.
  - Select Mode (`/?step=mode`) widens to `max-w-2xl` (`672px`) with `grid-cols-1 sm:grid-cols-2 gap-3` so all 4 mode cards fit cleanly above the fold on desktop.
- **Step indicator & Back controls:** Each step displays a compact monospace step label (`STEP 01 / 03`, `STEP 02 / 03`, etc.) and a `← Back` button on Steps 2 and 3.
- **Room Setup Step (`/?step=setup&mode=...`):** Shows a compact badge of the chosen mode (`01–03`), `Your name`, `Room name (optional)`, `Your role` (`I'm joining the exchange` / `MC / Host only`), conditional `GiftHintPicker` (for `mystery_box` / `scratch_trade` when joining), and `Create Room`.
- **Circle Shuffle integration:** Selecting `04 Circle Shuffle` + **Continue** navigates to `/circle-shuffle?from=mode`. `src/app/circle-shuffle/page.tsx` reads `searchParams` and passes an optional `backHref="/?step=mode&mode=circle_shuffle"` to `<CircleShuffleGame />`, adding a `← Back` button next to `Home` in setup while keeping direct visits to `/circle-shuffle` unchanged.
- **Invalid URL fallback:** Unknown `?step` values fall back to Step 1 (`/`). `step=setup` with missing/invalid `mode` or `mode=circle_shuffle` falls back to `/?step=mode` (or redirects to `/circle-shuffle?from=mode` if `mode=circle_shuffle`).

---

## 6. Left to the Builder

- Exact component decomposition (`HomeWizard` vs. step subcomponents), copy polish for the Step 1 cards and `Continue` button labels, keyboard/focus transitions across steps, and updating component/integration tests in `tests/components/home-and-shared.test.tsx` and `tests/components/circle-shuffle.test.tsx`.
