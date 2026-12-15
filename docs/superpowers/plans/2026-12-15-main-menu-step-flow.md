# Main Menu Step-by-Step Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the single-page home landing screen with a URL-synced, step-by-step main menu flow (`Welcome` → `Select Mode (01–04 including Circle Shuffle)` → `Room Setup` / `Circle Shuffle` or `Join Room`) using highlight-then-Continue card selection and responsive desktop layout.

**Architecture:** Extract pure step resolution, URL query builders, and the unified 4-mode catalog into `src/components/home/menu-flow.ts`; build a client `HomeWizard` component synced with `useSearchParams()` inside a `<Suspense>` boundary in `src/app/page.tsx`; and wire a `<Suspense>` `?from=mode` back-link bridge in `src/app/circle-shuffle/page.tsx` passing an optional `backHref` prop into `CircleShuffleGame`.

**Tech Stack:** Next.js 15 (App Router, `output: 'standalone'`), React 19, TypeScript 5, Tailwind CSS v4, `lucide-react`, Vitest + Testing Library + jsdom.

**Spec:** [docs/superpowers/specs/2026-12-15-main-menu-step-flow-design.md](file:///d:/Project/gift-exchange/docs/superpowers/specs/2026-12-15-main-menu-step-flow-design.md)  
**Design System:** [DESIGN.md](file:///d:/Project/gift-exchange/DESIGN.md)

## Global Constraints

- Preserve `DESIGN.md` visual system: Bone Cream (`#f4e9e1`) canvas, Paper White (`#ffffff`) active/selected cards and forms, Ink (`#0e0e0e`) borders and primary CTAs, Charcoal (`#242320`) secondary copy, Sand (`#e7e4d0`) / Sky Tint (`#cddae4`) tinted washes, and chapter colors (`01` Ember Orange `#ff3d00` + Ink, `02` Pulse Violet `#5900cc` + Paper White, `03` Cobalt Blue `#2835f8` + Paper White, `04` Crimson `#ff003d` + Ink).
- Strictly flat (`box-shadow: none`, no gradients, no blur), universal `rounded-2xl` (`16px`) cards/buttons/inputs (`rounded-3xl` badges, `rounded-full` pills), and `min-h-11` / `min-h-12` hit targets.
- Selected cards on Step 1 and Step 2 must invert to `bg-paper-white text-ink border-2 border-ink` with a `Selected` badge; `Continue` remains disabled until a card is highlighted.
- Step 1 (`Welcome`), Step 2 (`Join Room`), and Step 3 (`Room Setup`) use `max-w-md` (`448px`); Step 2 (`Select Mode`) expands to `max-w-2xl` (`672px`) with `grid-cols-1 sm:grid-cols-2 gap-3`.
- Direct routes `/room/[code]` and `/circle-shuffle` must continue to work standalone; `<CircleShuffleGame />` must render cleanly in tests with zero `next/navigation` mocks.
- Use `useSearchParams()` only inside `<Suspense>` boundaries so `next build` statically pre-renders `/` and `/circle-shuffle` without errors.

## Review Focus

- **Unselected `Continue` guard:** On Step 1 and Step 2, `Continue` must be disabled while no card is highlighted and must not navigate until the user explicitly highlights an option. *(Pinned in Task 2)*
- **Malformed/invalid query parameters:** `?step=unknown`, `?step=setup` without `?mode`, or `?step=setup&mode=circle_shuffle` must resolve safely (`welcome` or `mode` fallback) without throwing or rendering an empty state. *(Pinned in Tasks 1 & 2)*
- **Back-navigation state preservation:** Returning via `← Back` (or browser Back) from Step 3 (`?step=setup&mode=mystery_box`) or `/circle-shuffle?from=mode` must keep the prior mode highlighted on Step 2, and in-wizard back/forward navigation must preserve half-typed `hostName`, `roomName`, `hostHint`, and `joinCode`. *(Pinned in Tasks 2 & 3)*
- **Join Room code validation & edit recovery:** Space-padded lowercase codes like `" abcd "` must push `/room/ABCD`, ambiguous codes like `"AB01"` must show a `role="alert"` error without navigating, and editing the input after an error clears the alert and keeps the button interactive. *(Pinned in Task 2)*
- **Direct `/circle-shuffle` vs. `?from=mode` entry:** Direct `/circle-shuffle` visits must render only `Home` (`/`) in the setup header, while `/circle-shuffle?from=mode` renders `← Back` pointing to `/?step=mode&mode=circle_shuffle` alongside `Home`. *(Pinned in Task 3)*

---

## File Structure

- **Create:** `src/components/home/menu-flow.ts` — Pure menu step types, unified `MENU_MODES` (`01–04`), `resolveMenuStep`, and `buildStepHref`.
- **Create:** `src/components/home/HomeWizard.tsx` — Client step-by-step wizard (`Welcome` → `Select Mode` / `Join Room` → `Room Setup`) using `useSearchParams()` and `useRouter()`.
- **Create:** `tests/lib/menu-flow.test.ts` — Unit tests for `resolveMenuStep`, `buildStepHref`, and `MENU_MODES`.
- **Modify:** `src/app/page.tsx` — Replace single-page implementation with `<Suspense>` wrapping `<HomeWizard />`.
- **Modify:** `src/components/circle-shuffle/CircleShuffleGame.tsx` — Accept optional `backHref?: string` prop and show `← Back` in the setup header when `phase === 'setup'` and `backHref` is provided.
- **Create:** `src/components/circle-shuffle/CircleShuffleEntry.tsx` — Small `'use client'` bridge reading `useSearchParams().get('from') === 'mode'` and passing `backHref` into `<CircleShuffleGame />`.
- **Modify:** `src/app/circle-shuffle/page.tsx` — Keep `metadata` export and wrap `<CircleShuffleEntry />` in `<Suspense fallback={<CircleShuffleGame />}>`.
- **Modify:** `tests/components/home-and-shared.test.tsx` — Update Home tests for the step-by-step wizard, card highlighting, all 4 modes in Select Mode, Join, and Room creation.
- **Modify:** `tests/components/circle-shuffle.test.tsx` — Add tests for `backHref` behavior on `CircleShuffleGame` and `CircleShufflePage`.
- **Modify:** `DESIGN.md` — Update Home screen layout notes (`max-w-2xl` 2×2 Select Mode desktop grid and step-by-step entry).

---

### Task 1: Menu Step Resolver, URL Builder & Unified 4-Mode Catalog

**Files:**
- Create: `src/components/home/menu-flow.ts`
- Test: `tests/lib/menu-flow.test.ts`

**Interfaces:**
- Consumes: `ROOM_MODE_LIST`, `RoomModeMeta` from `src/components/room/mode-meta.ts`; `RoomMode` from `src/lib/types.ts`.
- Produces:
  - `export type MenuIntent = 'host' | 'join'`
  - `export type GameModeChoice = RoomMode | 'circle_shuffle'`
  - `export type MenuStep = { kind: 'welcome' } | { kind: 'join' } | { kind: 'mode'; preselectedMode: GameModeChoice | null } | { kind: 'setup'; mode: RoomMode }`
  - `export interface MenuModeOption { id: GameModeChoice; index: string; title: string; summary: string; requirement: string; chapterClass: string; badge: string }`
  - `export const MENU_MODES: readonly MenuModeOption[]`
  - `export function isRoomMode(value: string | null | undefined): value is RoomMode`
  - `export function isGameModeChoice(value: string | null | undefined): value is GameModeChoice`
  - `export function resolveMenuStep(stepParam: string | null, modeParam: string | null): MenuStep`
  - `export function buildStepHref(target: MenuStep): string`
  - `export const CIRCLE_SHUFFLE_ENTRY_HREF = '/circle-shuffle?from=mode'`

- [ ] **Step 1: Write the failing unit tests in `tests/lib/menu-flow.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import {
  buildStepHref,
  CIRCLE_SHUFFLE_ENTRY_HREF,
  MENU_MODES,
  resolveMenuStep,
} from '@/components/home/menu-flow';

describe('menu-flow helpers', () => {
  it('lists all 4 game modes in order 01 through 04 including Circle Shuffle', () => {
    expect(MENU_MODES.map((m) => [m.index, m.id, m.title])).toEqual([
      ['01', 'chain_spin', 'Chain Spin'],
      ['02', 'mystery_box', 'Mystery Box Pick'],
      ['03', 'scratch_trade', 'Scratch & Trade'],
      ['04', 'circle_shuffle', 'Circle Shuffle'],
    ]);
  });

  it('resolves valid and malformed query params safely', () => {
    expect(resolveMenuStep(null, null)).toEqual({ kind: 'welcome' });
    expect(resolveMenuStep('unknown', null)).toEqual({ kind: 'welcome' });
    expect(resolveMenuStep('join', null)).toEqual({ kind: 'join' });
    expect(resolveMenuStep('mode', null)).toEqual({ kind: 'mode', preselectedMode: null });
    expect(resolveMenuStep('mode', 'circle_shuffle')).toEqual({
      kind: 'mode',
      preselectedMode: 'circle_shuffle',
    });
    expect(resolveMenuStep('setup', 'mystery_box')).toEqual({
      kind: 'setup',
      mode: 'mystery_box',
    });
    expect(resolveMenuStep('setup', null)).toEqual({ kind: 'mode', preselectedMode: null });
    expect(resolveMenuStep('setup', 'circle_shuffle')).toEqual({
      kind: 'mode',
      preselectedMode: 'circle_shuffle',
    });
    expect(resolveMenuStep('setup', 'invalid')).toEqual({ kind: 'mode', preselectedMode: null });
  });

  it('builds deterministic step URLs including mode preservation for Back navigation', () => {
    expect(buildStepHref({ kind: 'welcome' })).toBe('/');
    expect(buildStepHref({ kind: 'join' })).toBe('/?step=join');
    expect(buildStepHref({ kind: 'mode', preselectedMode: null })).toBe('/?step=mode');
    expect(buildStepHref({ kind: 'mode', preselectedMode: 'circle_shuffle' })).toBe(
      '/?step=mode&mode=circle_shuffle',
    );
    expect(buildStepHref({ kind: 'setup', mode: 'scratch_trade' })).toBe(
      '/?step=setup&mode=scratch_trade',
    );
    expect(CIRCLE_SHUFFLE_ENTRY_HREF).toBe('/circle-shuffle?from=mode');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/lib/menu-flow.test.ts`
Expected: FAIL — `Cannot find module '@/components/home/menu-flow'`.

- [ ] **Step 3: Implement `src/components/home/menu-flow.ts`**

Build `MENU_MODES` from `ROOM_MODE_LIST` (`01`–`03`, with badge `'Multiplayer Room'`) plus `04 Circle Shuffle` (`id: 'circle_shuffle'`, `index: '04'`, `title: 'Circle Shuffle'`, `summary: 'Play right now on one phone. Pass gifts to live prompts until the mystery buzzer hits.'`, `requirement: 'Any group size · 1 phone · No room needed'`, `chapterClass: 'bg-crimson text-ink'`, `badge: 'Instant 1-Phone'`). Implement `isRoomMode`, `isGameModeChoice`, `resolveMenuStep`, `buildStepHref`, and `CIRCLE_SHUFFLE_ENTRY_HREF`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/lib/menu-flow.test.ts`
Expected: PASS (3/3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/home/menu-flow.ts tests/lib/menu-flow.test.ts
git commit -m "feat: add step-by-step home menu flow helpers and 4-mode catalog"
```

---

### Task 2: Step-by-Step `HomeWizard` & `src/app/page.tsx`

**Files:**
- Create: `src/components/home/HomeWizard.tsx`
- Modify: `src/app/page.tsx`
- Modify: `tests/components/home-and-shared.test.tsx`

**Interfaces:**
- Consumes: `MenuIntent`, `GameModeChoice`, `MenuStep`, `MENU_MODES`, `resolveMenuStep`, `buildStepHref`, `CIRCLE_SHUFFLE_ENTRY_HREF` from `src/components/home/menu-flow.ts`; `ROOM_MODE_MAP`, `validateClientGiftHint` from `src/components/room/mode-meta.ts`; `GiftHintPicker`, `ToastBanner`, `createRoom`, `ApiError`, `saveRoomSession`, `ROOM_CODE_ALPHABET`, `ROOM_CODE_LENGTH`.
- Produces: `export function HomeWizard()` in `src/components/home/HomeWizard.tsx`, and `export default function HomePage()` in `src/app/page.tsx` rendering `<Suspense>` around `<HomeWizard />`.

- [ ] **Step 1: Update home tests in `tests/components/home-and-shared.test.tsx` to cover the step-by-step flow**

Update the mock setup at the top of `tests/components/home-and-shared.test.tsx` to provide reactive `useSearchParams()` backed by a test-mutable `URLSearchParams` (updating on `pushMock` calls or helper navigation), and replace the single-page home tests with tests pinning:
1. **Step 1 Welcome + disabled `Continue` + Join flow (`Review Focus #1 & #4`):**
   - On `/`, `Continue` button is initially disabled; neither `Host / Start a Game` nor `Join a Room` has `aria-pressed="true"`.
   - Clicking `Join a Room` highlights it (`aria-pressed="true"`) and enables `Continue`; clicking `Continue` navigates to `/?step=join`.
   - On `/?step=join`, entering `"AB01"` and clicking `Join Room` displays `role="alert"` matching `/4-character room code/i` without pushing `/room/...`; clearing and pasting `" wxyz "` pushes `/room/WXYZ`; clicking `← Back` navigates back to `/`.
2. **Host step flow across all 4 modes + Mystery Box room creation (`Review Focus #1 & #3`):**
   - On `/`, click `Host / Start a Game` → `Continue` → navigates to `/?step=mode`.
   - Select Mode displays all 4 modes (`Chain Spin`, `Mystery Box Pick`, `Scratch & Trade`, `Circle Shuffle`) with `Continue` disabled until one is selected.
   - Click `Mystery Box Pick` → `aria-pressed="true"` and `Continue` enables → click `Continue` → navigates to `/?step=setup&mode=mystery_box`.
   - On Room Setup (`/?step=setup&mode=mystery_box`), verify `GiftHintPicker` (`Cozy` chip) renders when joining, hides when toggling `MC / Host only`, reappears when toggling `I'm joining the exchange`, then fill `Your name` (`Sam`), `Room name` (`Winter Swap`), pick `Cozy`, click `Create Room`, and assert `POST /api/rooms`, `localStorage` session persistence, and `pushMock` to `/room/WXYZ`.
   - Verify `← Back` from Room Setup pushes `/?step=mode&mode=mystery_box` and preserves `Sam` / `Winter Swap` if returning forward to setup.
3. **Circle Shuffle inside Select Mode + malformed query param fallback (`Review Focus #2`):**
   - On `/?step=mode&mode=circle_shuffle`, `Circle Shuffle` is pre-highlighted (`aria-pressed="true"`) and `Continue` is enabled; clicking `Continue` pushes `/circle-shuffle?from=mode`.
   - Rendering `HomePage` with `?step=bogus` falls back to Step 1 (`Welcome`); `?step=setup&mode=circle_shuffle` falls back to Step 2 (`Select Mode`) with `Circle Shuffle` highlighted.

Keep all existing shared-component tests in `tests/components/home-and-shared.test.tsx` (`GiftHintPicker`, `RoomQrCode`, `HandoffCard`, `ToastBanner`) untouched.

- [ ] **Step 2: Run home test suite to verify new tests fail**

Run: `npx vitest run tests/components/home-and-shared.test.tsx`
Expected: FAIL — new step UI elements (`Continue`, `Host / Start a Game`, etc.) not rendered yet.

- [ ] **Step 3: Implement `src/components/home/HomeWizard.tsx` and update `src/app/page.tsx`**

Implement `HomeWizard` with:
- Step resolution from `useSearchParams()` (`resolveMenuStep(searchParams.get('step'), searchParams.get('mode'))`).
- Local component state for `welcomeChoice: MenuIntent | null` (starts `null`), `selectedMode: GameModeChoice | null` (synced when `step.kind === 'mode'` and `step.preselectedMode` changes), `hostName`, `roomName`, `hostIsPlaying`, `hostHint`, `hintError`, `createError`, `creating`, `joinCode`, `joinError`, `joining`.
- Header (`max-w-md` on `welcome`/`join`/`setup`, `max-w-2xl` on `mode`): `Gift Exchange` (`Link` to `/` when `step.kind !== 'welcome'`, text span on `welcome`) + monospace pill (`4 MODES` on `welcome`, `STEP 02 / 02` on `join`, `STEP 02 / 03` on `mode`, `STEP 03 / 03` on `setup`).
- **Step 1 (`welcome`, `max-w-md`):** Hero title (`Zero-prop party gift exchange.`) + compact subtitle + two selectable cards (`Host / Start a Game` in `bg-sand`, `Join a Room` in `bg-sky-tint`, both inverting to `bg-paper-white text-ink border-2 border-ink` with `Selected` pill when active) + full-width `Continue` primary CTA (`disabled={!welcomeChoice}`).
- **Step 2 Host (`mode`, `max-w-2xl`):** `← Back` (`/?` / `/`) + `Select Mode` heading + `grid grid-cols-1 sm:grid-cols-2 gap-3` rendering all 4 `MENU_MODES` (`01`–`04`) with `aria-pressed`, `Selected` pill + `Paper White` inversion on active, chapter colors (`Ember Orange`, `Pulse Violet`, `Cobalt Blue`, `Crimson`) at rest + full-width `Continue` button (`disabled={!selectedMode}`) routing either to `buildStepHref({ kind: 'setup', mode: selectedMode })` or `CIRCLE_SHUFFLE_ENTRY_HREF`.
- **Step 2 Join (`join`, `max-w-md`):** `← Back` (`/`) + `Join Room` card (`bg-sky-tint`) with normalized 4-character `Room code` input, validation alert, and `Join Room` CTA.
- **Step 3 Room Setup (`setup`, `max-w-md`):** `← Back` (`buildStepHref({ kind: 'mode', preselectedMode: step.mode })`) + selected mode summary pill (`modeMeta.index` + `modeMeta.title`) + `Room Setup` form (`Your name`, `Room name (optional)`, `Your role` toggle, conditional `GiftHintPicker`, `ToastBanner`, `Create Room` CTA).
- Update `src/app/page.tsx` to render `<Suspense fallback={...}><HomeWizard /></Suspense>` (with a minimal Bone Cream shell fallback matching header height so SSR/hydration stays flicker-free).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/components/home-and-shared.test.tsx tests/lib/menu-flow.test.ts`
Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```bash
git add src/components/home/HomeWizard.tsx src/app/page.tsx tests/components/home-and-shared.test.tsx
git commit -m "feat: implement step-by-step main menu wizard with 4-mode selection"
```

---

### Task 3: Circle Shuffle Back Navigation, `DESIGN.md` Sync & Full Verification

**Files:**
- Modify: `src/components/circle-shuffle/CircleShuffleGame.tsx`
- Create: `src/components/circle-shuffle/CircleShuffleEntry.tsx`
- Modify: `src/app/circle-shuffle/page.tsx`
- Modify: `tests/components/circle-shuffle.test.tsx`
- Modify: `DESIGN.md`

**Interfaces:**
- Consumes: `buildStepHref` from `src/components/home/menu-flow.ts` (`buildStepHref({ kind: 'mode', preselectedMode: 'circle_shuffle' })` → `'/?step=mode&mode=circle_shuffle'`).
- Produces:
  - `export interface CircleShuffleGameProps { secretDurationResolver?: (preset: CircleDurationPreset) => number; backHref?: string }` in `src/components/circle-shuffle/CircleShuffleGame.tsx`
  - `export function CircleShuffleEntry()` in `src/components/circle-shuffle/CircleShuffleEntry.tsx`

- [ ] **Step 1: Add failing tests for `backHref` in `tests/components/circle-shuffle.test.tsx`**

Add tests verifying:
1. `<CircleShuffleGame />` (without `backHref`) renders `Home` link (`href="/"`) and does **not** render a `Back` link (`screen.queryByRole('link', { name: /back/i })` is `null`).
2. `<CircleShuffleGame backHref="/?step=mode&mode=circle_shuffle" />` renders a `Back` link with `href="/?step=mode&mode=circle_shuffle"` alongside `Home` (`href="/"`), and hides `Back` once `Start Round` transitions to `live` phase.

- [ ] **Step 2: Run Circle Shuffle tests to verify the new test fails**

Run: `npx vitest run tests/components/circle-shuffle.test.tsx`
Expected: FAIL — `Back` link not rendered when `backHref` is passed.

- [ ] **Step 3: Update `CircleShuffleGame.tsx`, create `CircleShuffleEntry.tsx`, update `src/app/circle-shuffle/page.tsx`, and sync `DESIGN.md`**

- In `src/components/circle-shuffle/CircleShuffleGame.tsx`: add optional `backHref?: string` to `CircleShuffleGameProps`. In the `phase !== 'finale'` header, when `phase === 'setup' && backHref`, render `<Link href={backHref}>` labeled `Back` (with `ArrowLeft` icon, `min-h-11`, matching flat Ghost button styling) next to `Home` (`/`).
- Create `src/components/circle-shuffle/CircleShuffleEntry.tsx` (`'use client'`): read `useSearchParams().get('from') === 'mode'` and render `<CircleShuffleGame backHref={isFromMode ? buildStepHref({ kind: 'mode', preselectedMode: 'circle_shuffle' }) : undefined} />`.
- Update `src/app/circle-shuffle/page.tsx` (stays a Server Component exporting `metadata`) to wrap `<CircleShuffleEntry />` inside `<Suspense fallback={<CircleShuffleGame />}>`.
- In `DESIGN.md` (`Layout` and `Components` / Home notes): document the step-by-step home flow (`Welcome` → `Select Mode` in `max-w-2xl` 2×2 grid → `Room Setup` / `Circle Shuffle`).

- [ ] **Step 4: Run full automated checks and production build**

Run:
- `npm test`
- `npm run typecheck`
- `npm run lint`
- `npm run build`
Expected: All tests pass, 0 TypeScript errors, 0 ESLint errors, `next build` completes cleanly with `/` and `/circle-shuffle` pre-rendered.

- [ ] **Step 5: Verify live in desktop & mobile viewports**

Inspect `http://localhost:3000/` in the browser across the complete flow (`Step 1` → highlight `Host / Start a Game` → `Continue` → `Step 2` 2×2 desktop grid with all 4 modes → highlight `04 Circle Shuffle` → `Continue` → `/circle-shuffle?from=mode` → `← Back` → `/?step=mode&mode=circle_shuffle` → switch to `02 Mystery Box Pick` → `Continue` → `Step 3 Room Setup`, and `Join a Room` branch) with zero console/layout errors.

- [ ] **Step 6: Commit**

```bash
git add src/components/circle-shuffle/CircleShuffleGame.tsx src/app/circle-shuffle/page.tsx tests/components/circle-shuffle.test.tsx DESIGN.md
git commit -m "feat: add Circle Shuffle back navigation to Select Mode and update layout docs"
```
