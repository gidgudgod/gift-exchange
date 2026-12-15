# Community Gift Exchange Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a public, mobile-first, platform-portable Next.js web app that runs in-person gift exchanges across four interactive, lag-proof modes (Chain Spin, Mystery Box Pick, Scratch & Trade, and instant 1-phone Circle Shuffle) with zero physical props and automatic 24-hour room expiration.

**Architecture:** Standard Next.js App Router (TypeScript + Tailwind CSS) using Web Standard `Request`/`Response` Route Handlers backed by a pluggable `RoomStore` (Upstash-compatible Redis HTTP REST adapter over plain `fetch` with per-room distributed locking, plus a built-in in-memory TTL fallback). All game rules, derangements, swap invariants, and per-player anti-spoiler sanitization run in pure server-side TypeScript modules, while clients stay in sync via visibility-aware version-checked HTTP polling (`~1.75s`) and `localStorage` session persistence; Circle Shuffle runs 100% client-side with Web Audio synthesis.

**Tech Stack:** Next.js 15 (App Router, `output: 'standalone'`), React 19, TypeScript 5, Tailwind CSS v4, `qrcode` (client-side SVG matrix rendering), `lucide-react`, Vitest + Testing Library + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-15-gift-exchange-design.md`
**Design System:** `DESIGN.md` (with `.impeccable/design.json` sidecar) — authoritative visual source for all colors, typography, radii, layout, and component styling.

## Global Constraints

- Mobile-first portrait usability (`360px–430px`) with large thumb-friendly touch targets (`>= 44px`, `48px` primary) and high contrast; clean tablet/desktop asymmetric 2-column layout (`768px+`) for host QR lobby.
- **Visual Design System (`DESIGN.md`):** Consume `DESIGN.md` for all UI styles — warm **Bone Cream** (`#f4e9e1`) canvas, **Paper White** (`#ffffff`) active/form cards, **Ink** (`#0e0e0e`) structure, **Charcoal** (`#242320`) hover/secondary text, five warm tinted washes (`Sage`, `Blush`, `Sand`, `Sky Tint`, `Celadon`), four hue-tinted dark slates (`Olive`, `Forest`, `Cocoa`, `Plum`), and 1:1 chapter colors per mode (`01 Chain Spin` → **Ember Orange** `#ff3d00`, `02 Mystery Box Pick` → **Pulse Violet** `#5900cc`, `03 Scratch & Trade` → **Cobalt Blue** `#2835f8`, `04 Circle Shuffle` → **Crimson** `#ff003d`; plus **Caution Yellow** `#ffff00`, **Forest** `#008163`, and **Voltage Green** `#05ff00` for high-salience states). Strictly **flat** (zero drop-shadows, zero gradients, zero backdrop blur — including the scratch card coat), universal `16px` (`rounded-2xl`) container/control radius (`24px` badges, `9999px` pills), Google Fonts via `next/font/google` (**Bricolage Grotesque** display, **Schibsted Grotesk** UI workhorse, **JetBrains Mono** codes/PINs/indices), WCAG AA+ Venue Contrast pairings (**Ink** on Ember Orange, Crimson, Caution Yellow, Voltage Green, and all washes; **Paper White** on Forest; **Paper White** / **Bone Cream** on Pulse Violet, Cobalt Blue, Ink, and dark slates), and `prefers-reduced-motion` support.
- UI language is English.
- Zero login, zero user accounts, zero physical gift tags; every room mode concludes with a personalized two-way handoff card (*"You receive from"* and *"Give your gift to"*).
- Zero `@vercel/*` runtime dependencies and no persistent filesystem/SQLite database; all API routes use Web Standard `Request`/`Response` and support `output: 'standalone'` (env-togglable via `NEXT_OUTPUT`).
- Ephemeral room storage defaults to 24h TTL (`ROOM_TTL_SECONDS`, default `86400`), refreshed on every write; Redis HTTP REST activates when `REDIS_REST_URL` and `REDIS_REST_TOKEN` are set, otherwise falls back to in-memory TTL map.
- Room codes are 4 uppercase characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (omitting `0/O/1/I/L`), collision-checked on creation.
- Participant limits: minimum **3** active players for Chain Spin & Mystery Box Pick, minimum **4** active players for Scratch & Trade, soft cap **60** active players per room.
- Anti-spoiler & secrecy: lobby never shows emoji/hint next to player names; `sanitizeRoomForPlayer` strips all unrevealed `ownerId`/`ownerName` fields, other players' `secret`, and `hostPin` for non-hosts before serialization.
- No participant may ever receive their own gift in any room mode; no mode uses speed/reaction timers.
- Host recovery uses a random 4-digit Host PIN (host-only, no Transfer Host button), rotating `playerSecret` on success and locking out attempts for 60 seconds after 5 consecutive wrong guesses.
- Client polls `GET /api/rooms/[code]?v=<version>` every `1.5–2s` while visible, pauses on `document.hidden`, and refreshes immediately on `visibilitychange` or after any mutation.

## Review Focus

- **Stale/rotated `playerSecret` after Host PIN reclaim or lobby kick:** Old tabs polling or acting with an invalidated secret must receive `403` (`INVALID_SESSION`), clear their cached `localStorage` entry for that room, and show a friendly reconnect/join prompt instead of crashing or executing ghost actions. *(Pinned in Tasks 6 & 7)*
- **Duplicate/padded display names, multi-codepoint ZWJ emojis, and multi-word/oversized hints:** Case-insensitive duplicate names (`"Alex"` / `"  alex  "`) must auto-disambiguate (`"alex (2)"`, staying `<= 24` chars); multi-codepoint emojis (`"🧑‍🎄"`) must pass validation; multi-word or `> 15`-char hints must fail cleanly with `INVALID_INPUT`. *(Pinned in Task 3)*
- **Concurrent room mutations (double box pick, simultaneous trade accepts, parallel joins):** Concurrent `mutate` calls on the same room must serialize cleanly (per-room queue in memory; lock-with-retry + safe Lua unlock in Redis) so no update is lost and a box or swap cannot be claimed twice. *(Pinned in Task 2)*
- **Lobby mode switching & `hostIsPlaying` boundary transitions:** Switching to Scratch & Trade with 3 players, toggling host to MC-only below minimum count, or starting Mystery Box / Scratch & Trade with missing hints must fail with `MIN_PLAYERS_NOT_MET` / `MISSING_HINTS` unless `autoFillMissingHints: true` fills `🎁 Mystery`. *(Pinned in Tasks 3 & 10)*
- **Expired/missing room codes, lowercase/spaced code entry, backgrounded polling, and paused Circle Shuffle:** Codes like `" abcd "` must normalize to `"ABCD"`; expired rooms (> TTL) must return `404` with a clear expired-room screen; polling must pause on `document.hidden` and fire on `visibilitychange`; pausing Circle Shuffle must freeze the secret countdown without revealing remaining time. *(Pinned in Tasks 2, 6, 7 & 9)*

---

## File Structure

- **Config & Theme:** `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `vitest.config.ts`, `vitest.setup.ts`, `.env.example`, `.gitignore`, `Dockerfile`, `README.md`, `src/app/globals.css`, `src/app/layout.tsx`
- **Core Types & Content:** `src/lib/types.ts`, `src/lib/content.ts`
- **Storage Layer:** `src/lib/store/types.ts`, `src/lib/store/memory-store.ts`, `src/lib/store/redis-store.ts`, `src/lib/store/index.ts`
- **Pure Game Engine & Sanitizer:** `src/lib/game/errors.ts`, `src/lib/game/validation.ts`, `src/lib/game/lobby.ts`, `src/lib/game/chain-spin.ts`, `src/lib/game/mystery-box.ts`, `src/lib/game/scratch-trade.ts`, `src/lib/game/sanitize.ts`, `src/lib/game/dispatch.ts`
- **API Route Handlers:** `src/lib/api/http.ts`, `src/app/api/rooms/route.ts`, `src/app/api/rooms/[code]/route.ts`, `src/app/api/rooms/[code]/join/route.ts`, `src/app/api/rooms/[code]/reclaim-host/route.ts`, `src/app/api/rooms/[code]/action/route.ts`
- **Client State & Polling:** `src/lib/client/session.ts`, `src/lib/client/api.ts`, `src/hooks/useRoomPoll.ts`
- **Shared & Home UI:** `src/components/ui/ToastBanner.tsx`, `src/components/ui/HandoffCard.tsx`, `src/components/room/GiftHintPicker.tsx`, `src/components/room/RoomQrCode.tsx`, `src/app/page.tsx`
- **Circle Shuffle (Mode 4):** `src/lib/circle-shuffle/engine.ts`, `src/lib/circle-shuffle/sound.ts`, `src/components/circle-shuffle/CircleShuffleGame.tsx`, `src/app/circle-shuffle/page.tsx`
- **Room & Mode UIs:** `src/components/room/JoinOrReclaimView.tsx`, `src/components/room/LobbyView.tsx`, `src/components/room/RoomClient.tsx`, `src/app/room/[code]/page.tsx`, `src/components/modes/ChainSpinView.tsx`, `src/components/modes/MysteryBoxView.tsx`, `src/components/modes/ScratchCard.tsx`, `src/components/modes/ScratchTradeView.tsx`

---

### Task 1: Project Scaffold, Domain Types, Content Libraries & Portable Config

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `vitest.config.ts`, `vitest.setup.ts`, `.env.example`, `.gitignore`, `Dockerfile`, `src/app/globals.css`, `src/app/layout.tsx`, `src/lib/types.ts`, `src/lib/content.ts`
- Test: `tests/lib/content.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `src/lib/types.ts`: `RoomMode`, `RoomPhase`, `RoomErrorCode`, `GiftHint`, `Player`, `PinAttemptState`, `ChainLink`, `ChainSpinState`, `MysteryBox`, `MysteryBoxEvent`, `MysteryBoxState`, `ScratchGift`, `TradeOffer`, `ScratchTradeState`, `RoomState`, `SanitizedPlayer`, `HandoffSummary`, `SanitizedMysteryBox`, `SanitizedMysteryBoxView`, `SanitizedScratchPlayer`, `SanitizedTradeOffer`, `SanitizedScratchTradeView`, `SanitizedRoomState`, `PublicRoomPreview`, `LobbyAction`, `ChainSpinAction`, `MysteryBoxAction`, `ScratchTradeAction`, `RoomAction`
  - `src/lib/content.ts`: `ROOM_CODE_ALPHABET`, `ROOM_CODE_LENGTH`, `MAX_PARTICIPANTS`, `DEFAULT_ROOM_TTL_SECONDS`, `DEFAULT_FALLBACK_HINT`, `MIN_PLAYERS_BY_MODE`, `GIFT_EMOJIS`, `HINT_PRESETS`, `CIRCLE_SHUFFLE_PROMPTS`

- [ ] **Step 1: Initialize repository and scaffold Next.js 15 + Tailwind v4 + Vitest config**

Run `git init` if `.git` does not exist; create `.gitignore` (ignoring `node_modules`, `.next`, `.env*` except `.env.example`, `coverage`) and:
- `package.json`: scripts `dev`, `build`, `start`, `lint`, `test` (`vitest run`), `typecheck` (`tsc --noEmit`); deps: `next@^15.3.0`, `react@^19.0.0`, `react-dom@^19.0.0`, `qrcode@^1.5.4`, `lucide-react@^0.500.0`; devDeps: `typescript@^5.8.0`, `@types/node`, `@types/react`, `@types/react-dom`, `@types/qrcode`, `tailwindcss@^4.0.0`, `@tailwindcss/postcss@^4.0.0`, `postcss@^8.5.0`, `vitest@^3.1.0`, `@vitejs/plugin-react@^4.4.0`, `jsdom@^26.0.0`, `@testing-library/react@^16.3.0`, `@testing-library/user-event@^14.6.0`, `@testing-library/jest-dom@^6.6.0`. Zero `@vercel/*` dependencies.
- `tsconfig.json` (strict mode, `@/* -> ./src/*`), `next.config.ts` (`output: process.env.NEXT_OUTPUT === 'default' ? undefined : 'standalone'`), `postcss.config.mjs` (`@tailwindcss/postcss`), `vitest.config.ts` (`@vitejs/plugin-react`, `jsdom`, `@/` alias, `setupFiles: ['./vitest.setup.ts']` importing `@testing-library/jest-dom/vitest`).
- `.env.example` (`REDIS_REST_URL`, `REDIS_REST_TOKEN`, `ROOM_TTL_SECONDS=86400`, `NEXT_OUTPUT=standalone`), multi-stage `node:22-alpine` `Dockerfile` running `.next/standalone/server.js` on port `3000`.
- `src/app/globals.css`: Consume `DESIGN.md`'s Tailwind v4 `@theme inline` tokens verbatim (`@import "tailwindcss";` + all 20 named palette colors, `--font-display`/`--font-sans`/`--font-mono`, `--radius-surface: 16px`, `--radius-badge: 24px`, `--radius-pill: 9999px`, 8px-base `--spacing-*`), set `Bone Cream` (`#f4e9e1`) canvas and `Ink` (`#0e0e0e`) foreground, flat zero-shadow defaults, `min-h-11` (`48px` primary) thumb-friendly button base, `3px` `Ink` `focus-visible` outline, and `@media (prefers-reduced-motion: reduce)` handling.
- `src/app/layout.tsx`: Load `Bricolage_Grotesque` (`--font-bricolage-grotesque`, weights `700`, `800`), `Schibsted_Grotesk` (`--font-schibsted-grotesk`, weights `400`, `500`, `600`, `700`), and `JetBrains_Mono` (`--font-jetbrains-mono`, weights `500`, `700`) via `next/font/google`, attach their variable classes to `<html lang="en">`, apply `bg-bone-cream text-ink font-sans antialiased`, and set title `"Gift Exchange — Zero-Prop Party Game"`.

Run `npm install` and confirm exit code `0`.

- [ ] **Step 2: Write the failing test in `tests/lib/content.test.ts`**

```ts
describe('content constants', () => {
  it('pins unambiguous alphabet, limits, TTL, and fallback hint from spec', () => {
    expect(ROOM_CODE_LENGTH).toBe(4);
    expect(ROOM_CODE_ALPHABET).toBe('ABCDEFGHJKMNPQRSTUVWXYZ23456789');
    for (const bad of ['0', 'O', '1', 'I', 'L']) expect(ROOM_CODE_ALPHABET).not.toContain(bad);
    expect(MIN_PLAYERS_BY_MODE).toEqual({ chain_spin: 3, mystery_box: 3, scratch_trade: 4 });
    expect(MAX_PARTICIPANTS).toBe(60);
    expect(DEFAULT_ROOM_TTL_SECONDS).toBe(86400);
    expect(DEFAULT_FALLBACK_HINT).toEqual({ emoji: '🎁', word: 'Mystery' });
  });

  it('provides 24 unique emojis, single-word presets including spec chips, and 25-30 unique prompts', () => {
    expect(new Set(GIFT_EMOJIS).size).toBe(24);
    expect(HINT_PRESETS).toEqual(expect.arrayContaining(['Cozy', 'Sweet', 'Useful', 'Funny', 'Shiny']));
    for (const w of HINT_PRESETS) expect(w).toMatch(/^\S{1,15}$/);
    expect(CIRCLE_SHUFFLE_PROMPTS.length).toBeGreaterThanOrEqual(25);
    expect(CIRCLE_SHUFFLE_PROMPTS.length).toBeLessThanOrEqual(30);
    expect(new Set(CIRCLE_SHUFFLE_PROMPTS).size).toBe(CIRCLE_SHUFFLE_PROMPTS.length);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/lib/content.test.ts` — Expected: FAIL (module `@/lib/content` not found).

- [ ] **Step 4: Implement `src/lib/types.ts` and `src/lib/content.ts`**

- `src/lib/types.ts`: Export all types in `Interfaces -> Produces`:
  - `RoomMode = 'chain_spin' | 'mystery_box' | 'scratch_trade'`, `RoomPhase = 'lobby' | 'playing' | 'finished'`.
  - `RoomErrorCode = 'INVALID_INPUT' | 'ROOM_NOT_FOUND' | 'ROOM_FULL' | 'GAME_ALREADY_STARTED' | 'UNAUTHORIZED' | 'INVALID_SESSION' | 'FORBIDDEN' | 'INVALID_PHASE' | 'MIN_PLAYERS_NOT_MET' | 'MISSING_HINTS' | 'INVALID_MOVE' | 'CONFLICT' | 'PIN_INVALID' | 'PIN_LOCKED' | 'LOCK_TIMEOUT'`.
  - Internal state types: `GiftHint { emoji: string; word: string }`, `Player { id, name, secret, isHost, hint: GiftHint | null, joinedAt }`, `PinAttemptState { consecutiveFailures: number; lockedUntil: number | null }`, `ChainSpinState { startPlayerId, currentSpinnerId, unvisitedIds, chain: ChainLink[], lastSpin: { spinnerId, selectedId, spinId } | null, loopClosed }`, `MysteryBox { boxId, emoji, hint, ownerId, claimedById: string | null, openedOrder: number | null }`, `MysteryBoxState { boxes, turnOrder, currentTurnIndex, stage: 'picking' | 'golden_swap' | 'finished', lastEvent: MysteryBoxEvent | null }`, `ScratchTradeState { gifts: Record<string, ScratchGift>, holdings: Record<string, string>, scratchedBy: Record<string, boolean>, readyBy: Record<string, boolean>, offers: TradeOffer[], revealed: boolean }`, `RoomState`.
  - Sanitized wire types: `SanitizedPlayer { id, name, isHost, isPlaying, hasHint }` (never `hint` or `secret`), `HandoffSummary { receiveFrom: { playerId, name, hint: GiftHint | null } | null; giveTo: { playerId, name } | null }`, `SanitizedMysteryBox` (`ownerId/ownerName: string | null`, `isMine: boolean`), `SanitizedMysteryBoxView` (adds `currentPlayerId`, `mustSwap`, `validSwapTargetIds`), `SanitizedScratchPlayer`, `SanitizedTradeOffer`, `SanitizedScratchTradeView` (`myGift`, `myScratched`, `myReady`, `players`, `incomingOffers`, `outgoingOffer`, `scratchedCount`, `readyCount`, `totalPlayers`, `revealed`), `SanitizedRoomState` (`hostPin: string | null`, `me`, `players`, `activePlayerCount`, `minPlayers`, `maxPlayers`, `missingHintNames`, mode views, `handoff`), `PublicRoomPreview { code, roomName, mode, phase, version, playerCount, activePlayerCount, requiresHint }`.
  - Action unions: `LobbyAction` (`update_settings`, `update_hint`, `kick_player`, `start_game`, `play_again`), `ChainSpinAction` (`spin`, `close_loop`, `host_spin_for_current`), `MysteryBoxAction` (`pick_box`, `golden_swap`, `host_act_for_current`), `ScratchTradeAction` (`mark_scratched`, `set_ready`, `propose_trade`, `respond_trade`, `cancel_trade`, `host_reveal`), `RoomAction = LobbyAction | ChainSpinAction | MysteryBoxAction | ScratchTradeAction`.
- `src/lib/content.ts`: Export pinned constants, 24 distinct festive/gift emojis, 12 single-word presets (including `Cozy`, `Sweet`, `Useful`, `Funny`, `Shiny`), and 28 inclusive Circle Shuffle prompts mixing directional passes and light social swaps.

- [ ] **Step 5: Run tests and typecheck to verify they pass**

Run: `npx vitest run tests/lib/content.test.ts` and `npm run typecheck` — Expected: PASS (2 tests passed, 0 type errors).

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: scaffold portable Next.js app, domain types, and content libraries"
```

---

### Task 2: Pluggable `RoomStore` (In-Memory TTL & Redis HTTP REST Adapters)

**Files:**
- Create: `src/lib/store/types.ts`, `src/lib/store/memory-store.ts`, `src/lib/store/redis-store.ts`, `src/lib/store/index.ts`
- Test: `tests/lib/store/memory-store.test.ts`, `tests/lib/store/redis-store.test.ts`

**Interfaces:**
- Consumes: `RoomState` (Task 1), `DEFAULT_ROOM_TTL_SECONDS` (Task 1)
- Produces:
  - `src/lib/store/types.ts`: `RoomStore { get(code: string): Promise<RoomState | null>; create(code: string, state: RoomState, ttlSeconds: number): Promise<boolean>; mutate(code: string, ttlSeconds: number, updater: (room: RoomState) => RoomState | Promise<RoomState>): Promise<RoomState>; delete(code: string): Promise<void>; }`, `RoomStoreError(code: 'ROOM_NOT_FOUND' | 'LOCK_TIMEOUT', message: string)`
  - `src/lib/store/memory-store.ts`: `class MemoryRoomStore implements RoomStore` (`constructor(opts?: { now?: () => number; sweepIntervalMs?: number })`, `dispose(): void`)
  - `src/lib/store/redis-store.ts`: `class RedisRoomStore implements RoomStore` (`constructor(opts: { url: string; token: string; fetchFn?: typeof fetch; lockRetries?: number; retryDelayMs?: number })`)
  - `src/lib/store/index.ts`: `getRoomStore(): RoomStore`, `getRoomTtlSeconds(): number`, `resetRoomStoreForTests(store?: RoomStore): void`

- [ ] **Step 1: Write failing tests in `tests/lib/store/memory-store.test.ts` and `tests/lib/store/redis-store.test.ts`**

```ts
// tests/lib/store/memory-store.test.ts
describe('MemoryRoomStore', () => {
  it('enforces create collision check, refreshes TTL on mutate, and expires after TTL (Review Focus #5)', async () => {
    let clock = 10_000;
    const store = new MemoryRoomStore({ now: () => clock, sweepIntervalMs: 60_000 });
    expect(await store.create('ABCD', makeRoom('ABCD'), 60)).toBe(true);
    expect(await store.create('ABCD', makeRoom('ABCD'), 60)).toBe(false);
    clock += 50_000;
    await store.mutate('ABCD', 60, (r) => ({ ...r, version: r.version + 1 }));
    clock += 50_000;
    expect((await store.get('ABCD'))?.version).toBe(2);
    clock += 11_000;
    expect(await store.get('ABCD')).toBeNull();
    store.dispose();
  });

  it('serializes 10 concurrent mutate calls with zero lost updates (Review Focus #3)', async () => {
    const store = new MemoryRoomStore();
    await store.create('RACE', makeRoom('RACE', 1), 86400);
    await Promise.all(Array.from({ length: 10 }, () =>
      store.mutate('RACE', 86400, async (r) => {
        await new Promise((res) => setTimeout(res, 5));
        return { ...r, version: r.version + 1 };
      }),
    ));
    expect((await store.get('RACE'))?.version).toBe(11);
    await expect(store.mutate('GONE', 60, (r) => r)).rejects.toThrow(RoomStoreError);
    store.dispose();
  });
});
```

```ts
// tests/lib/store/redis-store.test.ts
describe('RedisRoomStore and store factory', () => {
  it('uses SET EX NX on create, retries lock on contention, refreshes EX TTL, and unlocks via Lua even on error (Review Focus #3)', async () => {
    // Mock fetchFn returning null on 1st lock SET and 'OK' on 2nd; record JSON command arrays
    expect(await store.create('WXYZ', makeRoom('WXYZ'), 86400)).toBe(true);
    expect(commands[0]).toEqual(['SET', 'room:WXYZ', expect.any(String), 'EX', '86400', 'NX']);
    const updated = await store.mutate('WXYZ', 86400, (r) => ({ ...r, version: r.version + 1 }));
    expect(updated.version).toBe(2);
    expect(lockAttempts).toBe(2);
    expect(commands.some((c) => c[0] === 'SET' && c[1] === 'room:WXYZ' && c[3] === 'EX' && c[4] === '86400')).toBe(true);
    expect(commands.at(-1)?.[0]).toBe('EVAL');

    await expect(store.mutate('WXYZ', 86400, () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(commands.at(-1)?.[0]).toBe('EVAL');
  });

  it('selects MemoryRoomStore by default and RedisRoomStore when REDIS_REST_URL + REDIS_REST_TOKEN are set', () => {
    expect(getRoomTtlSeconds()).toBe(86400);
    expect(getRoomStore()).toBeInstanceOf(MemoryRoomStore);
    // With REDIS_REST_URL & REDIS_REST_TOKEN set + resetRoomStoreForTests():
    expect(getRoomStore()).toBeInstanceOf(RedisRoomStore);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/lib/store/memory-store.test.ts tests/lib/store/redis-store.test.ts` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `types.ts`, `memory-store.ts`, `redis-store.ts`, and `index.ts`**

- `MemoryRoomStore`: Map of `{ state, expiresAt }` + per-room promise queue serializing concurrent `mutate` calls; `structuredClone` on read/write; lazy expiry check on access + periodic sweep timer calling `.unref?.()`.
- `RedisRoomStore`: Plain `fetch` POSTing Upstash REST JSON command arrays with `Authorization: Bearer ${token}` (`GET room:<code>`, `SET room:<code> <json> EX <ttl> NX`, `DEL room:<code>`). For `mutate`:
```ts
// Acquire: ["SET", `lock:${code}`, lockToken, "NX", "PX", "3000"] (up to lockRetries=15, retryDelayMs=50 + jitter)
// Read -> updater(room) -> Write: ["SET", `room:${code}`, JSON.stringify(next), "EX", String(ttlSeconds)]
// Finally release:
const RELEASE_LOCK_LUA =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
// ["EVAL", RELEASE_LOCK_LUA, "1", `lock:${code}`, lockToken]
```
- `index.ts`: Cache `MemoryRoomStore` on `globalThis` (HMR-safe); return `RedisRoomStore` when both `REDIS_REST_URL` and `REDIS_REST_TOKEN` are set; parse `ROOM_TTL_SECONDS` positive int defaulting to `86400`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/lib/store/memory-store.test.ts tests/lib/store/redis-store.test.ts` — Expected: PASS (4 tests passed).

- [ ] **Step 5: Commit**

```bash
git add src/lib/store tests/lib/store
git commit -m "feat: add pluggable RoomStore with TTL memory and Redis HTTP REST adapters"
```

---

### Task 3: Validation, Room Lifecycle & Host PIN Recovery

**Files:**
- Create: `src/lib/game/errors.ts`, `src/lib/game/validation.ts`, `src/lib/game/lobby.ts`
- Test: `tests/lib/game/lobby.test.ts`

**Interfaces:**
- Consumes: `RoomState`, `RoomMode`, `GiftHint`, `Player`, `RoomErrorCode` (Task 1); constants from `src/lib/content.ts` (Task 1)
- Produces:
  - `src/lib/game/errors.ts`: `class RoomActionError extends Error { readonly code: RoomErrorCode; readonly status: number; readonly details?: Record<string, unknown> }`
  - `src/lib/game/validation.ts`: `normalizeRoomCode(input: string): string`, `isValidRoomCode(code: string): boolean`, `normalizeDisplayName(input: string): string`, `disambiguateDisplayName(name: string, existingNames: string[]): string`, `validateGiftHint(hint: unknown): GiftHint`, `generateRoomCode(): string`, `generateHostPin(): string`, `generateSecret(): string`, `safeEqual(a: string, b: string): boolean`
  - `src/lib/game/lobby.ts`: `getActivePlayers(room: RoomState): Player[]`, `getMissingHintPlayers(room: RoomState): Player[]`, `createRoomState(input: { code: string; roomName?: string; hostName: string; mode: RoomMode; hostIsPlaying?: boolean; hostHint?: GiftHint | null; now?: number }): { room: RoomState; hostPlayer: Player }`, `joinRoom(room: RoomState, input: { name: string; hint?: GiftHint | null; now?: number }): { room: RoomState; player: Player }`, `reclaimHost(room: RoomState, pin: string, now?: number): { room: RoomState; ok: true; hostPlayer: Player } | { room: RoomState; ok: false; locked: boolean; retryAfterSeconds?: number }`, `updateSettings(room: RoomState, actorId: string, patch: { mode?: RoomMode; hostIsPlaying?: boolean }, now?: number): RoomState`, `updateHint(room: RoomState, actorId: string, hint: GiftHint, now?: number): RoomState`, `kickPlayer(room: RoomState, actorId: string, targetPlayerId: string, now?: number): RoomState`, `prepareStartGame(room: RoomState, actorId: string, options?: { autoFillMissingHints?: boolean }): RoomState`, `playAgain(room: RoomState, actorId: string, now?: number): RoomState`

- [ ] **Step 1: Write failing tests in `tests/lib/game/lobby.test.ts`**

```ts
describe('validation and lobby lifecycle', () => {
  it('disambiguates duplicate names within 24 chars and validates ZWJ emojis & single-word hints (Review Focus #2)', () => {
    expect(normalizeRoomCode(' abcd ')).toBe('ABCD');
    expect(disambiguateDisplayName('  alex  ', ['Alex'])).toBe('alex (2)');
    expect(disambiguateDisplayName('A'.repeat(24), ['A'.repeat(24)]).length).toBeLessThanOrEqual(24);
    expect(validateGiftHint({ emoji: '🧑‍🎄', word: '  Cozy ' })).toEqual({ emoji: '🧑‍🎄', word: 'Cozy' });
    expect(() => validateGiftHint({ emoji: '🎁', word: 'very cozy' })).toThrow(RoomActionError);
    expect(() => validateGiftHint({ emoji: '🎁', word: 'A'.repeat(16) })).toThrow(RoomActionError);
    expect(() => validateGiftHint({ emoji: '', word: 'Cozy' })).toThrow(RoomActionError);
  });

  it('enforces 60-participant cap, MC-only exclusion, mode minimums, and 🎁 Mystery auto-fill (Review Focus #4)', () => {
    let { room } = createRoomState({ code: 'ABCD', hostName: 'Host', mode: 'chain_spin', hostIsPlaying: false });
    for (let i = 1; i <= 60; i++) room = joinRoom(room, { name: `G${i}` }).room;
    expect(getActivePlayers(room)).toHaveLength(60);
    expect(() => joinRoom(room, { name: 'G61' })).toThrow(RoomActionError);
    expect(() => updateSettings(room, room.hostId, { hostIsPlaying: true })).toThrow(RoomActionError);

    let r3 = createRoomState({ code: 'MIN3', hostName: 'H', mode: 'chain_spin', hostIsPlaying: true }).room;
    r3 = joinRoom(joinRoom(r3, { name: 'B' }).room, { name: 'C' }).room;
    r3 = updateSettings(r3, r3.hostId, { mode: 'scratch_trade' });
    expect(() => prepareStartGame(r3, r3.hostId)).toThrowError(/4/);
    r3 = updateSettings(r3, r3.hostId, { mode: 'mystery_box' });
    expect(() => prepareStartGame(r3, r3.hostId)).toThrow(RoomActionError);
    const filled = prepareStartGame(r3, r3.hostId, { autoFillMissingHints: true });
    expect(filled.players.every((p) => p.hint?.emoji === '🎁' && p.hint?.word === 'Mystery')).toBe(true);
  });

  it('locks PIN attempts for 60s after 5 wrong guesses and rotates host secret on valid reclaim', () => {
    let { room, hostPlayer } = createRoomState({ code: 'PIN1', hostName: 'H', mode: 'chain_spin', now: 10_000 });
    const bad = room.hostPin === '0000' ? '9999' : '0000';
    for (let i = 0; i < 4; i++) {
      const r = reclaimHost(room, bad, 10_000 + i * 1000);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.locked).toBe(false);
      room = r.room;
    }
    const fifth = reclaimHost(room, bad, 15_000);
    expect(fifth).toMatchObject({ ok: false, locked: true, retryAfterSeconds: 60 });
    expect(reclaimHost(fifth.room, room.hostPin, 40_000)).toMatchObject({ ok: false, locked: true });
    const ok = reclaimHost(fifth.room, room.hostPin, 76_000);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.hostPlayer.id).toBe(room.hostId);
      expect(ok.hostPlayer.secret).not.toBe(hostPlayer.secret);
    }
  });

  it('requires hint on join in mystery_box/scratch_trade, rejects self-kick, and preserves players on playAgain', () => {
    let { room } = createRoomState({ code: 'LOB1', hostName: 'H', mode: 'mystery_box', hostHint: { emoji: '🎁', word: 'Warm' } });
    expect(() => joinRoom(room, { name: 'Maya' })).toThrow(RoomActionError);
    const g = joinRoom(room, { name: 'Maya', hint: { emoji: '🍫', word: 'Sweet' } });
    room = updateHint(g.room, g.player.id, { emoji: '🧦', word: 'Cozy' });
    expect(room.players.find((p) => p.id === g.player.id)?.hint).toEqual({ emoji: '🧦', word: 'Cozy' });
    expect(() => kickPlayer(room, room.hostId, room.hostId)).toThrow(RoomActionError);
    room = kickPlayer(room, room.hostId, g.player.id);
    expect(room.players).toHaveLength(1);
    const reset = playAgain({ ...room, phase: 'finished' }, room.hostId);
    expect(reset.phase).toBe('lobby');
    expect(reset.players).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/lib/game/lobby.test.ts` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `errors.ts`, `validation.ts`, and `lobby.ts`**

- `validation.ts`: `normalizeRoomCode` trims & uppercases; `normalizeDisplayName` trims, collapses internal spaces, requires 1–24 chars; `disambiguateDisplayName` appends ` (2)`, ` (3)` case-insensitively while truncating base to keep `<= 24` chars; `validateGiftHint` requires non-empty trimmed `emoji` (1–16 code units, no whitespace) and trimmed `word` matching `/^\S{1,15}$/`; `crypto.randomInt` for room codes & zero-padded 4-digit PINs; `crypto.randomBytes(24).toString('base64url')` for secrets; `crypto.timingSafeEqual` for `safeEqual`.
- `lobby.ts`:
  - `getActivePlayers(room)`: all players if `hostIsPlaying`, else non-host players.
  - `createRoomState` / `joinRoom`: require valid `hint` when `mode !== 'chain_spin'` (except `createRoomState` with `hostIsPlaying: false`); reject joins if `phase !== 'lobby'` (`409 GAME_ALREADY_STARTED`) or `active.length >= 60` (`409 ROOM_FULL`).
  - `reclaimHost`: persists `consecutiveFailures` and `lockedUntil = now + 60_000` on 5th consecutive wrong PIN (resetting `consecutiveFailures = 0` on lockout or success); rotates `host.secret` on success while keeping `host.id` and active seat intact.
  - `prepareStartGame`: host-only, lobby-only, verifies `active.length >= MIN_PLAYERS_BY_MODE[room.mode]` (`MIN_PLAYERS_NOT_MET`), checks hints for `mystery_box`/`scratch_trade` (`MISSING_HINTS` with `{ missingNames }` unless `autoFillMissingHints: true` fills `DEFAULT_FALLBACK_HINT`).
  - `kickPlayer`: host-only, lobby-only, rejects kicking `room.hostId`. `playAgain`: host-only, `finished`-only, resets `phase: 'lobby'` and nulls mode state while retaining `players`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/lib/game/lobby.test.ts` — Expected: PASS (4 tests passed).

- [ ] **Step 5: Commit**

```bash
git add src/lib/game/errors.ts src/lib/game/validation.ts src/lib/game/lobby.ts tests/lib/game/lobby.test.ts
git commit -m "feat: add validation, room lifecycle, lobby controls, and host PIN recovery"
```

---

### Task 4: Mode 1 (Chain Spin) & Mode 2 (Mystery Box Pick) Engines

**Files:**
- Create: `src/lib/game/chain-spin.ts`, `src/lib/game/mystery-box.ts`
- Test: `tests/lib/game/chain-spin.test.ts`, `tests/lib/game/mystery-box.test.ts`

**Interfaces:**
- Consumes: `RoomState`, `ChainSpinState`, `MysteryBoxState`, `ChainSpinAction`, `MysteryBoxAction`, `HandoffSummary` (Task 1); `RoomActionError`, `getActivePlayers` (Task 3)
- Produces:
  - `src/lib/game/chain-spin.ts`: `startChainSpin(room: RoomState, rng?: (max: number) => number): ChainSpinState`, `applyChainSpinAction(room: RoomState, actorId: string, action: ChainSpinAction, rng?: (max: number) => number): RoomState`, `getChainSpinHandoff(room: RoomState, playerId: string): HandoffSummary | null`
  - `src/lib/game/mystery-box.ts`: `startMysteryBox(room: RoomState, rng?: (max: number) => number): MysteryBoxState`, `getValidGoldenSwapTargets(state: MysteryBoxState): string[]`, `applyMysteryBoxAction(room: RoomState, actorId: string, action: MysteryBoxAction, rng?: (max: number) => number): RoomState`, `getMysteryBoxHandoff(room: RoomState, playerId: string): HandoffSummary | null`

- [ ] **Step 1: Write failing tests in `tests/lib/game/chain-spin.test.ts` and `tests/lib/game/mystery-box.test.ts`**

```ts
// tests/lib/game/chain-spin.test.ts
describe('Chain Spin engine', () => {
  it('builds one unbroken single-loop cycle with zero self-gifts for N=3 and N=8', () => {
    for (const n of [3, 8]) {
      let room = makeChainRoom(n);
      for (let i = 0; i < n - 1; i++) room = applyChainSpinAction(room, room.chainSpin!.currentSpinnerId, { type: 'spin' });
      expect(room.chainSpin!.unvisitedIds).toHaveLength(0);
      room = applyChainSpinAction(room, room.chainSpin!.currentSpinnerId, { type: 'close_loop' });
      expect(room.phase).toBe('finished');
      expect(room.chainSpin!.chain).toHaveLength(n);
      expect(new Set(room.chainSpin!.chain.map((l) => l.giverId)).size).toBe(n);
      expect(new Set(room.chainSpin!.chain.map((l) => l.receiverId)).size).toBe(n);
      for (const l of room.chainSpin!.chain) expect(l.giverId).not.toBe(l.receiverId);
      const handoff = getChainSpinHandoff(room, room.players[0].id);
      expect(handoff?.receiveFrom?.playerId).not.toBe(room.players[0].id);
      expect(handoff?.giveTo?.playerId).not.toBe(room.players[0].id);
    }
  });

  it('rejects out-of-turn spins and supports host_spin_for_current through loop closure', () => {
    let room = makeChainRoom(3);
    expect(() => applyChainSpinAction(room, room.chainSpin!.unvisitedIds[0], { type: 'spin' })).toThrow(RoomActionError);
    for (let i = 0; i < 3; i++) room = applyChainSpinAction(room, room.hostId, { type: 'host_spin_for_current' });
    expect(room.phase).toBe('finished');
    expect(room.chainSpin!.chain).toHaveLength(3);
  });
});
```

```ts
// tests/lib/game/mystery-box.test.ts
describe('Mystery Box Pick engine', () => {
  it('blocks picking own box on turns T_1..T_{N-1}', () => {
    const room = makeMysteryRoom(4);
    const first = room.mysteryBox!.turnOrder[0];
    const ownBox = room.mysteryBox!.boxes.find((b) => b.ownerId === first)!;
    expect(() => applyMysteryBoxAction(room, first, { type: 'pick_box', boxId: ownBox.boxId })).toThrow(RoomActionError);
  });

  it('handles N=3 mandatory Golden Swap on self-box and 0-target Keep on non-self box', () => {
    // Case A: T_1 picks T_2, T_2 picks T_1, T_3 opens T_3 -> mandatory swap
    expect(roomA.mysteryBox!.stage).toBe('golden_swap');
    expect(getValidGoldenSwapTargets(roomA.mysteryBox!).sort()).toEqual([t1, t2].sort());
    expect(() => applyMysteryBoxAction(roomA, t3, { type: 'golden_swap', decision: 'keep' })).toThrow(RoomActionError);
    roomA = applyMysteryBoxAction(roomA, t3, { type: 'golden_swap', decision: 'swap', targetPlayerId: t1 });
    expect(roomA.phase).toBe('finished');
    expect(roomA.mysteryBox!.boxes.every((b) => b.claimedById !== b.ownerId)).toBe(true);

    // Case B: T_1 picks T_2, T_2 picks T_3, T_3 opens T_1 -> 0 valid swaps -> Keep succeeds
    expect(getValidGoldenSwapTargets(roomB.mysteryBox!)).toEqual([]);
    roomB = applyMysteryBoxAction(roomB, b3, { type: 'golden_swap', decision: 'keep' });
    expect(roomB.phase).toBe('finished');
    expect(getMysteryBoxHandoff(roomB, b3)?.receiveFrom?.playerId).toBe(b1);
  });

  it('guarantees >= 1 valid Golden Swap target for N>=4 and completes via host_act_for_current', () => {
    for (let trial = 0; trial < 20; trial++) {
      let room = makeMysteryRoom(5);
      for (let i = 0; i < 5; i++) room = applyMysteryBoxAction(room, room.hostId, { type: 'host_act_for_current' });
      expect(getValidGoldenSwapTargets(room.mysteryBox!).length).toBeGreaterThanOrEqual(1);
      room = applyMysteryBoxAction(room, room.hostId, { type: 'host_act_for_current' });
      expect(room.phase).toBe('finished');
      expect(room.mysteryBox!.boxes.every((b) => b.claimedById !== b.ownerId)).toBe(true);
    }
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/lib/game/chain-spin.test.ts tests/lib/game/mystery-box.test.ts` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `src/lib/game/chain-spin.ts` and `src/lib/game/mystery-box.ts`**

- `chain-spin.ts`: Default `rng = (max) => crypto.randomInt(0, max)`. `startChainSpin` picks random `startPlayerId` and puts remaining active players in `unvisitedIds`. `spin` pops random `selectedId`, pushes `{ giverId: selectedId, receiverId: currentSpinnerId }`, bumps `lastSpin.spinId`, advances `currentSpinnerId = selectedId`. `close_loop` requires `unvisitedIds.length === 0`, pushes `{ giverId: startPlayerId, receiverId: currentSpinnerId }`, sets `loopClosed = true` and `phase = 'finished'`. `host_spin_for_current` (host-only) delegates to `spin` or `close_loop`.
- `mystery-box.ts`: `startMysteryBox` shuffles boxes and `turnOrder` via Fisher-Yates. `pick_box` enforces turn order, blocks `box.ownerId === actorId` when `currentTurnIndex < N - 1`, allows $T_N$ to open the single remaining box even if self-owned, and transitions `stage: 'golden_swap'`. Golden Swap validity predicate:
```ts
export function getValidGoldenSwapTargets(state: MysteryBoxState): string[] {
  const lastPlayerId = state.turnOrder[state.turnOrder.length - 1];
  const lastBox = state.boxes.find((b) => b.claimedById === lastPlayerId);
  if (!lastBox) return [];
  return state.boxes
    .filter((b) => b.claimedById && b.claimedById !== lastPlayerId && b.ownerId !== lastPlayerId && lastBox.ownerId !== b.claimedById)
    .map((b) => b.claimedById as string);
}
```
  `golden_swap` rejects `'keep'` when `lastBox.ownerId === lastPlayerId`, verifies `targetPlayerId` is in `getValidGoldenSwapTargets` on `'swap'`, exchanges `claimedById`, and sets `stage: 'finished'` + `phase: 'finished'`. `host_act_for_current` picks a legal random box during `'picking'`, or auto-swaps (if mandatory) / keeps during `'golden_swap'`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/lib/game/chain-spin.test.ts tests/lib/game/mystery-box.test.ts` — Expected: PASS (5 tests passed).

- [ ] **Step 5: Commit**

```bash
git add src/lib/game/chain-spin.ts src/lib/game/mystery-box.ts tests/lib/game/chain-spin.test.ts tests/lib/game/mystery-box.test.ts
git commit -m "feat: implement Chain Spin and Mystery Box Pick game engines"
```

---

### Task 5: Mode 3 (Scratch & Trade) Engine, Sanitizer & Unified Action Dispatcher

**Files:**
- Create: `src/lib/game/scratch-trade.ts`, `src/lib/game/sanitize.ts`, `src/lib/game/dispatch.ts`
- Test: `tests/lib/game/scratch-trade.test.ts`, `tests/lib/game/sanitize.test.ts`

**Interfaces:**
- Consumes: Task 1 types; Task 3 `RoomActionError` & lobby helpers; Task 4 Chain Spin & Mystery Box engines
- Produces:
  - `src/lib/game/scratch-trade.ts`: `TRADE_BLOCKED_NOTICE = "That swap can't be completed — try trading with someone else!"`, `generateDerangement(playerIds: string[], rng?: (max: number) => number): Record<string, string>`, `startScratchTrade(room: RoomState, rng?: (max: number) => number): ScratchTradeState`, `applyScratchTradeAction(room: RoomState, actorId: string, action: ScratchTradeAction, now?: number): { room: RoomState; notice?: string }`, `getScratchTradeHandoff(room: RoomState, playerId: string): HandoffSummary | null`
  - `src/lib/game/sanitize.ts`: `sanitizeRoomForPlayer(room: RoomState, playerId: string): SanitizedRoomState`, `getPublicRoomPreview(room: RoomState): PublicRoomPreview`
  - `src/lib/game/dispatch.ts`: `dispatchRoomAction(room: RoomState, actorId: string, action: RoomAction, now?: number): { room: RoomState; notice?: string }`

- [ ] **Step 1: Write failing tests in `tests/lib/game/scratch-trade.test.ts` and `tests/lib/game/sanitize.test.ts`**

```ts
// tests/lib/game/scratch-trade.test.ts
describe('Scratch & Trade engine', () => {
  it('samples uniformly random derangements with zero self-gifts including both 2-cycles and 4-cycles for N=4', () => {
    const ids = ['a', 'b', 'c', 'd'];
    let saw2 = false, saw4 = false;
    for (let i = 0; i < 200; i++) {
      const m = generateDerangement(ids);
      expect(new Set(Object.values(m)).size).toBe(4);
      for (const id of ids) expect(m[id]).not.toBe(id);
      if (m[m.a] === 'a') saw2 = true; else saw4 = true;
    }
    expect(saw2 && saw4).toBe(true);
  });

  it('allows proposing self-violating swaps (anti-probing) and neutrally clears them on Accept', () => {
    // All 4 players scratched; pick aId and bId = owner of gift held by aId
    room = applyScratchTradeAction(room, aId, { type: 'propose_trade', toPlayerId: bId }).room;
    expect(room.scratchTrade!.offers).toHaveLength(1);
    const res = applyScratchTradeAction(room, bId, { type: 'respond_trade', offerId: room.scratchTrade!.offers[0].id, decision: 'accept' });
    expect(res.notice).toBe("That swap can't be completed — try trading with someone else!");
    expect(res.room.scratchTrade!.offers).toHaveLength(0);
    expect(res.room.scratchTrade!.holdings[aId]).toBe(beforeA);
  });

  it('executes valid swap atomically, clears all offers touching either player, resets Ready flags, and reveals cleanly', () => {
    // Valid pair (aId, bId) with both ready + another pending offer touching aId
    const res = applyScratchTradeAction(room, bId, { type: 'respond_trade', offerId, decision: 'accept' });
    expect(res.notice).toBeUndefined();
    expect(res.room.scratchTrade!.holdings[aId]).toBe(prevB);
    expect(res.room.scratchTrade!.holdings[bId]).toBe(prevA);
    expect(res.room.scratchTrade!.offers).toHaveLength(0);
    expect(res.room.scratchTrade!.readyBy[aId]).toBe(false);
    expect(res.room.scratchTrade!.readyBy[bId]).toBe(false);
    const revealed = dispatchRoomAction(res.room, res.room.hostId, { type: 'host_reveal' }).room;
    expect(revealed.phase).toBe('finished');
    expect(revealed.scratchTrade!.revealed).toBe(true);
  });
});
```

```ts
// tests/lib/game/sanitize.test.ts
describe('sanitizeRoomForPlayer anti-spoiler guarantees', () => {
  it('strips hostPin, player secrets, and all lobby hints from non-host responses and public preview', () => {
    expect(sanitizeRoomForPlayer(room, room.hostId).hostPin).toBe(room.hostPin);
    const guestView = sanitizeRoomForPlayer(room, guestId);
    expect(guestView.hostPin).toBeNull();
    expect(JSON.stringify(guestView)).not.toContain(room.hostPin);
    expect(JSON.stringify(guestView)).not.toContain('SecretHost');
    expect(JSON.stringify(guestView)).not.toContain(room.players[0].secret);
    expect(guestView.players.every((p) => !('hint' in p))).toBe(true);
    expect(JSON.stringify(getPublicRoomPreview(room))).not.toContain('Maya');
  });

  it('strips unopened Mystery Box owners and all Scratch & Trade owners + unscratched others until reveal', () => {
    const view = sanitizeRoomForPlayer(scratchRoom, scratchRoom.hostId);
    expect(view.scratchTrade!.myGift?.ownerId).toBeNull();
    expect(view.scratchTrade!.players.every((p) => p.heldGift === null)).toBe(true);
    expect(view.handoff).toBeNull();
    const after = sanitizeRoomForPlayer(dispatchRoomAction(scratchRoom, scratchRoom.hostId, { type: 'host_reveal' }).room, g2Id);
    expect(after.handoff?.receiveFrom?.playerId).not.toBe(g2Id);
    expect(after.handoff?.giveTo?.playerId).not.toBe(g2Id);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/lib/game/scratch-trade.test.ts tests/lib/game/sanitize.test.ts` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `scratch-trade.ts`, `sanitize.ts`, and `dispatch.ts`**

- `scratch-trade.ts`: Uniform derangement via Fisher-Yates rejection sampling (`crypto.randomInt`, fallback cyclic shift only after 100 failed tries):
```ts
export function generateDerangement(playerIds: string[], rng = (m: number) => crypto.randomInt(0, m)): Record<string, string> {
  if (playerIds.length < 2) throw new RoomActionError('MIN_PLAYERS_NOT_MET', 'Need at least 2 players', 400);
  for (let attempt = 0; attempt < 100; attempt++) {
    const s = [...playerIds];
    for (let i = s.length - 1; i > 0; i--) { const j = rng(i + 1); [s[i], s[j]] = [s[j], s[i]]; }
    if (s.every((ownerId, idx) => ownerId !== playerIds[idx])) return Object.fromEntries(playerIds.map((p, i) => [p, s[i]]));
  }
  const shift = 1 + rng(playerIds.length - 1);
  return Object.fromEntries(playerIds.map((p, i) => [p, playerIds[(i + shift) % playerIds.length]]));
}
```
  Enforce `mark_scratched`, `set_ready` (requires scratched), `propose_trade` (both active & scratched, replaces sender's prior outgoing offer, NO owner check), `cancel_trade`, `respond_trade` (`accept` checks `ownerA !== B && ownerB !== A`: if violated, deletes offer & returns `{ room, notice: TRADE_BLOCKED_NOTICE }`; if valid, swaps holdings, clears all offers touching `A` or `B`, resets `readyBy[A] = readyBy[B] = false`), `host_reveal` (host-only, clears `offers`, sets `revealed = true`, `phase = 'finished'`).
- `sanitize.ts`: Build `SanitizedRoomState` strictly stripping secrets, lobby hints (only `me.hint` included), non-host `hostPin`, unopened Mystery Box `ownerId`/`ownerName` (keeping `isMine`), unrevealed Scratch & Trade `ownerId`/`ownerName`, unscratched others' `heldGift`, and unrelated trade offers; compute `handoff` only when `phase === 'finished'` and `me.isPlaying`.
- `dispatch.ts`: Route all 17 `RoomAction` types across lobby + 3 modes, initialize the active mode state inside `start_game` after `prepareStartGame`, increment `room.version`, and set `room.updatedAt = now`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/lib/game/scratch-trade.test.ts tests/lib/game/sanitize.test.ts` — Expected: PASS (5 tests passed).

- [ ] **Step 5: Commit**

```bash
git add src/lib/game/scratch-trade.ts src/lib/game/sanitize.ts src/lib/game/dispatch.ts tests/lib/game/scratch-trade.test.ts tests/lib/game/sanitize.test.ts
git commit -m "feat: implement Scratch & Trade engine, anti-spoiler sanitizer, and action dispatcher"
```

---

### Task 6: Portable Web Standard API Route Handlers

**Files:**
- Create: `src/lib/api/http.ts`, `src/app/api/rooms/route.ts`, `src/app/api/rooms/[code]/route.ts`, `src/app/api/rooms/[code]/join/route.ts`, `src/app/api/rooms/[code]/reclaim-host/route.ts`, `src/app/api/rooms/[code]/action/route.ts`
- Test: `tests/api/rooms-api.test.ts`

**Interfaces:**
- Consumes: `getRoomStore`, `getRoomTtlSeconds`, `RoomStoreError` (Task 2); `lobby.ts`, `validation.ts`, `RoomActionError` (Task 3); `sanitizeRoomForPlayer`, `getPublicRoomPreview`, `dispatchRoomAction` (Task 5)
- Produces:
  - `POST /api/rooms` → `201 { roomCode, playerId, playerSecret, hostPin, state }`
  - `GET /api/rooms/[code]?v=<version>` (`x-player-secret` optional) → `304` | `200 { joined: true, state }` | `200 { joined: false, preview }` | `403 { code: 'INVALID_SESSION', error }` | `404 { code: 'ROOM_NOT_FOUND', error }`
  - `POST /api/rooms/[code]/join` → `200 { playerId, playerSecret, state }`
  - `POST /api/rooms/[code]/reclaim-host` → `200 { playerId, playerSecret, hostPin, state }` | `401 { code: 'PIN_INVALID', error }` | `429 { code: 'PIN_LOCKED', error, retryAfterSeconds }`
  - `POST /api/rooms/[code]/action` (`x-player-secret` required) → `200 { state, notice? }` | `403 { code: 'INVALID_SESSION', error }`

- [ ] **Step 1: Write failing HTTP integration tests in `tests/api/rooms-api.test.ts`**

```ts
describe('Rooms HTTP API', () => {
  it('creates room, normalizes lowercase code, returns 304 on matching version, and 404 for missing room (Review Focus #5)', async () => {
    expect(createRes.status).toBe(201);
    expect(previewRes.status).toBe(200);
    expect(previewBody.joined).toBe(false);
    expect(JSON.stringify(previewBody)).not.toContain(created.hostPin);
    expect(unchangedRes.status).toBe(304);
    expect(missingRes.status).toBe(404);
  });

  it('returns 403 INVALID_SESSION for kicked player and rotated host secret after reclaim (Review Focus #1)', async () => {
    expect(kickedPollRes.status).toBe(403);
    expect((await kickedPollRes.json()).code).toBe('INVALID_SESSION');
    expect(reclaimed.playerSecret).not.toBe(created.playerSecret);
    expect(oldHostActionRes.status).toBe(403);
    expect((await oldHostActionRes.json()).code).toBe('INVALID_SESSION');
  });

  it('never leaks unrevealed ownerId or hostPin in raw HTTP JSON during Mystery Box Pick', async () => {
    expect(guestBody.state.hostPin).toBeNull();
    expect(guestBody.state.mysteryBox.boxes.every((b: { ownerId: string | null }) => b.ownerId === null)).toBe(true);
    expect(guestBody.state.mysteryBox.boxes.filter((b: { isMine: boolean }) => b.isMine)).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/api/rooms-api.test.ts` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `src/lib/api/http.ts` and all 5 Route Handlers**

- `http.ts`: Web Standard `Response` helpers setting `Cache-Control: no-store`, strict JSON body parser throwing `400 INVALID_INPUT` on invalid JSON, `x-player-secret` extractor, and `handleRouteError` mapping `RoomActionError` and `RoomStoreError` (`ROOM_NOT_FOUND -> 404`, `LOCK_TIMEOUT -> 503`).
- Every dynamic route uses Next.js 15 async params (`const { code: rawCode } = await context.params`) normalized with `normalizeRoomCode`.
- `POST /api/rooms` retries `generateRoomCode()` up to 10 times against `store.create`.
- `GET /api/rooms/[code]` matches `x-player-secret` using `safeEqual`; `POST /api/rooms/[code]/reclaim-host` persists lockout counters via `store.mutate` before returning `401` / `429`; `POST /api/rooms/[code]/action` executes `dispatchRoomAction` atomically inside `store.mutate`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/api/rooms-api.test.ts` — Expected: PASS (3 tests passed).

- [ ] **Step 5: Commit**

```bash
git add src/lib/api src/app/api tests/api/rooms-api.test.ts
git commit -m "feat: add portable Web Standard API route handlers for rooms and actions"
```

---

### Task 7: Client Session Storage, API Client & Visibility-Aware Polling Hook

**Files:**
- Create: `src/lib/client/session.ts`, `src/lib/client/api.ts`, `src/hooks/useRoomPoll.ts`
- Test: `tests/hooks/useRoomPoll.test.tsx`

**Interfaces:**
- Consumes: `RoomMode`, `GiftHint`, `RoomAction`, `SanitizedRoomState`, `PublicRoomPreview`, `RoomErrorCode` (Task 1)
- Produces:
  - `src/lib/client/session.ts`: `StoredSession { playerId: string; playerSecret: string }`, `saveRoomSession(code: string, session: StoredSession): void`, `loadRoomSession(code: string): StoredSession | null`, `clearRoomSession(code: string): void`
  - `src/lib/client/api.ts`:
    - `class ApiError extends Error { readonly status: number; readonly code: RoomErrorCode | 'NETWORK_ERROR'; readonly details?: Record<string, unknown> }`
    - `createRoom(input: { hostName: string; roomName?: string; mode: RoomMode; hostIsPlaying?: boolean; hostHint?: GiftHint | null }): Promise<{ roomCode: string; playerId: string; playerSecret: string; hostPin: string; state: SanitizedRoomState }>`
    - `fetchRoom(code: string, opts?: { secret?: string; version?: number }): Promise<{ unchanged: true } | { joined: true; state: SanitizedRoomState } | { joined: false; preview: PublicRoomPreview }>`
    - `joinRoomApi(code: string, input: { name: string; hint?: GiftHint | null }): Promise<{ playerId: string; playerSecret: string; state: SanitizedRoomState }>`
    - `reclaimHostApi(code: string, pin: string): Promise<{ playerId: string; playerSecret: string; hostPin: string; state: SanitizedRoomState }>`
    - `sendRoomAction(code: string, secret: string, action: RoomAction): Promise<{ state: SanitizedRoomState; notice?: string }>`
  - `src/hooks/useRoomPoll.ts`: `useRoomPoll(roomCode: string, pollIntervalMs?: number)` returning `{ status: 'loading' | 'joined' | 'join_required' | 'not_found' | 'error'; state: SanitizedRoomState | null; preview: PublicRoomPreview | null; session: StoredSession | null; notice: string | null; errorMessage: string | null; sessionExpiredMessage: string | null; actionBusy: boolean; clearNotice: () => void; applyJoinedSession: (session: StoredSession, state: SanitizedRoomState) => void; runAction: (action: RoomAction) => Promise<boolean>; refreshNow: () => Promise<void> }`

- [ ] **Step 1: Write failing tests in `tests/hooks/useRoomPoll.test.tsx`**

```tsx
describe('useRoomPoll and session persistence', () => {
  it('pauses polling while document.hidden is true and refreshes immediately with ?v=N on visibilitychange (Review Focus #5)', async () => {
    saveRoomSession('ABCD', { playerId: 'p1', playerSecret: 'sec1' });
    renderHook(() => useRoomPoll('abcd', 1750));
    // After initial load (version 1): hide tab -> advance 6000ms -> still 1 call; unhide + visibilitychange -> 2nd call
    expect(fetchMock).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await Promise.resolve(); });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain('/api/rooms/ABCD?v=1');
  });

  it('clears localStorage and falls back to join_required on 403 INVALID_SESSION (Review Focus #1)', async () => {
    expect(loadRoomSession('ABCD')).toBeNull();
    expect(result.current.status).toBe('join_required');
    expect(result.current.sessionExpiredMessage).toMatch(/removed|reclaimed|session/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/hooks/useRoomPoll.test.tsx` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `session.ts`, `api.ts`, and `useRoomPoll.ts`**

- `session.ts`: Store JSON under `gift-exchange:session:${code.trim().toUpperCase()}` inside `try/catch`.
- `api.ts`: Thin `fetch` wrappers setting `x-player-secret`, handling `304 -> { unchanged: true }`, and throwing `ApiError` on non-2xx or network failure.
- `useRoomPoll.ts`: Default `pollIntervalMs = 1750`; skip scheduled polls while `document.hidden === true`; trigger `refreshNow()` on `visibilitychange` when visible; apply returned `state` + `notice` immediately in `runAction`; clear stale `localStorage` and fetch public preview on `403 INVALID_SESSION`; keep last known `state` with a non-blocking reconnecting message on transient network errors.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/hooks/useRoomPoll.test.tsx` — Expected: PASS (2 tests passed).

- [ ] **Step 5: Commit**

```bash
git add src/lib/client src/hooks tests/hooks/useRoomPoll.test.tsx
git commit -m "feat: add localStorage session persistence, API client, and visibility-aware polling hook"
```

---

### Task 8: Home Screen, Shared UI Primitives & QR / Hint Picker Components

**Files:**
- Create: `src/components/ui/ToastBanner.tsx`, `src/components/ui/HandoffCard.tsx`, `src/components/room/GiftHintPicker.tsx`, `src/components/room/RoomQrCode.tsx`, `src/app/page.tsx`
- Test: `tests/components/home-and-shared.test.tsx`

**Interfaces:**
- Consumes: Task 1 types & content; Task 7 `createRoom`, `ApiError`, `saveRoomSession`
- Produces:
  - `ToastBanner({ message, tone, onDismiss }: { message: string; tone?: 'info' | 'error' | 'success'; onDismiss?: () => void })`
  - `HandoffCard({ handoff, isHost, isPlaying, onPlayAgain, playAgainLoading }: { handoff: HandoffSummary | null; isHost: boolean; isPlaying: boolean; onPlayAgain?: () => void; playAgainLoading?: boolean })`
  - `GiftHintPicker({ value, onChange, error }: { value: GiftHint; onChange: (next: GiftHint) => void; error?: string | null })`
  - `RoomQrCode({ roomCode, joinUrl }: { roomCode: string; joinUrl: string })`
  - `src/app/page.tsx`: Home screen with Create Room, Join Room (4-char code), and Circle Shuffle launch card

- [ ] **Step 1: Write failing tests in `tests/components/home-and-shared.test.tsx`**

```tsx
describe('Home screen and shared components', () => {
  it('links directly to /circle-shuffle and normalizes lowercase join codes to /room/ABCD', async () => {
    render(<HomePage />);
    expect(screen.getByRole('link', { name: /circle shuffle/i })).toHaveAttribute('href', '/circle-shuffle');
    await user.type(screen.getByLabelText(/room code/i), 'abcd');
    await user.click(screen.getByRole('button', { name: /join room/i }));
    expect(pushMock).toHaveBeenCalledWith('/room/ABCD');
  });

  it('updates hint via 1-tap preset chips in GiftHintPicker and renders SVG QR + Copy Link in RoomQrCode', async () => {
    render(<GiftHintPicker value={{ emoji: '🎁', word: '' }} onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Cozy' }));
    expect(onChange).toHaveBeenCalledWith({ emoji: '🎁', word: 'Cozy' });

    const { container } = render(<RoomQrCode roomCode="WXYZ" joinUrl="https://example.com/room/WXYZ" />);
    expect(container.querySelector('svg')).not.toBeNull();
    expect(screen.getByText('WXYZ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /copy link/i })).toBeInTheDocument();
  });

  it('renders two-way handoff card (receiveFrom + giveTo) and host Play Again button', async () => {
    expect(screen.getByText(/you receive.*from/i)).toBeInTheDocument();
    expect(screen.getByText('Maya')).toBeInTheDocument();
    expect(screen.getByText(/give your gift to/i)).toBeInTheDocument();
    expect(screen.getByText('Alex')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /play again/i }));
    expect(onPlayAgain).toHaveBeenCalledOnce();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/home-and-shared.test.tsx` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement shared UI components and `src/app/page.tsx`**

- All components strictly consume `DESIGN.md` tokens (flat zero-shadow/zero-gradient surfaces, `16px` `rounded-2xl` containers/controls, `9999px` pills, `>= 44px` touch targets, `Bricolage Grotesque` headlines, `Schibsted Grotesk` controls, `JetBrains Mono` codes/indices, and Venue Contrast pairings):
- `ToastBanner`: Flat `16px` alert strip with `>= 44px` dismiss button mapped by tone — `info`: `Sky Tint` (`#cddae4`) + `Ink`, `success`: `Forest` (`#008163`) + `Paper White`, `error`: `Crimson` (`#ff003d`) + `Ink` (use `Caution Yellow` `#ffff00` + `Ink` when rendering neutral blocked-swap or session-reset notices).
- `RoomQrCode`: Flat `Paper White` (`#ffffff`) `16px`-radius quiet-zone frame (`1.5px` `Ink` border, zero shadow) synchronously rendering native `<svg>` `<rect>` modules in `Ink` (`#0e0e0e`) via `QRCode.create(joinUrl, { errorCorrectionLevel: 'M' })` (zero `dangerouslySetInnerHTML`), oversized `JetBrains Mono` `roomCode` (`tracking-[0.12em]`), and Ghost Button (`1.5px` `Ink` border thickening on hover/active) for `"Copy Link"` with `"Copied!"` confirmation.
- `GiftHintPicker`: `24` `GIFT_EMOJIS` as flat `16px` `>= 44px` tap tiles (`Paper White` unselected, `Ink` selected) + custom emoji input + single-word `Paper White` input (`16px` font size, `maxLength={15}`, `1.5px` `Ink` border, `16px` radius) + `HINT_PRESETS` as `9999px` pill chips (`Sand` `#e7e4d0` + `Ink` unselected, inverting to `Ink` + `Bone Cream` selected).
- `HandoffCard`: Split flat twin `16px` poster blocks — `"You receive from"` in `Forest` (`#008163`) + `Paper White` (`Headline` giver name + optional `emoji + word` pill) and `"Give your gift to"` in `Cocoa Slate` (`#4a3937`) + `Bone Cream`, `Olive Slate` MC-only banner when `!isPlaying`, and full-width `Ink` `"Play Again (Same Room)"` host button.
- `src/app/page.tsx`: Borderless `Bone Cream` header (`"Gift Exchange"` wordmark) + bold left-aligned `Bricolage Grotesque` headline (`1.00–1.08` leading) + three numbered `16px` sections: `01` Create Room (`Paper White` form on `Sand` / `Bone Cream` with chapter-coded mode cards — `Ember Orange` Chain Spin, `Pulse Violet` Mystery Box Pick, `Cobalt Blue` Scratch & Trade — inverting to `Paper White` + `2px` `Ink` border when selected, *"I'm joining the exchange"* [default] vs *"MC / Host only"* pills, conditional `GiftHintPicker`, `Ink` primary CTA saving session & routing to `/room/CODE`), `02` Join Room (`Sky Tint` `#cddae4` band with uppercase `JetBrains Mono` 4-char code input and `Ink` CTA), and `03` Circle Shuffle standalone `Crimson` (`#ff003d`) + `Ink` chapter card (`04` index badge) linking to `/circle-shuffle`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/components/home-and-shared.test.tsx` — Expected: PASS (3 tests passed).

- [ ] **Step 5: Commit**

```bash
git add src/components/ui src/components/room/GiftHintPicker.tsx src/components/room/RoomQrCode.tsx src/app/page.tsx tests/components/home-and-shared.test.tsx
git commit -m "feat: add Home screen, QR SVG card, gift hint picker, and two-way handoff card"
```

---

### Task 9: Mode 4 — Circle Shuffle (Standalone 1-Phone Game)

**Files:**
- Create: `src/lib/circle-shuffle/engine.ts`, `src/lib/circle-shuffle/sound.ts`, `src/components/circle-shuffle/CircleShuffleGame.tsx`, `src/app/circle-shuffle/page.tsx`
- Test: `tests/components/circle-shuffle.test.tsx`

**Interfaces:**
- Consumes: `CIRCLE_SHUFFLE_PROMPTS` (Task 1)
- Produces:
  - `src/lib/circle-shuffle/engine.ts`: `DurationPresetId = 'quick' | 'standard' | 'long'`, `PacePresetId = 'calm' | 'normal' | 'chaotic' | 'manual'`, `DURATION_PRESETS`, `PACE_PRESETS`, `pickSecretDurationMs(preset: DurationPresetId, random?: () => number): number`, `createShuffledDeck(prompts?: readonly string[], lastPrompt?: string, random?: () => number): string[]`
  - `src/lib/circle-shuffle/sound.ts`: `playPromptTick(enabled: boolean): void`, `playFinaleBuzzer(enabled: boolean): void`, `triggerVibration(pattern: number | number[], enabled: boolean): void`
  - `src/components/circle-shuffle/CircleShuffleGame.tsx`: `CircleShuffleGame({ secretDurationResolver }: { secretDurationResolver?: (preset: DurationPresetId) => number })`

- [ ] **Step 1: Write failing tests in `tests/components/circle-shuffle.test.tsx`**

```tsx
describe('Circle Shuffle (1-Phone Mode)', () => {
  it('pins duration ranges (1-2m, 2-4m, 4-6m) and pace intervals (8s, 5s, 3.5s, manual)', () => {
    expect(DURATION_PRESETS.quick).toMatchObject({ minMs: 60_000, maxMs: 120_000 });
    expect(DURATION_PRESETS.standard).toMatchObject({ minMs: 120_000, maxMs: 240_000 });
    expect(DURATION_PRESETS.long).toMatchObject({ minMs: 240_000, maxMs: 360_000 });
    expect(PACE_PRESETS).toMatchObject({ calm: { intervalMs: 8000 }, normal: { intervalMs: 5000 }, chaotic: { intervalMs: 3500 }, manual: { intervalMs: null } });
    expect(pickSecretDurationMs('standard', () => 0.5)).toBe(180_000);
  });

  it('makes zero fetch calls, hides remaining seconds, freezes countdown on Pause, and shows exact finale copy (Review Focus #5)', async () => {
    render(<CircleShuffleGame secretDurationResolver={() => 10_000} />);
    await user.click(screen.getByRole('button', { name: /start round/i }));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(/\b10s\b|\b0:10\b/i)).not.toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(6000); });
    await user.click(screen.getByRole('button', { name: /pause/i }));
    act(() => { vi.advanceTimersByTime(15_000); });
    expect(screen.queryByText('STOP! Keep the gift in your hands!')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /resume/i }));
    act(() => { vi.advanceTimersByTime(4100); });
    expect(screen.getByText('STOP! Keep the gift in your hands!')).toBeInTheDocument();
    expect(screen.getByText('Ended up holding your own gift? Swap with the person on your left!')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /play another round/i }));
    expect(screen.queryByText('STOP! Keep the gift in your hands!')).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/circle-shuffle.test.tsx` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `engine.ts`, `sound.ts`, `CircleShuffleGame.tsx`, and `src/app/circle-shuffle/page.tsx`**

- `engine.ts`: Export spec presets (`quick` 60–120s, `standard` 120–240s, `long` 240–360s; `calm` 8000ms, `normal` 5000ms, `chaotic` 3500ms, `manual` null), `pickSecretDurationMs`, and `createShuffledDeck` (avoiding immediate repeat of `lastPrompt`).
- `sound.ts`: Synthesize subtle prompt tick and distinct celebratory buzzer via Web Audio API oscillators + `navigator.vibrate?.(...)`, safely no-oping when disabled or unsupported.
- `CircleShuffleGame.tsx` (consumes `DESIGN.md` Chapter `04` — `Crimson` `#ff003d` + `Ink` `#0e0e0e`, flat `16px` surfaces, zero shadows/gradients):
  - Setup: `Bone Cream` canvas with `Crimson` chapter header (`04 / CIRCLE SHUFFLE`), flat `16px` preset buttons (inverting to `Paper White` + `2px` `Ink` border or `Ink` + `Bone Cream` when active; defaults `standard`, `normal`, `soundEnabled = true`), and full-width `Ink` `"Start Round"` CTA.
  - Live Round: Framed by `Crimson` chapter band centering a large flat `Paper White` `16px` poster card with left-aligned `Bricolage Grotesque` `display`-scale prompt text (`1.00–1.05` line-height) legible across the room; full-width flat `Ember Orange` (`#ff3d00`) / `Ink` pulsing rhythm bar with zero remaining-time leak (freezes cleanly on Pause; static under `prefers-reduced-motion`); thumb-sized `"Pause"`/`"Resume"` (`Ink`), `"Next Prompt"` (Ghost), and `"Stop Now"` (`Crimson` + `Ink`) controls.
  - Buzzer Finale: Full-bleed `Caution Yellow` (`#ffff00`) surface with poster-scale `Ink` (`#0e0e0e`) `"STOP! Keep the gift in your hands!"`, flat `Paper White` reminder strip (`"Ended up holding your own gift? Swap with the person on your left!"`), `Ink` `"Play Another Round"` CTA, and Ghost `"Change Settings"` button.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/components/circle-shuffle.test.tsx` — Expected: PASS (2 tests passed).

- [ ] **Step 5: Commit**

```bash
git add src/lib/circle-shuffle src/components/circle-shuffle src/app/circle-shuffle tests/components/circle-shuffle.test.tsx
git commit -m "feat: implement standalone 1-phone Circle Shuffle mode with Web Audio buzzer"
```

---

### Task 10: Room Shell, Join/Reclaim Screen & Shared Anti-Spoiler Lobby UI

**Files:**
- Create: `src/components/room/JoinOrReclaimView.tsx`, `src/components/room/LobbyView.tsx`, `src/components/room/RoomClient.tsx`, `src/app/room/[code]/page.tsx`
- Test: `tests/components/lobby.test.tsx`

**Interfaces:**
- Consumes: Task 1 types; Task 7 `useRoomPoll`, `StoredSession`, `joinRoomApi`, `reclaimHostApi`; Task 8 `GiftHintPicker`, `RoomQrCode`, `ToastBanner`
- Produces:
  - `JoinOrReclaimView({ roomCode, preview, sessionExpiredMessage, onJoined }: { roomCode: string; preview: PublicRoomPreview; sessionExpiredMessage: string | null; onJoined: (session: StoredSession, state: SanitizedRoomState) => void })`
  - `LobbyView({ state, onAction, actionBusy }: { state: SanitizedRoomState; onAction: (action: RoomAction) => Promise<boolean>; actionBusy: boolean })`
  - `RoomClient({ roomCode }: { roomCode: string })`

- [ ] **Step 1: Write failing tests in `tests/components/lobby.test.tsx`**

```tsx
describe('LobbyView and JoinOrReclaimView', () => {
  it('hides all player hints in lobby list, restricts Host PIN to host, and disables Scratch & Trade start with 3 players (Review Focus #4)', () => {
    // Host view (3 players, scratch_trade, hostPin '4821')
    expect(screen.getByText('4821')).toBeInTheDocument();
    expect(screen.getByText(/need at least 4/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start/i })).toBeDisabled();
    // Rerender as non-host (hostPin: null)
    expect(screen.queryByText('4821')).not.toBeInTheDocument();
    expect(screen.queryByText('Warm')).not.toBeInTheDocument();
  });

  it('offers Auto-fill missing hints (🎁 Mystery) & Start fallback (Review Focus #4)', async () => {
    await user.click(screen.getByRole('button', { name: /auto-fill.*start/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'start_game', autoFillMissingHints: true });
  });

  it('shows Reclaim Host 4-digit PIN form even when game already started', async () => {
    expect(screen.getByText(/already started/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reclaim host/i }));
    expect(screen.getByLabelText(/4-digit host pin/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/lobby.test.tsx` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `JoinOrReclaimView`, `LobbyView`, `RoomClient`, and `src/app/room/[code]/page.tsx`**

- All room views consume `DESIGN.md` tokens (flat `16px` geometry, zero shadows/gradients, chapter color blocks, `Paper White` active inversion, `JetBrains Mono` codes/PINs, WCAG AA+ Venue Contrast):
- `JoinOrReclaimView`: `Bone Cream` canvas with `ToastBanner` for optional `sessionExpiredMessage`; flat `Paper White` `16px` Join card (mode chapter badge + display name input + conditional `GiftHintPicker` when `preview.requiresHint`, or `Blush` *"already started"* notice otherwise); always offers Ghost **"Reclaim Host"** button toggling a `Plum Slate` (`#493648`) + `Bone Cream` 4-digit `JetBrains Mono` numeric PIN form (`reclaimHostApi`, showing lockout seconds on `PIN_LOCKED`).
- `LobbyView`: Mobile portrait single-column stack expanding at `md:`/`lg:` (`768px+`) to an asymmetric 2-column host QR lobby (`max-w-4xl`, `grid-cols-[320px_1fr]`, `gap-6`) — left anchor holds `RoomQrCode` + host-only `Olive Slate` (`#444639`) + `Bone Cream` 4-digit PIN card; right column holds numbered chapter mode switcher cards (`01 Ember Orange`, `02 Pulse Violet`, `03 Cobalt Blue` inverting to `Paper White` + `2px` `Ink` border when active via `update_settings`), *"Host is participating"* vs *"Host / MC only"* pill toggle, anti-spoiler `Paper White` participant list showing **only** name + role pill + flat `9999px` `"Gift Set"` (`Voltage Green` + `Ink`) / `"Needs Hint"` (`Sand` + `Ink`) badge (never emoji/hint) + Ghost kick buttons (`kick_player`), in-lobby `GiftHintPicker` for `me` when `me.isPlaying && mode !== 'chain_spin'` (`update_hint`), full-width `Ink` Start button enforcing `minPlayers` with 3-player Scratch & Trade helper text, and `Caution Yellow` (`#ffff00`) + `Ink` *"Auto-fill missing hints (🎁 Mystery) & Start"* fallback when `missingHintNames.length > 0`.
- `RoomClient` & `src/app/room/[code]/page.tsx`: Awaits `params`, normalizes code, mounts `RoomClient` using `useRoomPoll`; renders borderless `Bone Cream` top bar (`"Gift Exchange"` + `JetBrains Mono` room code badge + active chapter color pip), persistent `ToastBanner` for `notice` / `errorMessage`, flat `Blush` + `Ink` expired/404 *"Room not found or expired"* card with Ghost Home link, `JoinOrReclaimView`, `LobbyView`, or active mode view for `playing`/`finished`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/components/lobby.test.tsx` — Expected: PASS (3 tests passed).

- [ ] **Step 5: Commit**

```bash
git add src/components/room/JoinOrReclaimView.tsx src/components/room/LobbyView.tsx src/components/room/RoomClient.tsx src/app/room tests/components/lobby.test.tsx
git commit -m "feat: add room shell, Join/Reclaim Host view, and anti-spoiler Lobby UI"
```

---

### Task 11: Mode 1 (Chain Spin) & Mode 2 (Mystery Box Pick) Interactive UIs

**Files:**
- Create: `src/components/modes/ChainSpinView.tsx`, `src/components/modes/MysteryBoxView.tsx`
- Modify: `src/components/room/RoomClient.tsx`
- Test: `tests/components/chain-spin-and-mystery-box.test.tsx`

**Interfaces:**
- Consumes: `SanitizedRoomState`, `RoomAction` (Task 1); `HandoffCard` (Task 8)
- Produces:
  - `ChainSpinView({ state, onAction, actionBusy }: { state: SanitizedRoomState; onAction: (action: RoomAction) => Promise<boolean>; actionBusy: boolean })`
  - `MysteryBoxView({ state, onAction, actionBusy }: { state: SanitizedRoomState; onAction: (action: RoomAction) => Promise<boolean>; actionBusy: boolean })`

- [ ] **Step 1: Write failing tests in `tests/components/chain-spin-and-mystery-box.test.tsx`**

```tsx
describe('ChainSpinView and MysteryBoxView', () => {
  it('dispatches spin, close_loop for final player, and confirmed host_spin_for_current', async () => {
    await user.click(screen.getByRole('button', { name: /^spin$/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'spin' });
    // Rerender as final player (unvisitedIds: [])
    await user.click(screen.getByRole('button', { name: /close the loop/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'close_loop' });
    // Rerender as host while Ben is current spinner
    await user.click(screen.getByRole('button', { name: /spin for ben/i }));
    await user.click(screen.getByRole('button', { name: /confirm/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'host_spin_for_current' });
  });

  it('disables own box on turns T_1..T_{N-1}, picks other boxes, and enforces mandatory Golden Swap UI', async () => {
    expect(screen.getByRole('button', { name: /warm.*your gift/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /sweet/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'pick_box', boxId: 'b2' });
    // Rerender in mandatory golden_swap
    expect(screen.getByText(/you found your own gift/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /keep/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /swap with alex/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'golden_swap', decision: 'swap', targetPlayerId: 'p1' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/chain-spin-and-mystery-box.test.tsx` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `ChainSpinView`, `MysteryBoxView`, and wire into `RoomClient`**

- `ChainSpinView` (consumes `DESIGN.md` Chapter `01` — `Ember Orange` `#ff3d00`, flat zero-shadow geometry): Flat SVG roulette wheel over `unvisitedIds` cycling alternating Raw Materials chapter colors and warm tinted washes (`Ember Orange`, `Sand`, `Pulse Violet`, `Sage`, `Cobalt Blue`, `Blush`, `Caution Yellow`, `Sky Tint`) separated by crisp `2px` `Ink` radii with WCAG-verified wedge label fills (`Ink` on light/orange/yellow wedges; `Paper White` on violet/cobalt), flat `Ink` top pointer triangle, CSS deceleration (`cubic-bezier(0.12, 0.85, 0.18, 1)`, `~2.4s`, instant under `prefers-reduced-motion`) keyed on `lastSpin?.spinId`, `Ember Orange` + `Ink` live banner `"${selectedName}, hand your gift to ${spinnerName}! Next up: ${selectedName} spins."`, full-width `Ink` `"Spin"` / `"Close the Loop"` CTA for current spinner, 2-tap `Olive Slate` + `Bone Cream` Host Rescue (`"Spin for ${currentName}"` → `"Confirm"`), and `HandoffCard` + flat numbered chain strip (`01`..`N` in `JetBrains Mono`) on `finished`.
- `MysteryBoxView` (consumes `DESIGN.md` Chapter `02` — `Pulse Violet` `#5900cc`, flat `16px` tiles): 2–3 column grid (`max-w-2xl`) — unopened selectable boxes filled in `Pulse Violet` + `Paper White` (`emoji + hint`, zero shadow), own box styled in `Celadon` (`#ddded3`) with `1.5px` dashed `Ink` border + `"Your gift"` badge and disabled during $T_1 \dots T_{N-1}$ (unlocking as final box on $T_N$), opened boxes flipping cleanly to `Paper White` with `1.5px` `Ink` border showing `"Brought by X · Won by Y"`; flat `Sage` + `Ink` reveal banner `"${actorName} unwrapped ${box.emoji} ${box.hint} — brought by ${box.ownerName}!"`; high-salience `Caution Yellow` (`#ffff00`) + `Ink` Golden Swap panel (mandatory `"You found your own gift — pick anyone's gift to swap with!"` without Keep; optional Keep vs Swap; $N = 3$ zero-valid-target notice + `"Keep & Finish"`), 2-tap `Olive Slate` Host Rescue (`"Pick random box for ${currentName}"` / `"Finish / Auto-swap for ${currentName}"` with confirmation), and `HandoffCard` + completed flat grid on `finished`.
- Wire both views into `RoomClient.tsx`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/components/chain-spin-and-mystery-box.test.tsx` — Expected: PASS (2 tests passed).

- [ ] **Step 5: Commit**

```bash
git add src/components/modes/ChainSpinView.tsx src/components/modes/MysteryBoxView.tsx src/components/room/RoomClient.tsx tests/components/chain-spin-and-mystery-box.test.tsx
git commit -m "feat: implement Chain Spin and Mystery Box Pick interactive UIs"
```

---

### Task 12: Mode 3 (Scratch & Trade) UI, Portability Docs & Full Production Verification

**Files:**
- Create: `src/components/modes/ScratchCard.tsx`, `src/components/modes/ScratchTradeView.tsx`, `README.md`
- Modify: `src/components/room/RoomClient.tsx`
- Test: `tests/components/scratch-trade.test.tsx`

**Interfaces:**
- Consumes: `SanitizedRoomState`, `RoomAction` (Task 1); `HandoffCard` (Task 8)
- Produces:
  - `ScratchCard({ emoji, hint, onScratched, busy }: { emoji: string; hint: string; onScratched: () => void; busy: boolean })`
  - `ScratchTradeView({ state, onAction, actionBusy }: { state: SanitizedRoomState; onAction: (action: RoomAction) => Promise<boolean>; actionBusy: boolean })`

- [ ] **Step 1: Write failing tests in `tests/components/scratch-trade.test.tsx`**

```tsx
describe('ScratchTradeView', () => {
  it('supports accessible Tap to Scratch fallback dispatching mark_scratched', async () => {
    await user.click(screen.getByRole('button', { name: /tap to scratch/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'mark_scratched' });
  });

  it('renders Trading Floor, incoming swap banner, Ready toggle, and Host Lock & Reveal confirmation', async () => {
    expect(screen.getByText(/Alex wants to swap their ☕ Warm for your 🍫 Sweet/)).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 4 scratched · 1 \/ 4 ready/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^accept$/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'respond_trade', offerId: 'off1', decision: 'accept' });
    await user.click(screen.getByRole('button', { name: /i'm happy \/ ready/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'set_ready', ready: true });
    await user.click(screen.getByRole('button', { name: /lock & reveal/i }));
    await user.click(screen.getByRole('button', { name: /confirm reveal/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'host_reveal' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/scratch-trade.test.tsx` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `ScratchCard`, `ScratchTradeView`, wire into `RoomClient`, and write `README.md`**

- `ScratchCard` (consumes `DESIGN.md` strict flat/zero-gradient rule): `<canvas>` (`16px` `rounded-2xl`, `2px` `Ink` border, zero shadows, zero metallic gradients) painted with a **flat zine-style matte graphic scratch coat** — solid `Ink` (`#0e0e0e`) base, flat diagonal `Cobalt Blue` (`#2835f8`) and `Bone Cream` (`#f4e9e1`) printed stripes, and centered `"SCRATCH TO REVEAL"` stencil lettering (`globalCompositeOperation = 'destination-out'`, auto-completing at `>= 45%` cleared and safely no-oping if 2D context is absent) over the flat `Paper White` revealed gift card, paired with an accessible `"Tap to Scratch"` Ghost Button (`1.5px` `Ink` border, `min-h-12`) underneath.
- `ScratchTradeView` (consumes `DESIGN.md` Chapter `03` — `Cobalt Blue` `#2835f8`, flat `16px` surfaces):
  - `finished`: `HandoffCard` + flat complete reveal grid on `Bone Cream`.
  - `playing` & `!myScratched` (playing participant): `ScratchCard` inside `Cobalt Blue` chapter header (plus `Plum Slate` host progress bar if `me.isHost`).
  - Trading Floor: `Caution Yellow` (`#ffff00`) + `Ink` incoming swap banner `"${fromPlayerName} wants to swap their ${fromGift.emoji} ${fromGift.word} for your ${toGift.emoji} ${toGift.word}"` (`Accept` in `Forest` + `Paper White`, `Decline` as Ghost Button), own held gift card in `Cobalt Blue` + `Paper White` with `"I'm Happy / Ready"` toggle (`Forest` + `Paper White` when ready, Ghost when open -> `set_ready`), `Sky Tint` outgoing offer card (`Cancel Offer` -> `cancel_trade`), flat `Paper White` player rows with `9999px` status pills (`Sand` + `Ink` for `Scratching`, `Sky Tint` + `Ink` for `Open to Trade`, `Voltage Green` + `Ink` for `Ready`), scratched gift `emoji + hint`, and `"Offer Swap"` Ghost/Ink CTA (`propose_trade`), plus `Plum Slate` (`#493648`) + `Bone Cream` Host bar (`JetBrains Mono` `tabular-nums` `"${scratchedCount} / ${totalPlayers} scratched · ${readyCount} / ${totalPlayers} ready"`) + `"Lock & Reveal"` (inline `"Confirm Reveal"` prompt if any player is not scratched/ready). Neutral blocked-swap notices from the server surface via `RoomClient`'s `ToastBanner`.
- Wire `ScratchTradeView` into `RoomClient.tsx`.
- Write `README.md` with local dev, env vars (`REDIS_REST_URL`, `REDIS_REST_TOKEN`, `ROOM_TTL_SECONDS`, `NEXT_OUTPUT`), and deployment guides for Vercel, Netlify, Cloudflare, Railway/Render, and Docker standalone.

- [ ] **Step 4: Run full test suite, typecheck, production standalone build, design-system conformance, and zero-Vercel-SDK audit**

Run:
1. `npm test` — Expected: all test suites PASS.
2. `npm run typecheck` — Expected: 0 errors.
3. `npm run build` — Expected: exits `0` and produces `.next/standalone`.
4. Check `package.json` and `src/` for `@vercel/` — Expected: 0 matches.
5. Check `DESIGN.md` conformance in `src/`: verify `globals.css` defines `DESIGN.md`'s `@theme inline` tokens, `layout.tsx` loads `Bricolage_Grotesque`, `Schibsted_Grotesk`, and `JetBrains_Mono`, and `src/` has 0 occurrences of `shadow-`, `drop-shadow-`, `bg-gradient-`, or `backdrop-blur-`.

- [ ] **Step 5: Commit**

```bash
git add src/components/modes/ScratchCard.tsx src/components/modes/ScratchTradeView.tsx src/components/room/RoomClient.tsx README.md tests/components/scratch-trade.test.tsx
git commit -m "feat: implement Scratch & Trade UI, deployment docs, and verify standalone build"
```
