# Gift Exchange

A zero-prop, mobile-first web app for running fair in-person community gift exchanges. No accounts, no numbered gift tags, and no paper slips — guests scan a QR code or enter a 4-character room code (or launch Circle Shuffle directly on a single phone).

## Game Modes

1. **Chain Spin** (3–60 active players): Turn-by-turn live SVG roulette wheel forming one unbroken gift loop so nobody receives their own gift. Includes a 2-tap Host Rescue action.
2. **Mystery Box Pick** (3–60 active players): Players pick anonymous mystery boxes labeled with an emoji and 1-word hint (`ownerId` stays hidden on the server until unwrapped), finishing with the Last-Player **Golden Swap**.
3. **Scratch & Trade** (4–60 active players): Each player scratches a flat zine-style digital card (with an accessible **Tap to Scratch** button) to see their assigned gift hint, trades 1-on-1 at their own pace on the Trading Floor (validated server-side on Accept to prevent gift-owner probing), and finishes with a synchronized host **Lock & Reveal**.
4. **Circle Shuffle** (`/circle-shuffle`, standalone 1-phone mode): Zero-room, zero-API party circle game with randomized prompts, mystery duration presets, Web Audio buzzer/ticks, and vibration support.

Every multiplayer mode ends with a two-way **Handoff Card** showing who you receive a gift from and who you give your gift to, plus **Play Again (Same Room)** to return everyone to the lobby without rescanning the QR code.

---

## Local Development

### Prerequisites

- **Node.js 22+** and **npm**

### Setup & Commands

```bash
npm install
cp .env.example .env.local # optional — in-memory TTL store works out of the box
npm run dev
```

Open `http://localhost:3000`.

### Available Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production app (emits `.next/standalone` by default) |
| `npm run start` | Start standard Next.js server (when built with `NEXT_OUTPUT=default`) |
| `npm test` | Run Vitest unit & component test suite |
| `npm run typecheck` | Run TypeScript type check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint (`eslint .`) |

---

## Environment Variables

Defined in [`.env.example`](.env.example), [`next.config.ts`](next.config.ts), and [`src/lib/store/index.ts`](src/lib/store/index.ts):

| Variable | Default | Description |
|---|---|---|
| `REDIS_REST_URL` | *(empty)* | Upstash-compatible Redis HTTP REST endpoint URL. When set together with `REDIS_REST_TOKEN`, rooms are persisted in Redis with native TTL and Lua-released distributed locks (`RedisRoomStore`). When either is unset, the app uses the built-in `MemoryRoomStore`. |
| `REDIS_REST_TOKEN` | *(empty)* | Bearer token for `REDIS_REST_URL`. |
| `ROOM_TTL_SECONDS` | `86400` | Positive integer room expiration TTL in seconds (default 24 hours, refreshed on room mutations). |
| `NEXT_OUTPUT` | `standalone` | Controls `output` in `next.config.ts`. Defaults to `'standalone'`; set `NEXT_OUTPUT=default` to produce standard `.next` server output for platform adapters that expect it. |

---

## Architecture & Portability

- **Portable Next.js App Router:** Standard Web `Request` / `Response` (`NextResponse.json`) API route handlers under `src/app/api/rooms/**`, with **zero `@vercel/*` runtime dependencies**.
- **Anti-Spoiler Server Filtering:** `sanitizeRoomForPlayer` strips player secrets, lobby hints, non-host `hostPin`, unopened Mystery Box owners, and unrevealed Scratch & Trade owners before sending state.
- **Version-Checked Polling:** `GET /api/rooms/[code]?v=<version>` returns `304 Not Modified` when unchanged, and the client pauses polling while `document.hidden` is true and refreshes immediately on `visibilitychange`.
- **No Persistent Disk Required:** All state is ephemeral and auto-expiring via Redis TTL or in-memory TTL cleanup.

---

## Deployment Guides

> **Important for serverless hosts:** Stateless/multi-instance platforms (Vercel, Netlify, Cloudflare) do not share in-memory state across requests or isolates. Set `REDIS_REST_URL` and `REDIS_REST_TOKEN` (for example, any Upstash-compatible Redis REST database) on all serverless deployments.

### 1. Vercel

1. Create an Upstash Redis database and copy its REST URL and token.
2. Import the repository into Vercel (or run `npx vercel`).
3. Configure environment variables:
   - `REDIS_REST_URL` = your Redis REST URL
   - `REDIS_REST_TOKEN` = your Redis REST token
   - `ROOM_TTL_SECONDS` = `86400` (optional)
   - `NEXT_OUTPUT` = `default` (recommended for Vercel's managed Next.js build pipeline)
4. Deploy with the default build command (`npm run build`).

### 2. Netlify

1. Connect the repository in Netlify (Next.js Runtime / `@netlify/plugin-nextjs`).
2. Set build command to `npm run build`.
3. Add environment variables in Site Configuration:
   - `REDIS_REST_URL`
   - `REDIS_REST_TOKEN`
   - `ROOM_TTL_SECONDS` = `86400` (optional)
   - `NEXT_OUTPUT` = `default`
4. Trigger a deploy.

### 3. Cloudflare (Workers / Pages via OpenNext)

The API route handlers use Node's `node:crypto` module (`randomInt`, `randomUUID`, `timingSafeEqual`). When deploying to Cloudflare using OpenNext (`@opennextjs/cloudflare`):

1. Enable Node.js compatibility (`compatibility_flags = ["nodejs_compat"]`) in your `wrangler.toml` / `wrangler.jsonc`.
2. Set `NEXT_OUTPUT=default` during the OpenNext build (`NEXT_OUTPUT=default npx opennextjs-cloudflare build`).
3. Configure secrets/variables on the Worker/Pages project:
   - `REDIS_REST_URL`
   - `REDIS_REST_TOKEN`
   - `ROOM_TTL_SECONDS` = `86400` (optional)

### 4. Railway / Render

You can deploy either via the included [`Dockerfile`](Dockerfile) or as a Node service:

- **Option A — Dockerfile (recommended):**
  - Point Railway or Render at [`Dockerfile`](Dockerfile). It builds with `NEXT_OUTPUT=standalone` and runs `node server.js` on port `3000`.
  - For a single instance, the built-in in-memory TTL store works with zero external database; for multi-instance scaling or persistence across redeploys, set `REDIS_REST_URL` and `REDIS_REST_TOKEN`.
- **Option B — Native Node Build:**
  - Build command: `npm ci && NEXT_OUTPUT=default npm run build`
  - Start command: `npm run start`
  - Set `REDIS_REST_URL` and `REDIS_REST_TOKEN` if running multiple replicas or if you want rooms to survive restarts.

### 5. Docker Standalone

The repository includes a multi-stage [`Dockerfile`](Dockerfile) configured for Next.js `output: 'standalone'` on `node:22-alpine`:

```bash
# Build image
docker build -t gift-exchange .

# Run with built-in in-memory TTL store (single container)
docker run --rm -p 3000:3000 gift-exchange

# Or run backed by Upstash-compatible Redis REST
docker run --rm -p 3000:3000 \
  -e REDIS_REST_URL="https://your-redis-rest-endpoint" \
  -e REDIS_REST_TOKEN="your-redis-rest-token" \
  -e ROOM_TTL_SECONDS="86400" \
  gift-exchange
```

Open `http://localhost:3000`.
