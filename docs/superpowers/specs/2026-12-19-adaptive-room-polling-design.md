# Adaptive Room Polling & Backoff — Design Document

**Date:** 2026-12-19  
**Scope:** Small change (client-side adaptive polling scheduler in `useRoomPoll`, paused-updates banner in `RoomClient`, and full unit/component tests; no server or Redis schema changes)

---

## 1. Intent & Why

Currently, [src/hooks/useRoomPoll.ts](file:///d:/Project/gift-exchange/src/hooks/useRoomPoll.ts) polls `GET /api/rooms/[code]` on a fixed `1,750 ms` `setInterval` in every state except `not_found` and `document.hidden`. Every poll executes a Redis `GET` command on Upstash (even when the HTTP response is `304 Not Modified`), causing ~97%–99% of all Redis usage and allowing forgotten open tabs, lobby waiting, finished Handoff Cards, or error retry storms to burn through the 500,000 commands/month Upstash Free Tier.

Replacing the fixed `setInterval` with a client-side phase-aware chained `setTimeout` scheduler, idle backoff/pause, and error backoff protects the free tier while keeping active gameplay (`playing`) at the exact current `1,750 ms` cadence.

---

## 2. Goals, Non-Goals & Anti-Goals

- **Goals:**
  - Preserve `1,750 ms` polling during active `playing` rounds so gameplay feels identical to today.
  - Slow down non-critical phases: `lobby` (`5,000 ms`), `join_required` (`10,000 ms`), and `finished` (`15,000 ms` for 2 minutes, then pause).
  - Step down polling when a room is idle (`room.version` unchanged for 3 minutes → `5s`, 5 minutes → `10s`, 7 minutes → `30s`, 10 minutes → pause) and reset immediately on any version change, user action, manual refresh, or `visibilitychange`.
  - Apply exponential backoff on consecutive poll errors (`2s → 4s → 8s → 16s → 30s`) and pause after 8 consecutive failures.
  - Surface a clear, flat `DESIGN.md`-compliant paused banner in [src/components/room/RoomClient.tsx](file:///d:/Project/gift-exchange/src/components/room/RoomClient.tsx) with a one-tap resume button, plus automatic resume on `visibilitychange` or `runAction`.
- **Non-Goals:**
  - Server-side Redis caching, Redis key/protocol changes, or adding external realtime pub/sub services.
  - Changing the `playing` base polling interval (`1,750 ms`).
- **Anti-Goals:**
  - Showing contradictory UI (e.g., `"Connection interrupted — reconnecting…"` at the same time as a `"Connection paused"` banner, or a duplicate paused banner on the full-screen `status === 'error'` card).
  - Letting a domain action error (`400 INVALID_MOVE`, `403 FORBIDDEN`) trigger poll error backoff or pause polling.
  - Leaking paused/error timers across room code switches or firing polls while `document.hidden` is `true`.

---

## 3. Constraints

- Zero new runtime dependencies; preserves full platform portability.
- Keep `useRoomPoll(roomCode, pollIntervalMs?)` backward-compatible (`pollIntervalMs` configures the `playing` base interval, defaulting to `1,750 ms`).
- Preserve `DESIGN.md` rules for the paused banner: strictly flat (`box-shadow: none`), `rounded-2xl`, Venue Contrast pairings (`bg-sand border-[1.5px] border-ink text-ink` for `finished`/`idle`, `bg-caution-yellow border-[1.5px] border-ink text-ink` for `error`), and `min-h-11` button tap target.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs |
|---|---|---|
| **1. Client-side adaptive polling + idle/error backoff *(Chosen)*** | Chained `setTimeout` in `useRoomPoll` with phase-aware intervals (`playing` unchanged at `1,750 ms`), idle pause, finished pause, error backoff, and a paused banner in `RoomClient`. | Zero new infrastructure or server complexity; eliminates forgotten-tab, finished, lobby, join, and error-storm burn. Still scales linearly during active `playing`. |
| **2. Server-side short read cache + coalescing** | Add 1.5s in-process read cache + singleflight in `RedisRoomStore.get()`. | Further collapses multi-player reads on warm instances, but introduces short cross-instance staleness and server state; deferred per user preference for Approach 1 only. |
| **3. External realtime pub/sub (Supabase / Ably / Pusher)** | Broadcast `{ version }` signals on `mutate()` and fetch only on change. | Cuts commands by ~97%, but adds an external vendor, credentials, and connection limits; overkill for current scope. |

**Decision:** The user selected **Approach 1** with **`playing` kept unchanged at `1,750 ms`**.

---

## 5. Schedule & Behavior Summary

- **Phase base intervals:**
  - `playing`: `1,750 ms` (or custom `pollIntervalMs` if positive finite number)
  - `lobby`: `5,000 ms`
  - `join_required`: `10,000 ms`
  - `finished`: `15,000 ms` while `finishedMs < 120_000` (2 min), then pause (`reason: 'finished'`)
- **Idle escalation (for `playing`, `lobby`, and `join_required`):**
  - `0 <= idleMs < 180_000` (0–3 min): phase base interval
  - `180_000 <= idleMs < 300_000` (3–5 min): `max(base, 5_000 ms)`
  - `300_000 <= idleMs < 420_000` (5–7 min): `max(base, 10_000 ms)`
  - `420_000 <= idleMs < 600_000` (7–10 min): `max(base, 30_000 ms)`
  - `idleMs >= 600_000` (≥ 10 min): pause (`reason: 'idle'`)
- **Consecutive poll error backoff (takes priority over phase/idle while `consecutiveErrors > 0`):**
  - Failures `1..7`: `[2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000] ms`
  - Failure `8+`: pause (`reason: 'error'`)
- **Reset & auto-resume triggers:**
  - Version changes reset `idleMs` (and leaving `finished` clears `finishedMs`).
  - Manual `refreshNow()`, `runAction()`, `applyJoinedSession()`, or returning via `visibilitychange` (`!document.hidden`) clears `pollPausedReason`, resets error/idle/finished clocks, and resumes polling cleanly.
- **Paused banner in `RoomClient`:**
  - Shown only when `pollPausedReason !== null && status !== 'error' && status !== 'not_found'`.
  - Copy & CTA by reason:
    - `'finished'`: `"Round complete — live updates paused."` / `"Check Updates"`
    - `'idle'`: `"Live updates paused due to inactivity."` / `"Resume Updates"`
    - `'error'`: `"Connection paused after repeated errors."` / `"Try Again"` (suppresses the transient `"reconnecting…"` error toast).
