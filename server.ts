import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  BLITZ_DURATION_MS,
  COUNTDOWN_SECONDS,
  MAX_ROOM_PLAYERS,
  PLAYER_COLORS,
  type ClientMessage,
  type GameType,
  type PlayerSummary,
  type RaceMode,
  type RoomPhase,
  type RoomSnapshot,
  type ServerMessage,
  type TelemetryPayload,
} from './src/shared/protocol.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface ConnectedClient {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
}

interface InternalRoom {
  code: string;
  gameType: GameType;
  phase: RoomPhase;
  mode: RaceMode;
  seed: number;
  hostId: string;
  countdownRemaining: number;
  countdownTimer: NodeJS.Timeout | null;
  raceStartAt: number | null;
  raceEndTimer: NodeJS.Timeout | null;
  winnerId: string | null;
  players: Map<string, PlayerSummary>;
  clients: Map<string, WebSocket>;
}

const rooms = new Map<string, InternalRoom>();
const clientMap = new Map<WebSocket, ConnectedClient>();

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Pilot';
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 16);
  return cleaned.length > 0 ? cleaned : 'Pilot';
}

function sanitizeNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function randomSeed(): number {
  return Math.floor(Math.random() * 2_000_000_000) + 1;
}

function sendJson(ws: WebSocket, message: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

function buildSnapshot(room: InternalRoom): RoomSnapshot {
  const raceElapsedMs =
    room.phase === 'racing' && room.raceStartAt !== null
      ? Math.max(0, Date.now() - room.raceStartAt)
      : room.phase === 'finished' && room.raceStartAt !== null
      ? room.mode === 'blitz'
        ? BLITZ_DURATION_MS
        : Math.max(0, Date.now() - room.raceStartAt)
      : 0;

  return {
    code: room.code,
    gameType: room.gameType,
    phase: room.phase,
    mode: room.mode,
    seed: room.seed,
    hostId: room.hostId,
    countdownRemaining: room.countdownRemaining,
    raceElapsedMs,
    raceDurationMs: room.mode === 'blitz' ? BLITZ_DURATION_MS : 0,
    winnerId: room.winnerId,
    players: Array.from(room.players.values()),
  };
}

function broadcastSnapshot(room: InternalRoom): void {
  const payload: ServerMessage = {
    type: 'room:snapshot',
    room: buildSnapshot(room),
  };
  const encoded = JSON.stringify(payload);
  for (const ws of room.clients.values()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(encoded);
    }
  }
}

function broadcastDelta(room: InternalRoom, playerId: string, state: TelemetryPayload): void {
  const encoded = JSON.stringify({
    type: 'player:delta',
    playerId,
    state,
  } satisfies ServerMessage);

  for (const [id, ws] of room.clients.entries()) {
    if (id !== playerId && ws.readyState === WebSocket.OPEN) {
      ws.send(encoded);
    }
  }
}

function clearRoomTimers(room: InternalRoom): void {
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = null;
  }
  if (room.raceEndTimer) {
    clearTimeout(room.raceEndTimer);
    room.raceEndTimer = null;
  }
}

function pickWinner(room: InternalRoom): string | null {
  const list = Array.from(room.players.values());
  if (list.length === 0) return null;

  if (room.mode === 'survival') {
    const alive = list.filter((p) => p.alive);
    if (alive.length === 1) return alive[0].id;
    list.sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      return b.distance - a.distance;
    });
    return list[0].id;
  }

  list.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.distance !== a.distance) return b.distance - a.distance;
    return a.crashes - b.crashes;
  });
  return list[0].id;
}

function finishRace(room: InternalRoom): void {
  if (room.phase !== 'racing') return;
  clearRoomTimers(room);
  room.phase = 'finished';
  room.winnerId = pickWinner(room);
  broadcastSnapshot(room);
}

function checkSurvivalCompletion(room: InternalRoom): void {
  if (room.phase !== 'racing' || room.mode !== 'survival') return;
  const list = Array.from(room.players.values());
  const aliveCount = list.filter((p) => p.alive).length;

  // In solo test inside a room finish at 0; with 2+ players finish when <= 1 remains
  if (list.length === 1 && aliveCount === 0) {
    finishRace(room);
  } else if (list.length >= 2 && aliveCount <= 1) {
    finishRace(room);
  }
}

function resetPlayersForLobby(room: InternalRoom): void {
  for (const player of room.players.values()) {
    player.alive = true;
    player.score = 0;
    player.distance = 0;
    player.bestMultiplier = 1;
    player.grazes = 0;
    player.crashes = 0;
    player.x = 0;
    player.y = 0.5;
    player.angle = 0;
    player.boosting = false;
    player.queueCount = 0;
    player.combo = 0;
    player.finishTimeMs = null;
    player.ready = player.id === room.hostId;
  }
}

function startCountdown(room: InternalRoom): void {
  clearRoomTimers(room);
  resetPlayersForLobby(room);
  room.seed = randomSeed();
  room.winnerId = null;
  room.raceStartAt = null;
  room.phase = 'countdown';
  room.countdownRemaining = COUNTDOWN_SECONDS;
  broadcastSnapshot(room);

  room.countdownTimer = setInterval(() => {
    room.countdownRemaining -= 1;
    if (room.countdownRemaining <= 0) {
      if (room.countdownTimer) {
        clearInterval(room.countdownTimer);
        room.countdownTimer = null;
      }
      room.phase = 'racing';
      room.raceStartAt = Date.now();
      for (const player of room.players.values()) {
        player.alive = true;
        player.ready = false;
      }
      if (room.mode === 'blitz') {
        room.raceEndTimer = setTimeout(() => {
          finishRace(room);
        }, BLITZ_DURATION_MS);
      }
      broadcastSnapshot(room);
    } else {
      broadcastSnapshot(room);
    }
  }, 1000);
}

function assignColor(room: InternalRoom): string {
  const used = new Set(Array.from(room.players.values()).map((p) => p.color));
  for (const color of PLAYER_COLORS) {
    if (!used.has(color)) return color;
  }
  return PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];
}

function removeClientFromRoom(client: ConnectedClient): void {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;

  room.players.delete(client.id);
  room.clients.delete(client.id);

  if (room.players.size === 0) {
    clearRoomTimers(room);
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === client.id) {
    const nextHost = room.players.values().next().value;
    if (nextHost) {
      room.hostId = nextHost.id;
      nextHost.isHost = true;
      nextHost.ready = true;
    }
  }

  if (room.phase === 'racing' && room.mode === 'survival') {
    checkSurvivalCompletion(room);
  }
  broadcastSnapshot(room);
}

function handleMessage(client: ConnectedClient, msg: ClientMessage): void {
  switch (msg.type) {
    case 'room:create': {
      removeClientFromRoom(client);
      const code = generateRoomCode();
      const mode: RaceMode = msg.mode === 'blitz' ? 'blitz' : 'survival';
      const gameType: GameType =
        msg.gameType === 'inbox' ? 'inbox' : msg.gameType === 'stack' ? 'stack' : 'drift';
      const player: PlayerSummary = {
        id: client.id,
        name: sanitizeName(msg.name),
        color: PLAYER_COLORS[0],
        isHost: true,
        ready: true,
        alive: true,
        score: 0,
        distance: 0,
        bestMultiplier: 1,
        grazes: 0,
        crashes: 0,
        x: 0,
        y: 0.5,
        angle: 0,
        boosting: false,
        queueCount: 0,
        combo: 0,
        finishTimeMs: null,
      };
      const room: InternalRoom = {
        code,
        gameType,
        phase: 'lobby',
        mode,
        seed: randomSeed(),
        hostId: client.id,
        countdownRemaining: COUNTDOWN_SECONDS,
        countdownTimer: null,
        raceStartAt: null,
        raceEndTimer: null,
        winnerId: null,
        players: new Map([[client.id, player]]),
        clients: new Map([[client.id, client.ws]]),
      };
      rooms.set(code, room);
      client.roomCode = code;
      broadcastSnapshot(room);
      return;
    }

    case 'room:join': {
      const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
      const room = rooms.get(code);
      if (!room) {
        sendJson(client.ws, {
          type: 'room:error',
          message: `Room "${code || '—'}" not found. Check the code or create a new room.`,
        });
        return;
      }
      if (room.players.size >= MAX_ROOM_PLAYERS) {
        sendJson(client.ws, {
          type: 'room:error',
          message: 'That room is full (6 players max).',
        });
        return;
      }

      removeClientFromRoom(client);
      const isLateJoin = room.phase === 'racing' || room.phase === 'countdown';
      const player: PlayerSummary = {
        id: client.id,
        name: sanitizeName(msg.name),
        color: assignColor(room),
        isHost: false,
        ready: true,
        alive: !isLateJoin || room.mode === 'blitz',
        score: 0,
        distance: 0,
        bestMultiplier: 1,
        grazes: 0,
        crashes: 0,
        x: 0,
        y: 0.5,
        angle: 0,
        boosting: false,
        queueCount: 0,
        combo: 0,
        finishTimeMs: null,
      };
      room.players.set(client.id, player);
      room.clients.set(client.id, client.ws);
      client.roomCode = code;
      broadcastSnapshot(room);
      return;
    }

    case 'room:leave': {
      removeClientFromRoom(client);
      sendJson(client.ws, { type: 'room:left' });
      return;
    }

    case 'room:mode': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.hostId !== client.id || room.phase === 'racing') return;
      room.mode = msg.mode === 'blitz' ? 'blitz' : 'survival';
      broadcastSnapshot(room);
      return;
    }

    case 'room:ready': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.phase !== 'lobby') return;
      const player = room.players.get(client.id);
      if (!player) return;
      player.ready = Boolean(msg.ready);
      broadcastSnapshot(room);
      return;
    }

    case 'room:start': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.hostId !== client.id) return;
      if (room.phase !== 'lobby' && room.phase !== 'finished') return;
      startCountdown(room);
      return;
    }

    case 'room:rematch': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.hostId !== client.id || room.phase !== 'finished') return;
      clearRoomTimers(room);
      room.phase = 'lobby';
      room.winnerId = null;
      resetPlayersForLobby(room);
      broadcastSnapshot(room);
      return;
    }

    case 'player:state': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.phase !== 'racing') return;
      const player = room.players.get(client.id);
      if (!player) return;

      const s = msg.state;
      const sanitized: TelemetryPayload = {
        x: sanitizeNumber(s?.x, 0, 10_000_000, player.x),
        y: sanitizeNumber(s?.y, -0.2, 1.2, player.y),
        angle: sanitizeNumber(s?.angle, -Math.PI, Math.PI, player.angle),
        score: Math.floor(sanitizeNumber(s?.score, 0, 50_000_000, player.score)),
        distance: Math.floor(sanitizeNumber(s?.distance, 0, 10_000_000, player.distance)),
        multiplier: Math.floor(sanitizeNumber(s?.multiplier, 1, 12, player.bestMultiplier)),
        grazes: Math.floor(sanitizeNumber(s?.grazes, 0, 100_000, player.grazes)),
        crashes: Math.floor(sanitizeNumber(s?.crashes, 0, 10_000, player.crashes)),
        boosting: Boolean(s?.boosting),
        alive: room.mode === 'blitz' ? true : Boolean(s?.alive),
        queueCount: Math.floor(sanitizeNumber(s?.queueCount, 0, 50, player.queueCount)),
        combo: Math.floor(sanitizeNumber(s?.combo, 0, 999, player.combo)),
      };

      player.x = sanitized.x;
      player.y = sanitized.y;
      player.angle = sanitized.angle;
      player.score = sanitized.score;
      player.distance = sanitized.distance;
      player.bestMultiplier = Math.max(player.bestMultiplier, sanitized.multiplier);
      player.grazes = sanitized.grazes;
      player.crashes = sanitized.crashes;
      player.boosting = sanitized.boosting;
      player.alive = sanitized.alive;
      player.queueCount = sanitized.queueCount ?? player.queueCount;
      player.combo = sanitized.combo ?? player.combo;

      broadcastDelta(room, client.id, sanitized);
      return;
    }

    case 'player:attack': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.phase !== 'racing' || (room.gameType !== 'inbox' && room.gameType !== 'stack')) return;
      const sender = room.players.get(client.id);
      if (!sender || !sender.alive) return;

      const amount = Math.floor(sanitizeNumber(msg.amount, 1, 3, 2));
      const opponents = Array.from(room.players.values()).filter(
        (p) => p.id !== client.id && p.alive
      );
      if (opponents.length === 0) return;

      // Target the leading alive opponent (highest score)
      opponents.sort((a, b) => b.score - a.score);
      const target = opponents[0];
      const targetWs = room.clients.get(target.id);
      if (targetWs) {
        sendJson(targetWs, {
          type: 'player:attacked',
          fromPlayerId: sender.id,
          fromName: sender.name,
          amount,
        });
      }
      return;
    }

    case 'player:crash': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.phase !== 'racing') return;
      const player = room.players.get(client.id);
      if (!player) return;

      player.score = Math.max(
        player.score,
        Math.floor(sanitizeNumber(msg.finalScore, 0, 50_000_000, player.score))
      );
      player.distance = Math.max(
        player.distance,
        Math.floor(sanitizeNumber(msg.finalDistance, 0, 10_000_000, player.distance))
      );
      player.grazes = Math.max(
        player.grazes,
        Math.floor(sanitizeNumber(msg.grazes, 0, 100_000, player.grazes))
      );
      player.bestMultiplier = Math.max(
        player.bestMultiplier,
        Math.floor(sanitizeNumber(msg.bestMultiplier, 1, 12, player.bestMultiplier))
      );
      player.crashes = Math.max(
        player.crashes,
        Math.floor(sanitizeNumber(msg.crashes, 0, 10_000, player.crashes))
      );

      if (room.mode === 'survival') {
        player.alive = false;
        player.finishTimeMs = room.raceStartAt ? Date.now() - room.raceStartAt : 0;
        checkSurvivalCompletion(room);
      }
      broadcastSnapshot(room);
      return;
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', activeRooms: rooms.size });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const client: ConnectedClient = {
      id: crypto.randomUUID().slice(0, 8),
      ws,
      roomCode: null,
    };
    clientMap.set(ws, client);
    sendJson(ws, { type: 'session:init', playerId: client.id });

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as ClientMessage;
        if (parsed && typeof parsed.type === 'string') {
          handleMessage(client, parsed);
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      removeClientFromRoom(client);
      clientMap.delete(ws);
    });

    ws.on('error', () => {
      removeClientFromRoom(client);
      clientMap.delete(ws);
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Deadline Drift server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
