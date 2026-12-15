# Community Gift Exchange Web App — Design Document

**Date:** 2026-12-15
**Status:** Ready for approval (builder-checked)

---

## 1. Intent & Why

Communities (friend groups, clubs, meetups, offices, family gatherings) frequently run in-person gift exchanges where every attendee brings a wrapped gift. Running the exchange typically relies on physical props — paper slips in a bowl, numbered stickers on gifts, or printed prompt cards — which adds setup friction, causes confusion matching numbers to boxes, and leaves some participants passively watching.

This app replaces all physical props with a **public, mobile-first web app** that runs the entire gift exchange interactively so **every participant takes part in getting their gift**. Different groups have different sizes and energy levels, so the app offers **four distinct interactive modes** under one simple roof while prioritizing fairness, zero internet-speed penalty, and easy deployment across hosting platforms.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Public, zero-friction mobile web app:** No login, no user accounts, no app download. Guests join a room via QR code or a short 4-character room code (or the host launches Circle Shuffle directly on one phone).
- **Zero physical props:** No numbered gift labels, paper slips, or bowls. Participants keep hold of their own gift until the app instructs the handoff.
- **Four interactive, fair modes:**
  1. **Chain Spin** (live turn-by-turn single-loop spinner across phones)
  2. **Mystery Box Pick** (turn-by-turn emoji + 1-word hint boxes + Last-Player Golden Swap)
  3. **Scratch & Trade** (digital scratch-off card + host-controlled trading floor)
  4. **Circle Shuffle** (instant 1-phone randomized prompt game with mystery buzzer — zero room needed)
- **Lag-proof & fair:** Slow venue Wi-Fi or mobile signal never puts anyone at a disadvantage; nobody receives their own gift; no participant is stuck with an unfair leftover-only turn.
- **Platform-portable & maintenance-free:** Deploys cleanly to Vercel, Netlify, Cloudflare, Railway, Render, or Docker with zero Vercel-only APIs, no managed database disk, and automatic room expiration (24h TTL).

### Non-Goals
- User accounts, persistent profiles, saved event history, or analytics dashboards.
- Pre-event Secret Santa coordination (email invites, wishlists, budgets, shipping addresses).
- Auction/bidding mechanics, play-money economies, or fast-reaction simultaneous racing mini-games.
- Single-phone offline variants of the three multiplayer room modes (only Circle Shuffle is standalone 1-phone).

### Anti-Goals (Failure Conditions)
- Any participant ever receiving their own gift in a room mode.
- Any mode relying on countdown races or tap speed where internet latency decides outcomes.
- Any hidden gift owner leaking in the lobby UI or API responses before legal reveal.
- One participant's dead phone battery or accidental page refresh stalling the entire event.
- Coupling the codebase to Vercel-proprietary runtime APIs or requiring a persistent SQLite/filesystem disk.

---

## 3. Constraints

- **Mobile-first usability:** Primary viewport is mobile portrait (360px–430px), with large thumb-friendly touch targets and high contrast readable in noisy/dim venues. Also clean on tablets/desktops (especially the host lobby QR view).
- **UI language:** English *(agent call — adjustable before implementation)*.
- **No physical gift tags:** Every room mode concludes with a clear two-way handoff card on every phone showing **who you receive a gift from** and **who you give your gift to**.
- **Network behavior:** Version-checked HTTP polling (~1.5–2s interval) instead of WebSockets so spotty venue mobile data, phone lock/sleep, and serverless hosts never drop live state.
- **Portability:** Standard Next.js (App Router, TypeScript, Tailwind CSS) using Web Standard `Request`/`Response` Route Handlers and `output: 'standalone'` support. No `@vercel/*` runtime dependencies.
- **Ephemeral auto-expiring storage:** Pluggable `RoomStore` interface driven purely by environment variables, with native TTL auto-deletion (default **24 hours**, refreshed on room activity).
- **Participant limits (room modes):**
  - **Chain Spin** & **Mystery Box Pick:** minimum **3** participating players.
  - **Scratch & Trade:** minimum **4** participating players (mathematically required so valid 1-on-1 swaps exist without creating a self-gift).
  - Recommended upper bound **60** participants per room to keep state payloads tiny and turns/UI snappy *(agent call — soft cap at 60)*.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs |
|---|---|---|
| **1. Portable Next.js + Pluggable TTL Store + Light Polling *(Chosen)*** | Standard Next.js App Router using Web `Request`/`Response` API routes; pluggable `RoomStore` with Redis HTTP REST adapter (works on any host via 2 env vars, native 24h TTL) + built-in in-memory TTL fallback; version-checked ~1.5–2s polling. | Best venue-Wi-Fi reliability, true server-side secrecy (impossible to peek at hidden gift owners), native auto-expiration, zero platform lock-in or database disk. Requires 2 Redis REST env vars on serverless hosts; ~1.5–2s sync delay (imperceptible for non-race modes). |
| **2. Static Vite SPA + Firebase/Supabase Realtime** | Static client bundle talking directly to Firebase RTDB or Supabase for instant push sync. | Ultra-simple static hosting and sub-second push, **but** shifts lock-in to Firebase/Supabase, lacks native per-room TTL auto-deletion without extra cleanup jobs, and weakens hidden-gift secrecy without adding server functions. |
| **3. Static Vite SPA + P2P WebRTC** | 100% client-side with zero backend or accounts; host's phone acts as the room server over WebRTC. | Zero hosting cost or external accounts and maximum privacy, **but** strict cafe/office/hotel Wi-Fi firewalls can block WebRTC, and locking/closing the host's phone pauses the whole room. |

**Decision:** The user selected **Approach 1** for its reliability on real-world mobile networks, server-enforced hidden-gift fairness, automatic room expiration, and portability across Vercel and non-Vercel platforms.

---

## 5. Product & Mode Design

### 5.1 Home Screen
- Clean mobile landing page with three clear entry actions:
  1. **Create Room** (pick mode, set room/host name, choose *"I'm joining the exchange"* [default] or *"MC / Host only"*).
  2. **Join Room** (enter 4-character room code; direct URLs `/room/CODE` from QR scans jump straight into the Join form with the code prefilled).
  3. **Circle Shuffle (Instant 1-Phone)** (launches immediately with no room or server calls).

### 5.2 Room Lifecycle & Lobby (Shared by the 3 Room Modes)
- **Room Code:** 4 uppercase unambiguous characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (omitting `0/O/1/I/L`), collision-checked on creation.
- **QR & Share:** Lobby displays a large scannable QR code (generated client-side pointing to `/room/CODE`), big readable room code, and one-tap Copy Link button.
- **Joining & Session Persistence:**
  - Participants enter their **display name** (trimmed, deduplicated or disambiguated if two guests share a name, max 24 chars).
  - For **Mystery Box Pick** and **Scratch & Trade**, participants also provide a **gift emoji** (quick-tap picker of ~24 curated emojis + custom emoji option) and a **1-word hint** (single word, max 15 chars, with 1-tap preset chips like *Cozy*, *Sweet*, *Useful*, *Funny*, *Shiny*).
  - **Anti-spoiler rule (critical):** The shared lobby list shows **only player names** and a ready/gift-set badge — it **never** displays a player's emoji or 1-word hint next to their name.
  - On create/join, the server returns an opaque `playerId` and `playerSecret` stored in `localStorage` keyed by `roomCode`. Refreshing or unlocking a phone automatically resumes the participant's exact seat and role.
- **Lobby Controls (Host):**
  - Switch between the 3 room modes before starting. If switching from Chain Spin to Mystery Box Pick or Scratch & Trade, players without hints are prompted in-lobby to pick an emoji + 1-word hint (and the host has a fallback to auto-fill missing hints with `🎁 Mystery` so one guest can't block start).
  - Toggle *"Host is participating"* vs *"Host / MC only"* before starting.
  - Remove/kick an accidental duplicate or absent player before starting.
  - Start button enforces the active mode's minimum (**3+** for Chain Spin and Mystery Box Pick; **4+** for Scratch & Trade), showing clear helper text if 3 players are in the lobby and Scratch & Trade is selected.
- **Host Recovery (4-Digit Host PIN, No Transfer Host):**
  - On room creation, the server generates a random **4-digit Host PIN** shown only on the host's screen (never exposed to non-host clients).
  - If the host's phone dies or clears `localStorage` (e.g., closing an in-app browser), the host can open `/room/CODE` on another browser/phone, tap **Reclaim Host**, and enter the 4-digit PIN.
  - Validating the PIN rotates the existing host's `playerSecret` and restores the host's exact seat (including their player seat if `hostIsPlaying` is true) along with all host controls. There is no "Transfer Host" button.
  - *(Agent call: brute-force protection locks PIN attempts on that room for 60 seconds after 5 consecutive wrong guesses.)*
- **Post-Game Replay:** After any room mode finishes, the host can tap **Play Again (Same Room)** to return all joined participants cleanly to the lobby (keeping everyone connected so they can switch modes or update hints without rescanning the QR code) or leave to start a new room.

### 5.3 Mode 1: Chain Spin
- **Goal:** Build one unbroken loop where every participant gives 1 gift and receives 1 gift, never their own.
- **Flow:**
  1. On Start, the server picks a random starting player $P_1$. Everyone else is in `unvisited`.
  2. On the current spinner's phone ($P_k$), an interactive spin wheel / roulette displays the remaining `unvisited` players. Everyone else sees a live view of whose turn it is and the chain revealed so far.
  3. $P_k$ taps **Spin**. The server randomly selects $P_{k+1}$ from `unvisited`, moves $P_{k+1}$ out of `unvisited`, records the link **$P_{k+1}$ gives their gift to $P_k$**, and animates the wheel landing on $P_{k+1}$ on all phones.
  4. Screen clearly announces: **"$P_{k+1}$, hand your gift to $P_k$! Next up: $P_{k+1}$ spins."**
  5. Repeat until `unvisited` is empty (now on the final player $P_N$).
  6. **Closing the loop:** $P_N$ taps **Close the Loop** (final interactive tap!) to reveal the closing link: **$P_1$ hands their gift to $P_N$**.
  7. **Final Handoff Screen:** Every phone shows a personalized summary card (*"You receive from: X"* and *"Give your gift to: Y"*) plus the full visual chain.
- **Host Rescue:** Host sees an emergency **"Spin for [Current Player]"** action (with confirmation) if the active player's phone dies.

### 5.4 Mode 2: Mystery Box Pick (Turn-by-Turn + Last-Player Golden Swap)
- **Goal:** Tactile box-unwrapping using anonymous emoji + 1-word hints, while inverting the "unlucky last player" disadvantage into an exciting finale.
- **Flow:**
  1. On Start, the server creates one mystery box per participating player (carrying `{ boxId, emoji, hint }` with shuffled display order) and generates a random turn order $T_1, T_2, \dots, T_N$.
  2. Everyone sees the live grid of mystery boxes (unopened boxes show only emoji + 1-word hint; opened boxes show who brought it and who won it).
  3. **Turns $T_1 \dots T_{N-1}$:**
     - On $T_k$'s phone, every unopened box **except $T_k$'s own gift** is selectable (their own box is subtly marked *"Your gift"* and unselectable).
     - $T_k$ calmly taps any selectable box (no timer). The server marks that box claimed by $T_k$ and reveals the giver's name to everyone (*"$T_k$ unwrapped 🍫 Sweet — brought by Maya!"*).
     - *(Note: On Turn $T_{N-1}$, it is mathematically fine if the single remaining box happens to be $T_N$'s own gift, because $T_N$'s Golden Swap step handles it automatically — see below.)*
  4. **Final Turn ($T_N$) — Opening + Golden Swap:**
     - $T_N$ taps the last remaining box to unwrap it.
     - **If the last box is NOT $T_N$'s own gift:** $T_N$ gets the **Golden Swap** choice — **Keep it**, OR **Swap** with any valid player $P$ whose gift is already opened.
     - **If the last box IS $T_N$'s own gift:** Golden Swap is **mandatory** (UI celebrates: *"You found your own gift — pick anyone's gift to swap with!"*).
     - **Valid Golden Swap invariant (enforced server-side):** $T_N$ (holding box owned by $O_{\text{last}}$) may swap with player $P$ (holding box owned by $O_P$) **if and only if** $O_P \neq T_N$ and $O_{\text{last}} \neq P$.
       - For $N \ge 4$, at least one valid swap target always exists.
       - For $N = 3$: if $T_3$ opens their own gift, both other players are valid swap targets; if $T_3$ opens a non-self gift, no valid swap exists without creating a self-gift, so the UI informs $T_3$ and transitions smoothly to Keep / Finish.
  5. **Final Handoff Screen:** Every phone shows *"Receive from: X (emoji + hint)"* and *"Give your gift to: Y"*, plus the completed grid.
- **Host Rescue:** Host has **"Pick random box for [Current Player]"** (and **"Finish / Auto-swap for [Last Player]"** on the final turn) if a player disconnects.

### 5.5 Mode 3: Scratch & Trade
- **Goal:** Every participant scratches a mystery card simultaneously at their own pace and optionally trades with others before a synchronized room-wide reveal — completely free of speed timers. Requires at least **4 participating players**.
- **Flow:**
  1. On Start, the server assigns every participant a uniformly random **derangement** (guaranteed valid assignment where no player receives their own gift).
  2. **Scratch Phase (per-player, untimed):**
     - Each player sees an interactive digital scratch card on their phone and rubs/drags across it (with an accessibility **"Tap to Scratch"** fallback button too) to reveal their assigned gift's **emoji + 1-word hint**. The giver's name remains strictly hidden.
     - Once scratched, the player enters the Trading Floor view immediately (no waiting for slower scratchers to start browsing).
  3. **Host-Controlled Trading Floor (no twitch timer):**
     - Each player sees their own scratched gift (`emoji + hint`), a **"I'm Happy / Ready"** toggle, and the list of other players showing each person's **name**, **status** (Scratching / Open to Trade / Ready), and (once that person has scratched) their currently held gift's **emoji + hint**.
     - **1-on-1 Swap Offers:**
       - A player who has scratched can tap another scratched player to send a **Swap Offer** (at most 1 active outgoing offer per player; sending a new one replaces the previous).
       - The recipient sees an incoming swap banner (*"Alex wants to swap their ☕ Warm for your 🍫 Sweet"*) with **Accept** / **Decline**.
       - **Valid Swap Invariant *(agent call: validated on Accept to prevent probing)*:** Swapping Player A (holding gift owned by $O_A$) and Player B (holding gift owned by $O_B$) is permitted **only if** $O_A \neq B$ and $O_B \neq A$. Validation runs on `respond_trade` (**Accept**) — not on `propose_trade` — so a player cannot silently probe who brought their gift by sending and immediately canceling offers. If an accepted swap violates the invariant, the server clears the pending offer and returns a neutral message (*"That swap can't be completed — try trading with someone else!"*) without disclosing which side owns which gift.
       - Accepting a swap executes atomically, exchanges the two players' held gifts, clears any other pending offers involving either player, and resets both players' Ready flag to false so they can decide if they're happy with the new gift.
  4. **Lock & Reveal (Host Action):**
     - The host sees live counts (*"16 / 20 scratched · 14 / 20 ready"*) and can tap **Lock & Reveal** whenever the room is ready (showing a confirmation prompt if some players haven't scratched or marked Ready yet).
     - All pending trade offers close, the room transitions to `revealed`, and every phone flips to reveal the final two-way handoff card (*"You receive from: X (emoji + hint)"* and *"Give your gift to: Y"*).

### 5.6 Mode 4: Circle Shuffle (Instant 1-Phone Mode)
- **Goal:** Zero-setup, zero-internet-after-load physical circle game for any group size (works for 6 to 100+ people).
- **Flow:**
  1. **Quick Setup (1 tap to start, sensible defaults):**
     - **Mystery Duration:** Quick (1–2 min), Standard (2–4 min, default), Long (4–6 min) — actual stop time is randomly chosen secretly within the range.
     - **Prompt Pace:** Calm (8s), Normal (5s, default), Chaotic (3.5s), or **Manual Tap** (host taps Next Prompt).
     - **Sound & Vibration:** Toggle (default on, synthesized with Web Audio API so zero external audio files are needed).
  2. **Live Round:**
     - Large, high-contrast prompt card readable from a distance, rotating through a curated shuffled deck (~25–30 inclusive prompts combining directional passes like *"Pass 2 to the left!"* and light social swaps like *"Swap with someone wearing glasses!"*).
     - Pulsing visual rhythm indicator that builds suspense without exposing remaining seconds.
     - Controls: Pause / Resume, Skip/Next Prompt, Stop Now.
  3. **Buzzer Finale:**
     - Distinct buzzer sound + vibration (where supported) + big **"STOP! Keep the gift in your hands!"** celebration screen.
     - Built-in rule reminder: *"Ended up holding your own gift? Swap with the person on your left!"*
     - **Play Another Round** button (reshuffles deck and picks a fresh secret duration).

---

## 6. Technical Architecture (Approach 1)

### 6.1 Stack & Portability
- **Framework:** Next.js (App Router), React, TypeScript, Tailwind CSS.
- **Portable runtime rules:**
  - All API routes use Web Standard `Request` / `Response` (`NextResponse.json`).
  - Zero imports from `@vercel/*` or platform-proprietary SDKs.
  - Configure `output: 'standalone'` compatibility (or env-togglable) so Docker/Railway/Render deployments work out of the box alongside Vercel/Netlify/Cloudflare.

### 6.2 Pluggable `RoomStore` & Concurrency
- Interface:
  - `get(code): Promise<RoomState | null>`
  - `create(code, state, ttlSeconds): Promise<boolean>` (fails if code already exists)
  - `mutate(code, ttlSeconds, updater: (room) => nextRoom): Promise<RoomState>` (atomic read-modify-write with optimistic version retry or short lock so concurrent joins/accepts never clobber each other)
  - `delete(code): Promise<void>`
- **Adapters (selected via environment variables):**
  1. **Redis HTTP REST Adapter** (active when `REDIS_REST_URL` and `REDIS_REST_TOKEN` are set — compatible with Upstash Redis REST API over plain HTTPS `fetch`, working identically on Vercel, Netlify, Cloudflare, Render, Railway, and Docker; sets `EX 86400` on every write for native 24h auto-deletion; uses a short lock key `SET lock:<code> <id> NX PX 3000` with retry + safe release or Lua CAS for atomic `mutate`).
  2. **In-Memory TTL Map Adapter** (default fallback when Redis env vars are unset — ideal for local development and single-instance Node/Docker deployments; stores expiry timestamp per room and cleans expired entries on access + periodic sweep).
- **TTL Configuration:** `ROOM_TTL_SECONDS` env var defaulting to `86400` (24 hours).

### 6.3 API Surface & Player-Sanitized Polling
- `POST /api/rooms` — Create room (returns `{ roomCode, playerId, playerSecret, hostPin, state }`).
- `POST /api/rooms/[code]/join` — Join room (returns `{ playerId, playerSecret, state }`).
- `POST /api/rooms/[code]/reclaim-host` — Verify 4-digit `{ pin }` (guarded by 5-attempt / 60s lockout), rotate host `playerSecret`, and return `{ playerId, playerSecret, hostPin, state }`.
- `GET /api/rooms/[code]?v=<version>` — Poll state (reads `x-player-secret` header). Returns `304` (or `{ unchanged: true }`) when `state.version === v`, otherwise returns the **sanitized view** specific to that `playerSecret`.
- `POST /api/rooms/[code]/action` — Unified authenticated action endpoint (reads `x-player-secret`) handling:
  - Lobby actions: `update_settings` (mode / hostIsPlaying), `update_hint`, `kick_player`, `start_game`, `play_again`.
  - Chain Spin: `spin`, `close_loop`, `host_spin_for_current`.
  - Mystery Box Pick: `pick_box`, `golden_swap` (keep or target player), `host_act_for_current`.
  - Scratch & Trade: `mark_scratched`, `set_ready`, `propose_trade`, `respond_trade` (accept/decline), `cancel_trade`, `host_reveal`.
- **Sanitization Guarantee:** Server-side `sanitizeRoomForPlayer(room, playerId)` strips all unrevealed `ownerId`/`ownerName` fields (and strips `hostPin` for non-hosts) before serialization so inspecting network traffic cannot spoil Mystery Box Pick, Scratch & Trade, or leak the Host PIN.
- **Polling cadence:** Client polls every **1.5–2 seconds** while tab is visible (pausing when `document.hidden` and refreshing immediately on `visibilitychange` or after any mutation).

---

## 7. What's Left to the Builder

- **Visual design system & polish:** Exact color palette, typography, playful festive aesthetics, and micro-animations (spinner wheel motion, box unwrap animation, scratch-card canvas interaction, confetti celebration).
- **Content libraries:** Exact list of ~25–30 inclusive Circle Shuffle prompts, ~24 curated gift emojis, and ~10–15 quick-tap 1-word hint chips.
- **Code structure & tooling:** Folder layout, QR rendering library choice (lightweight client-side QR SVG generator), Redis REST client (thin `fetch` helper vs lightweight HTTP client), and unit/integration test organization (especially thorough unit tests covering derangements, Chain Spin loop closure, Mystery Box Golden Swap invariants, Scratch & Trade swap validation, and payload sanitization).
- **Error & rate-limit ergonomics:** Friendly toast/inline error messages for expired/missing rooms, duplicate names, and network hiccups with automatic retry.
