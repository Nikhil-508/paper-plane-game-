# Deadline Drift

A fast, tactile break-time browser game where you glide an origami paper plane through a dusk skyline of frosted-glass towers and concrete beams. Play solo to beat your personal best, or race up to 6 coworkers live in a synchronized multiplayer room.

---

## How to Play

Thread your plane through narrowing tower gaps and around floating cantilever beams as flight speed climbs.

### Controls

| Action | Keyboard | Mouse / Touch |
| --- | --- | --- |
| **Climb** | Hold `Space`, `W`, or `↑` | Hold Left-Click or Touch |
| **Dive** | Release key | Release button / finger |
| **Focus Slow-Mo** | Hold `Shift` (when charged) | Right-Click or hold the **Focus** bar |

### Scoring & Mechanics

- **Close-Call Grazes:** Pass tightly near a glass pillar or concrete beam edge to trigger golden wing sparks, boost your **Multiplier** (up to `×8`), and charge **Focus Slow-Mo**.
- **Amber Draft Rings:** Fly through glowing rings for bonus points, a multiplier refresh, and extra Focus energy.
- **Focus Slow-Mo:** Slows time to keep tricky late-game gaps manageable once your Focus bar has charge.
- **Personal Best:** Solo high scores and pilot names are saved locally in your browser (`localStorage`).

---

## Multiplayer Mode

Up to **6 players** can race simultaneously on the exact same seeded skyline with live color-coded ghost planes, edge-of-screen distance indicators, and real-time standings.

### Race Formats

- **Last Plane Flying (Survival):** One crash eliminates you and smoothly switches your camera to spectate surviving teammates. The last pilot flying wins.
- **60s Score Blitz:** Clipping a beam triggers a brief respawn penalty and resets your multiplier so everyone keeps flying until the clock hits `00:00`. Highest score wins.

### How to Host & Join a Room

1. Open the app on a **shared/published URL** so every player connects to the same server.
2. Click **Multiplayer Room**, enter your pilot name, choose **Survival** or **60s Blitz**, and click **Create Room**.
3. Share the **5-character room code** or click **Copy link** to send an invite URL (`?room=CODE`).
4. Other players enter their name, paste the code, and click **Join Room**.
5. Once everyone is listed in the lobby, the host clicks **Start Race** to launch a synchronized `3–2–1` countdown.

> **Note:** Active multiplayer rooms are held in server memory. They clear automatically when everyone leaves or if the server restarts / scales down while idle.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Canvas 2D (HiDPI scaled), Web Audio API (procedural sound effects)
- **Backend / Realtime:** Node.js, Express, `ws` WebSocket server (room management, seeded world generation, live ghost state relay)

---

## Running Locally

Requires **Node.js 22+**.

```bash
# 1. Install dependencies
npm install

# 2. Start the dev server (Express + Vite + WebSocket on port 3000)
npm run dev
```

Open `http://localhost:3000` in your browser (or two tabs to test multiplayer locally).

### Scripts

- `npm run dev` — Starts the Express + Vite + WebSocket server via `tsx`
- `npm run build` — Builds the frontend bundle into `dist/`
- `npm start` — Starts `node server.ts` for production serving
- `npm run lint` — Runs TypeScript type checking (`tsc --noEmit`)

### Endpoints

- `GET /api/health` — Returns server status and active room count
- `WS /ws` — Real-time multiplayer WebSocket channel
