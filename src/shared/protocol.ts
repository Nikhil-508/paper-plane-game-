export type GameType = 'drift' | 'inbox' | 'stack';
export type RaceMode = 'survival' | 'blitz';
export type RoomPhase = 'lobby' | 'countdown' | 'racing' | 'finished';

export const MAX_ROOM_PLAYERS = 6;
export const BLITZ_DURATION_MS = 60_000;
export const COUNTDOWN_SECONDS = 3;

export const PLAYER_COLORS = [
  '#F59E0B', // amber
  '#38BDF8', // sky
  '#34D399', // emerald
  '#FB7185', // rose
  '#A78BFA', // violet
  '#FACC15', // gold
] as const;

export interface PlayerSummary {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  ready: boolean;
  alive: boolean;
  score: number;
  distance: number;
  bestMultiplier: number;
  grazes: number;
  crashes: number;
  x: number;
  y: number;
  angle: number;
  boosting: boolean;
  queueCount: number;
  combo: number;
  finishTimeMs: number | null;
}

export interface RoomSnapshot {
  code: string;
  gameType: GameType;
  phase: RoomPhase;
  mode: RaceMode;
  seed: number;
  hostId: string;
  countdownRemaining: number;
  raceElapsedMs: number;
  raceDurationMs: number;
  winnerId: string | null;
  players: PlayerSummary[];
}

export interface TelemetryPayload {
  x: number;
  y: number;
  angle: number;
  score: number;
  distance: number;
  multiplier: number;
  grazes: number;
  crashes: number;
  boosting: boolean;
  alive: boolean;
  queueCount?: number;
  combo?: number;
}

export type ClientMessage =
  | { type: 'room:create'; name: string; mode: RaceMode; gameType?: GameType }
  | { type: 'room:join'; code: string; name: string }
  | { type: 'room:leave' }
  | { type: 'room:mode'; mode: RaceMode }
  | { type: 'room:ready'; ready: boolean }
  | { type: 'room:start' }
  | { type: 'room:rematch' }
  | { type: 'player:state'; state: TelemetryPayload }
  | { type: 'player:attack'; amount: number }
  | { type: 'player:crash'; finalScore: number; finalDistance: number; grazes: number; bestMultiplier: number; crashes: number };

export type ServerMessage =
  | { type: 'session:init'; playerId: string }
  | { type: 'room:snapshot'; room: RoomSnapshot }
  | { type: 'room:left' }
  | { type: 'room:error'; message: string }
  | { type: 'player:delta'; playerId: string; state: TelemetryPayload }
  | { type: 'player:attacked'; fromPlayerId: string; fromName: string; amount: number };
