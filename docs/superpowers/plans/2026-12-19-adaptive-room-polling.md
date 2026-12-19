# Adaptive Room Polling & Backoff Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the fixed `1,750 ms` `setInterval` in `useRoomPoll` with a phase-aware, idle-pausing, error-backing-off chained `setTimeout` scheduler—keeping `playing` unchanged at `1,750 ms`—and surface a flat resume banner in `RoomClient` whenever polling pauses.

**Architecture:** Extract pure delay and pause-reason calculation into `src/hooks/poll-schedule.ts`; update `src/hooks/useRoomPoll.ts` to drive chained `setTimeout` scheduling, idle/finished/error clocks, `visibilitychange` resume, and `pollPausedReason` state; and render a flat `DESIGN.md`-compliant paused banner in `src/components/room/RoomClient.tsx` wired to `refreshNow()`.

**Tech Stack:** Next.js 15 (App Router), React 19, TypeScript 5, Tailwind CSS v4, Vitest + Testing Library + jsdom.

**Spec:** [docs/superpowers/specs/2026-12-19-adaptive-room-polling-design.md](file:///d:/Project/gift-exchange/docs/superpowers/specs/2026-12-19-adaptive-room-polling-design.md)  
**Design System:** [DESIGN.md](file:///d:/Project/gift-exchange/DESIGN.md)

## Global Constraints

- Keep the `playing` base polling interval unchanged at `1,750 ms` (`PLAYING_POLL_INTERVAL_MS = 1750`, customizable via the second `useRoomPoll` argument).
- Phase intervals: `playing` = `1,750 ms`, `lobby` = `5,000 ms`, `join_required` = `10,000 ms`, `finished` = `15,000 ms` until `120,000 ms` (2 min) elapsed, then pause (`'finished'`).
- Idle backoff for `playing`, `lobby`, and `join_required`: `< 180s` base, `180s–300s` `>= 5s`, `300s–420s` `>= 10s`, `420s–600s` `>= 30s`, `>= 600s` pause (`'idle'`).
- Error backoff: `[2000, 4000, 8000, 16000, 30000]` ms on consecutive poll failures `1..7`, pausing (`'error'`) at `8` consecutive failures.
- Zero server/API/Redis changes and zero new runtime dependencies.
- `RoomClient` paused banner must follow `DESIGN.md`: flat (`box-shadow: none`), `rounded-2xl`, `border-[1.5px] border-ink`, `bg-sand text-ink` (`finished`/`idle`) or `bg-caution-yellow text-ink` (`error`), and `min-h-11` button tap target.

## Review Focus

- **`playing` cadence preserved & idle reset on activity:** Active `playing` rooms stay at `1,750 ms` throughout the first 3 minutes unchanged, step through `5s → 10s → 30s`, pause at 10 minutes, and immediately return to `1,750 ms` when a new `version`, `runAction()`, `refreshNow()`, or `visibilitychange` occurs. *(Pinned in Tasks 1 & 2)*
- **Finished-phase 2-minute pause & Play Again recovery:** Entering `finished` polls at `15,000 ms`, pauses at 2 minutes (`pollPausedReason = 'finished'`), and cleanly resumes lobby polling (`5,000 ms`) when the host runs `play_again` or a guest taps `Check Updates` / refocuses the tab. *(Pinned in Tasks 1, 2 & 3)*
- **Poll error backoff vs. domain action errors & non-contradictory banner:** Consecutive poll failures back off `2s → 4s → 8s → 16s → 30s` and pause at failure #8 without leaving a contradictory `"Connection interrupted — reconnecting…"` toast visible; failed `runAction()` calls (`400`/`403`) must NOT increment poll error backoff or pause polling. *(Pinned in Tasks 1, 2 & 3)*
- **Hidden-tab and room-switch timer isolation:** Setting `document.hidden = true` prevents scheduled polls from firing and returning via `visibilitychange` resumes even from a paused state; switching `roomCode` clears all pending timers, resets error/idle/finished clocks, and clears `pollPausedReason`. *(Pinned in Task 2)*
- **No duplicate paused UI on full-screen error card:** When initial load fails (`status === 'error'`) and hits 8 consecutive failures, `RoomClient` already renders the full-screen `"Could not load room"` card with `"Try Again"` and must NOT show a second paused banner above it; clicking `"Try Again"` resets retries and recovers cleanly. *(Pinned in Task 3)*

---

## File Structure

- **Create:** `src/hooks/poll-schedule.ts` — Pure constants, types (`PollPauseReason`, `PollScheduleStatus`, `PollScheduleInput`, `PollScheduleDecision`), `sanitizePlayingIntervalMs`, and `computeNextPoll`.
- **Create:** `tests/hooks/poll-schedule.test.ts` — Table-driven unit tests for every phase, idle step, finished pause, error backoff step, and boundary value.
- **Modify:** `src/hooks/useRoomPoll.ts` — Replace `setInterval` with chained `setTimeout` powered by `computeNextPoll`, track idle/finished/error clocks, expose `pollPausedReason`, and auto-resume on `refreshNow`, `runAction`, `applyJoinedSession`, and `visibilitychange`.
- **Modify:** `tests/hooks/useRoomPoll.test.tsx` — Update timing-dependent tests for the new phase intervals and add tests covering phase schedules, idle backoff/pause/reset, finished 2-min pause/resume, error backoff/pause/recovery, action-error isolation, hidden-tab resume, and room-switch reset.
- **Modify:** `src/components/room/RoomClient.tsx` — Render the flat paused banner for `'finished'`, `'idle'`, and `'error'` pause reasons (excluding `status === 'error'` and `status === 'not_found'`), suppress the redundant transient poll-error toast when `pollPausedReason === 'error'`, and wire the button to `refreshNow()`.
- **Create:** `tests/components/room-client-polling.test.tsx` — Component tests verifying paused banner rendering, non-duplication on full-screen `error` and transient-error pause, and one-tap resume via `Check Updates` / `Resume Updates` / `Try Again`.

---

### Task 1: Pure Adaptive Poll Schedule Helper

**Files:**
- Create: `src/hooks/poll-schedule.ts`
- Test: `tests/hooks/poll-schedule.test.ts`

**Interfaces:**
- Consumes: `RoomPhase` from `src/lib/types.ts`.
- Produces:
  - `export type PollPauseReason = 'finished' | 'idle' | 'error'`
  - `export type PollScheduleStatus = 'loading' | 'joined' | 'join_required' | 'not_found' | 'error'`
  - `export interface PollScheduleInput { status: PollScheduleStatus; phase: RoomPhase | null; playingIntervalMs: number; consecutiveErrors: number; idleMs: number; finishedMs: number }`
  - `export type PollScheduleDecision = { action: 'poll'; delayMs: number } | { action: 'pause'; reason: PollPauseReason } | { action: 'stop' }`
  - `export const PLAYING_POLL_INTERVAL_MS = 1750`
  - `export const LOBBY_POLL_INTERVAL_MS = 5000`
  - `export const JOIN_REQUIRED_POLL_INTERVAL_MS = 10000`
  - `export const FINISHED_POLL_INTERVAL_MS = 15000`
  - `export const FINISHED_PAUSE_AFTER_MS = 120000`
  - `export const IDLE_PAUSE_AFTER_MS = 600000`
  - `export const ERROR_BACKOFF_DELAYS_MS = [2000, 4000, 8000, 16000, 30000] as const`
  - `export const MAX_CONSECUTIVE_ERRORS = 8`
  - `export function sanitizePlayingIntervalMs(rawMs?: number): number`
  - `export function computeNextPoll(input: PollScheduleInput): PollScheduleDecision`

- [ ] **Step 1: Write the failing unit tests in `tests/hooks/poll-schedule.test.ts`**

Write table-driven tests verifying:
- `sanitizePlayingIntervalMs`: defaults `undefined`, `0`, `-100`, `NaN`, `Infinity` to `1750`, preserves positive finite values like `1750` or `500`.
- `computeNextPoll`:
  - `status: 'not_found'` always returns `{ action: 'stop' }` (even with errors or idle).
  - Phase base delays at `idleMs: 0`: `joined`+`playing` → `1750`, `joined`+`lobby` → `5000`, `join_required` → `10000`, `joined`+`finished` (`finishedMs: 0` and `119_999`) → `15000`.
  - Finished pause boundary: `joined`+`finished` at `finishedMs: 120_000` → `{ action: 'pause', reason: 'finished' }`.
  - Idle escalation boundaries for `playing` (`1750` base): `179_999` → `1750`, `180_000` → `5000`, `299_999` → `5000`, `300_000` → `10000`, `419_999` → `10000`, `420_000` → `30000`, `599_999` → `30000`, `600_000` → `{ action: 'pause', reason: 'idle' }`.
  - Idle escalation respects slower base intervals (`lobby` stays `5000` at `180_000` and steps to `10000` at `300_000`; `join_required` stays `10000` until `420_000` → `30000` and pauses at `600_000`; custom `playingIntervalMs: 8000` never speeds up to `5000` at `180_000`).
  - Error backoff overrides phase/idle when `consecutiveErrors > 0`: `1 → 2000`, `2 → 4000`, `3 → 8000`, `4 → 16000`, `5 → 30000`, `6 → 30000`, `7 → 30000`, `8 → { action: 'pause', reason: 'error' }`, `12 → { action: 'pause', reason: 'error' }`.
  - `status: 'error'` with `consecutiveErrors: 0` falls back to `{ action: 'poll', delayMs: 2000 }`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/hooks/poll-schedule.test.ts`
Expected: FAIL because `@/hooks/poll-schedule` does not exist yet.

- [ ] **Step 3: Implement `src/hooks/poll-schedule.ts`**

Implement the exported types, constants, `sanitizePlayingIntervalMs`, and `computeNextPoll` using clear boundary checks (`not_found` → error backoff/pause → `error` fallback → `finished` window/pause → `join_required`/`lobby`/`playing` base escalated by idle thresholds via `Math.max(baseDelay, idleStepDelay)`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/hooks/poll-schedule.test.ts`
Expected: PASS (all tests in `tests/hooks/poll-schedule.test.ts` green).

- [ ] **Step 5: Commit Task 1**

```bash
git add src/hooks/poll-schedule.ts tests/hooks/poll-schedule.test.ts
git commit -m "feat: add pure adaptive room polling schedule helper"
```

---

### Task 2: Adaptive Chained-`setTimeout` Scheduler in `useRoomPoll`

**Files:**
- Modify: `src/hooks/useRoomPoll.ts`
- Test: `tests/hooks/useRoomPoll.test.tsx`

**Interfaces:**
- Consumes: `computeNextPoll`, `PLAYING_POLL_INTERVAL_MS`, `sanitizePlayingIntervalMs`, `PollPauseReason` from `src/hooks/poll-schedule.ts`.
- Produces:
  - `export type { PollPauseReason } from './poll-schedule'`
  - Adds `pollPausedReason: PollPauseReason | null` to `UseRoomPollResult`.
  - Preserves `useRoomPoll(roomCode: string, pollIntervalMs = PLAYING_POLL_INTERVAL_MS): UseRoomPollResult`.

- [ ] **Step 1: Update & write failing hook tests in `tests/hooks/useRoomPoll.test.tsx`**

Update existing tests that previously assumed `lobby` or `error` polled every `1750 ms` (using `phase: 'playing'` where fixed `1750 ms` cadence is under test, or matching `5000 ms` for `lobby` and `2000 ms`/`4000 ms` for error backoff), and add new tests pinning all adaptive behaviors:
1. `polls at 1750ms in playing, 5000ms in lobby, and 10000ms in join_required`
2. `backs off idle playing rooms at 3m/5m/7m, pauses at 10m, and resets to 1750ms on version change, action, or refreshNow`
3. `polls finished rooms every 15s, pauses after 2 minutes, and resumes on refreshNow, visibilitychange, or play_again`
4. `applies exponential error backoff (2s..30s), pauses after 8 consecutive failures without reconnecting toast, and recovers on refreshNow`
5. `does not increment poll error backoff when runAction fails with a domain error (400/403)`
6. `resets paused state and backoff timers when switching roomCode, and resumes from paused state on visibilitychange`

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/hooks/useRoomPoll.test.tsx`
Expected: FAIL because `useRoomPoll` still uses fixed `1750 ms` `setInterval` and does not expose `pollPausedReason`.

- [ ] **Step 3: Implement chained `setTimeout` adaptive scheduler in `src/hooks/useRoomPoll.ts`**

Key details:
- Replace `window.setInterval` with `timerIdRef` + `clearPollTimer()` + `scheduleNextPoll()`.
- Track `consecutiveErrorsRef`, `lastVersionChangeAtRef`, `finishedEnteredAtRef`, and `pollPausedReason` state + ref.
- On `document.hidden` becoming `true` in `visibilitychange`, clear pending timer; when `!document.hidden`, reset pause/idle/finished/error clocks and fire an immediate refresh (even if previously paused). Also guard the `setTimeout` callback with `if (typeof document !== 'undefined' && document.hidden) return;`.
- Update `lastVersionChangeAtRef` on new versions (not on automatic `304`), update `finishedEnteredAtRef` on entering/leaving `phase === 'finished'`, reset error/idle/finished clocks and clear `pollPausedReason` on `refreshNow()`, `runAction()`, and `applyJoinedSession()`, and reset all refs/state on `roomCode` switch.
- When `computeNextPoll` returns `{ action: 'pause', reason: 'error' }` and `errorSourceRef.current === 'poll'`, clear the `"Connection interrupted — reconnecting…"` message if `statusRef.current !== 'error'` so the paused banner is not accompanied by a contradictory reconnecting toast.
- Call `scheduleNextPoll()` when `performRefresh` settles (if current seq/epoch and mounted), when `runAction` finishes (if `inFlightActionsRef === 0` and mounted), and inside `applyJoinedSession`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/hooks/useRoomPoll.test.tsx`
Expected: PASS (all hook tests green).

- [ ] **Step 5: Commit Task 2**

```bash
git add src/hooks/useRoomPoll.ts tests/hooks/useRoomPoll.test.tsx
git commit -m "feat: switch useRoomPoll to adaptive phase-aware polling with idle and error backoff"
```

---

### Task 3: Paused Polling Banner UI in `RoomClient`

**Files:**
- Modify: `src/components/room/RoomClient.tsx`
- Create: `tests/components/room-client-polling.test.tsx`

**Interfaces:**
- Consumes: `pollPausedReason`, `refreshNow`, `status`, `errorMessage` from `useRoomPoll`.
- Produces: Flat `DESIGN.md`-compliant paused-updates banner inside `RoomClient` rendered when `pollPausedReason !== null && status !== 'error' && status !== 'not_found'`.

- [ ] **Step 1: Write failing component tests in `tests/components/room-client-polling.test.tsx`**

Write tests using `vi.useFakeTimers()` + `fireEvent.click` (keeping timer control deterministic) verifying:
1. Finished room pauses after 2 minutes and renders `"Round complete — live updates paused."` with `"Check Updates"` button; clicking it calls `GET /api/rooms/[code]` and clears the banner when room returns to `lobby`.
2. Idle joined room pauses after 10 minutes and renders `"Live updates paused due to inactivity."` with `"Resume Updates"` button; clicking it resumes polling and clears the banner.
3. Repeated transient poll errors while joined pause after 8 failures, render `"Connection paused after repeated errors."` with `"Try Again"` button without showing `"Connection interrupted — reconnecting…"`, and clicking `"Try Again"` recovers cleanly.
4. Initial load failure (`status === 'error'`) after 8 consecutive failures renders ONLY the existing full-screen `"Could not load room"` card with `"Try Again"` (no duplicate paused banner), and clicking `"Try Again"` recovers into the room.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/room-client-polling.test.tsx`
Expected: FAIL because `RoomClient` does not read `pollPausedReason` or render the paused banner.

- [ ] **Step 3: Implement paused banner in `src/components/room/RoomClient.tsx`**

Destructure `pollPausedReason` from `useRoomPoll(normalizedCode)` and render a flat banner right below the toast slots when `pollPausedReason !== null && status !== 'error' && status !== 'not_found'`, styled per `DESIGN.md` (`rounded-2xl border-[1.5px] border-ink px-4 py-3 flex flex-wrap items-center justify-between gap-3`, `bg-caution-yellow text-ink` for `'error'` and `bg-sand text-ink` for `'finished'`/`'idle'`, `role={pollPausedReason === 'error' ? 'alert' : 'status'}`, `min-h-11` Ink CTA calling `() => void refreshNow()`).

- [ ] **Step 4: Run component tests and full verification suite**

Run:
- `npx vitest run tests/components/room-client-polling.test.tsx`
- `npm test`
- `npm run typecheck`
- `npm run lint`
- `npm run build`
Expected: All pass with 0 errors and 0 failures.

- [ ] **Step 5: Commit Task 3**

```bash
git add src/components/room/RoomClient.tsx tests/components/room-client-polling.test.tsx
git commit -m "feat: show flat resume banner in RoomClient when polling pauses"
```
