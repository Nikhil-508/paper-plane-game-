import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientMessage,
  GameType,
  PlayerSummary,
  RaceMode,
  RoomSnapshot,
  ServerMessage,
  TelemetryPayload,
} from '../shared/protocol';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export interface IncomingAttackEvent {
  fromPlayerId: string;
  fromName: string;
  amount: number;
}

interface UseMultiplayerResult {
  status: ConnectionStatus;
  playerId: string | null;
  room: RoomSnapshot | null;
  error: string | null;
  peersRef: React.MutableRefObject<Map<string, PlayerSummary>>;
  onAttackRef: React.MutableRefObject<((event: IncomingAttackEvent) => void) | null>;
  clearError: () => void;
  createRoom: (name: string, mode: RaceMode, gameType?: GameType) => void;
  joinRoom: (code: string, name: string) => void;
  leaveRoom: () => void;
  setMode: (mode: RaceMode) => void;
  setReady: (ready: boolean) => void;
  startRace: () => void;
  returnToLobby: () => void;
  sendTelemetry: (state: TelemetryPayload) => void;
  sendAttack: (amount: number) => void;
  sendCrash: (payload: {
    finalScore: number;
    finalDistance: number;
    grazes: number;
    bestMultiplier: number;
    crashes: number;
  }) => void;
}

export function useMultiplayer(): UseMultiplayerResult {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const intentionalCloseRef = useRef(false);
  const peersRef = useRef<Map<string, PlayerSummary>>(new Map());
  const onAttackRef = useRef<((event: IncomingAttackEvent) => void) | null>(null);
  const selfIdRef = useRef<string | null>(null);
  const lastTelemetrySentRef = useRef(0);

  const send = useCallback((message: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }, []);

  useEffect(() => {
    intentionalCloseRef.current = false;

    const connect = () => {
      if (intentionalCloseRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const url = `${protocol}://${window.location.host}/ws`;
      setStatus('connecting');

      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.addEventListener('open', () => {
        setStatus('connected');
      });

      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(event.data as string) as ServerMessage;
          switch (msg.type) {
            case 'session:init':
              selfIdRef.current = msg.playerId;
              setPlayerId(msg.playerId);
              break;
            case 'room:snapshot': {
              setRoom(msg.room);
              setError(null);
              const nextPeers = new Map<string, PlayerSummary>();
              for (const p of msg.room.players) {
                nextPeers.set(p.id, p);
              }
              peersRef.current = nextPeers;
              break;
            }
            case 'room:left':
              setRoom(null);
              peersRef.current = new Map();
              break;
            case 'room:error':
              setError(msg.message);
              break;
            case 'player:delta': {
              const existing = peersRef.current.get(msg.playerId);
              if (existing) {
                peersRef.current.set(msg.playerId, {
                  ...existing,
                  x: msg.state.x,
                  y: msg.state.y,
                  angle: msg.state.angle,
                  score: msg.state.score,
                  distance: msg.state.distance,
                  bestMultiplier: Math.max(existing.bestMultiplier, msg.state.multiplier),
                  grazes: msg.state.grazes,
                  crashes: msg.state.crashes,
                  boosting: msg.state.boosting,
                  alive: msg.state.alive,
                  queueCount: msg.state.queueCount ?? existing.queueCount,
                  combo: msg.state.combo ?? existing.combo,
                });
              }
              break;
            }
            case 'player:attacked': {
              onAttackRef.current?.({
                fromPlayerId: msg.fromPlayerId,
                fromName: msg.fromName,
                amount: msg.amount,
              });
              break;
            }
          }
        } catch {
          // Ignore malformed server packets
        }
      });

      ws.addEventListener('close', () => {
        if (intentionalCloseRef.current) return;
        setStatus('disconnected');
        reconnectTimerRef.current = window.setTimeout(connect, 2000);
      });

      ws.addEventListener('error', () => {
        ws.close();
      });
    };

    connect();

    return () => {
      intentionalCloseRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, []);

  const createRoom = useCallback(
    (name: string, mode: RaceMode, gameType: GameType = 'drift') => {
      setError(null);
      send({ type: 'room:create', name, mode, gameType });
    },
    [send]
  );

  const joinRoom = useCallback(
    (code: string, name: string) => {
      setError(null);
      send({ type: 'room:join', code, name });
    },
    [send]
  );

  const leaveRoom = useCallback(() => {
    setError(null);
    send({ type: 'room:leave' });
    setRoom(null);
    peersRef.current = new Map();
  }, [send]);

  const setMode = useCallback((mode: RaceMode) => send({ type: 'room:mode', mode }), [send]);
  const setReady = useCallback((ready: boolean) => send({ type: 'room:ready', ready }), [send]);
  const startRace = useCallback(() => send({ type: 'room:start' }), [send]);
  const returnToLobby = useCallback(() => send({ type: 'room:rematch' }), [send]);

  const sendTelemetry = useCallback(
    (state: TelemetryPayload) => {
      const now = performance.now();
      if (now - lastTelemetrySentRef.current < 45) return;
      lastTelemetrySentRef.current = now;
      send({ type: 'player:state', state });
    },
    [send]
  );

  const sendAttack = useCallback(
    (amount: number) => {
      send({ type: 'player:attack', amount });
    },
    [send]
  );

  const sendCrash = useCallback(
    (payload: {
      finalScore: number;
      finalDistance: number;
      grazes: number;
      bestMultiplier: number;
      crashes: number;
    }) => {
      send({ type: 'player:crash', ...payload });
    },
    [send]
  );

  return {
    status,
    playerId,
    room,
    error,
    peersRef,
    onAttackRef,
    clearError: () => setError(null),
    createRoom,
    joinRoom,
    leaveRoom,
    setMode,
    setReady,
    startRace,
    returnToLobby,
    sendTelemetry,
    sendAttack,
    sendCrash,
  };
}
