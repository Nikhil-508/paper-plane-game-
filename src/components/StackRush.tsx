import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Users,
  RotateCcw,
  Volume2,
  VolumeX,
  LogOut,
  Trophy,
  Gamepad2,
  Star,
  Wind,
} from 'lucide-react';
import {
  StackRushCanvas,
  type StackCanvasHandle,
  type StackCanvasMode,
  type StackHudSnapshot,
} from './StackRushCanvas';
import { stackAudio } from '../game/stackAudio';
import type { IncomingAttackEvent } from '../hooks/useMultiplayer';
import type { PlayerSummary, RaceMode, RoomSnapshot } from '../shared/protocol';

const STACK_BEST_KEY = 'stack-rush-best';

type SoloScreen = 'title' | 'playing' | 'gameover';

interface SoloStackResult {
  score: number;
  height: number;
  maxCombo: number;
  perfects: number;
  isNewBest: boolean;
  mode: RaceMode;
}

const DEFAULT_HUD: StackHudSnapshot = {
  score: 0,
  height: 0,
  combo: 1,
  perfectStreak: 0,
  maxCombo: 1,
  lives: 3,
  maxLives: 3,
  timeLeftSec: 60,
  windLeftSec: 0,
  alive: true,
};

interface StackRushProps {
  muted: boolean;
  onToggleMute: () => void;
  onOpenGallery: () => void;
  pilotName: string;
  onPilotNameChange: (name: string) => void;
  joinCode: string;
  onJoinCodeChange: (code: string) => void;
  autoOpenMulti?: boolean;
  mp: {
    status: 'connecting' | 'connected' | 'disconnected';
    playerId: string | null;
    room: RoomSnapshot | null;
    error: string | null;
    peersRef: React.MutableRefObject<Map<string, PlayerSummary>>;
    onAttackRef: React.MutableRefObject<((event: IncomingAttackEvent) => void) | null>;
    createRoom: (name: string, mode: RaceMode, gameType?: 'drift' | 'inbox' | 'stack') => void;
    joinRoom: (code: string, name: string) => void;
    leaveRoom: () => void;
    startRace: () => void;
    returnToLobby: () => void;
    sendTelemetry: (state: {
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
    }) => void;
    sendAttack: (amount: number) => void;
    sendCrash: (payload: {
      finalScore: number;
      finalDistance: number;
      grazes: number;
      bestMultiplier: number;
      crashes: number;
    }) => void;
  };
  standings: PlayerSummary[];
}

export function StackRush({
  muted,
  onToggleMute,
  onOpenGallery,
  pilotName,
  onPilotNameChange,
  joinCode,
  onJoinCodeChange,
  autoOpenMulti = false,
  mp,
  standings,
}: StackRushProps) {
  const canvasRef = useRef<StackCanvasHandle | null>(null);
  const [soloScreen, setSoloScreen] = useState<SoloScreen>('title');
  const [soloMode, setSoloMode] = useState<RaceMode>('survival');
  const [createMode, setCreateMode] = useState<RaceMode>('survival');
  const [showMultiPanel, setShowMultiPanel] = useState(autoOpenMulti);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1_000_000) + 1);
  const [runNonce, setRunNonce] = useState(1);
  const [hud, setHud] = useState<StackHudSnapshot>(DEFAULT_HUD);
  const [soloResult, setSoloResult] = useState<SoloStackResult | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      return Number(window.localStorage.getItem(STACK_BEST_KEY)) || 0;
    } catch {
      return 0;
    }
  });

  const lastRoomPhaseRef = useRef<string>('none');
  const lastCountdownRef = useRef<number | null>(null);

  const isMultiRoom = mp.room?.gameType === 'stack';
  const activeMode: RaceMode = isMultiRoom && mp.room ? mp.room.mode : soloMode;
  const activeSeed = isMultiRoom && mp.room ? mp.room.seed : seed;
  const isHost = isMultiRoom && mp.room ? mp.room.hostId === mp.playerId : false;

  const canvasMode: StackCanvasMode = useMemo(() => {
    if (isMultiRoom && mp.room) {
      if (mp.room.phase === 'countdown') return 'countdown';
      if (mp.room.phase === 'racing') return 'playing';
      if (mp.room.phase === 'finished') return 'ended';
      return 'attract';
    }
    if (soloScreen === 'playing') return 'playing';
    if (soloScreen === 'gameover') return 'ended';
    return 'attract';
  }, [isMultiRoom, mp.room, soloScreen]);

  const isPlaying = canvasMode === 'playing';

  useEffect(() => {
    stackAudio.setMuted(muted);
  }, [muted]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((cur) => (cur === message ? null : cur));
    }, 2200);
  }, []);

  // Listen to multiplayer wind gust attacks
  useEffect(() => {
    if (!isMultiRoom) {
      mp.onAttackRef.current = null;
      return;
    }
    mp.onAttackRef.current = (event) => {
      canvasRef.current?.triggerWindGust(event.fromName);
    };
    return () => {
      mp.onAttackRef.current = null;
    };
  }, [isMultiRoom, mp]);

  // Synchronize room phase transitions
  useEffect(() => {
    if (!isMultiRoom || !mp.room) {
      lastRoomPhaseRef.current = 'none';
      lastCountdownRef.current = null;
      return;
    }
    const prev = lastRoomPhaseRef.current;
    const phase = mp.room.phase;
    lastRoomPhaseRef.current = phase;

    if (phase === 'countdown') {
      if (lastCountdownRef.current !== mp.room.countdownRemaining) {
        lastCountdownRef.current = mp.room.countdownRemaining;
        stackAudio.unlock();
        stackAudio.playCountdown(false);
      }
      if (prev !== 'countdown') {
        setHud(DEFAULT_HUD);
        setRunNonce((n) => n + 1);
      }
    }
    if (phase === 'racing' && prev !== 'racing') {
      stackAudio.unlock();
      stackAudio.playCountdown(true);
      setHud(DEFAULT_HUD);
      setRunNonce((n) => n + 1);
    }
  }, [isMultiRoom, mp.room]);

  const startSolo = useCallback(
    (mode: RaceMode = soloMode) => {
      stackAudio.unlock();
      setSoloMode(mode);
      setSoloResult(null);
      setHud(DEFAULT_HUD);
      setSeed(Math.floor(Math.random() * 1_000_000) + 1);
      setRunNonce((n) => n + 1);
      setSoloScreen('playing');
    },
    [soloMode]
  );

  const handleRunEnd = useCallback(
    (result: {
      score: number;
      height: number;
      maxCombo: number;
      perfects: number;
      misses: number;
    }) => {
      if (isMultiRoom) {
        mp.sendCrash({
          finalScore: result.score,
          finalDistance: result.height,
          grazes: result.perfects,
          bestMultiplier: result.maxCombo,
          crashes: result.misses,
        });
        return;
      }

      const isNewBest = result.score > bestScore;
      if (isNewBest) {
        setBestScore(result.score);
        try {
          window.localStorage.setItem(STACK_BEST_KEY, String(result.score));
        } catch {
          // Ignore storage errors
        }
      }
      setSoloResult({
        score: result.score,
        height: result.height,
        maxCombo: result.maxCombo,
        perfects: result.perfects,
        isNewBest,
        mode: soloMode,
      });
      setSoloScreen('gameover');
    },
    [isMultiRoom, mp, bestScore, soloMode]
  );

  const handleTelemetry = useCallback(
    (payload: {
      score: number;
      height: number;
      combo: number;
      multiplier: number;
      misses: number;
      boosting: boolean;
      alive: boolean;
    }) => {
      if (!isMultiRoom || mp.room?.phase !== 'racing') return;
      mp.sendTelemetry({
        x: payload.height,
        y: 0,
        angle: 0,
        score: payload.score,
        distance: payload.height,
        multiplier: payload.multiplier,
        grazes: payload.height,
        crashes: payload.misses,
        boosting: payload.boosting,
        alive: payload.alive,
        combo: payload.combo,
      });
    },
    [isMultiRoom, mp]
  );

  const handleCreateRoom = () => {
    stackAudio.unlock();
    mp.createRoom(pilotName.trim() || 'Player', createMode, 'stack');
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    stackAudio.unlock();
    if (!joinCode.trim()) return;
    mp.joinRoom(joinCode.trim().toUpperCase(), pilotName.trim() || 'Player');
  };

  const sortedFinishPlayers = useMemo(() => {
    if (!isMultiRoom || !mp.room) return [];
    return [...mp.room.players].sort((a, b) => {
      if (mp.room?.mode === 'survival' && a.alive !== b.alive) {
        return a.alive ? -1 : 1;
      }
      if (b.score !== a.score) return b.score - a.score;
      return b.distance - a.distance;
    });
  }, [isMultiRoom, mp.room]);

  const formatClock = (sec: number) => {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#e3d6c1] text-[#3a2717]">
      {/* Live 60fps Sunlit Café Espresso Tower Canvas */}
      <StackRushCanvas
        ref={canvasRef}
        mode={canvasMode}
        raceMode={activeMode}
        seed={activeSeed}
        runNonce={runNonce}
        isMultiplayer={Boolean(isMultiRoom)}
        onHudUpdate={setHud}
        onRunEnd={handleRunEnd}
        onSendAttack={mp.sendAttack}
        onToast={showToast}
        onTelemetry={handleTelemetry}
      />

      {/* Top Utility Controls on Title / End screens */}
      {!isPlaying && (
        <div className="fixed safe-top-right z-40 flex items-center gap-2 md:right-5 md:top-5">
          <button
            type="button"
            onClick={onOpenGallery}
            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-[#5c4028]/20 bg-[#fff9ee]/85 px-3 text-xs font-semibold text-[#3f2b19] shadow-sm backdrop-blur-md transition-colors hover:bg-[#fffaf2] whitespace-nowrap shrink-0"
          >
            <Gamepad2 className="h-3.5 w-3.5 text-[#9e5b3a]" aria-hidden="true" />
            <span>Games</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-[#5c4028]/20 bg-[#fff9ee]/85 text-[#3f2b19] shadow-sm backdrop-blur-md transition-colors hover:bg-[#fffaf2]"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      )}

      {/* ACTIVE GAMEPLAY HUD (faithful to Stack Rush Espresso Tower art!) */}
      {isPlaying && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between safe-pad-hud md:p-6">
          <div className="flex items-start justify-between gap-4">
            {/* Left: HEIGHT / SCORE / Golden Combo Pill / 3 Stars */}
            <div className="flex flex-col items-start">
              <div className="font-display text-xl font-bold tracking-tight text-[#fffaf0] tabular-nums sm:text-2xl [text-shadow:_0_2px_0_#5e3e22,_0_-1px_0_#5e3e22,_1px_0_0_#5e3e22,_-1px_0_0_#5e3e22]">
                HEIGHT: {hud.height}
              </div>
              <div className="font-display text-2xl font-bold tracking-tight text-[#fffaf0] tabular-nums sm:text-3xl [text-shadow:_0_2px_0_#5e3e22,_0_-1px_0_#5e3e22,_1px_0_0_#5e3e22,_-1px_0_0_#5e3e22]">
                SCORE: {hud.score.toLocaleString()}
              </div>

              {hud.combo > 1 && (
                <div className="mt-1.5 inline-flex items-center rounded-full border-2 border-[#6e4a23] bg-[#efc062] px-3 py-0.5 font-display text-xs font-bold text-[#3f250c] shadow-sm tabular-nums sm:text-sm">
                  {hud.combo}x Combo
                </div>
              )}

              {/* 3 Ceramic Lives Stars */}
              <div
                className="mt-1.5 flex items-center gap-1"
                aria-label={`${hud.lives} chances remaining`}
              >
                {Array.from({ length: hud.maxLives }).map((_, i) => (
                  <Star
                    key={i}
                    className={`h-5 w-5 drop-shadow-[0_1px_1px_rgba(68,42,18,0.5)] ${
                      i < hud.lives
                        ? 'fill-[#efc062] text-[#6e4a23]'
                        : 'fill-[#a0886b]/45 text-[#6e4a23]/55'
                    }`}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                ))}
              </div>
            </div>

            {/* Center: Wind Gust / Attack Alert Toast */}
            <div className="flex flex-col items-center">
              {(toast || hud.windLeftSec > 0) && (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#8c5a2b]/35 bg-[#fff8e8]/92 px-3.5 py-1.5 text-xs font-bold text-[#5c3615] shadow-md backdrop-blur-md">
                  <Wind className="h-3.5 w-3.5 text-[#c27328]" aria-hidden="true" />
                  <span>
                    {toast ?? `Wind gust · ${hud.windLeftSec.toFixed(1)}s`}
                  </span>
                </div>
              )}
            </div>

            {/* Right: TIME + Frosted Standings / Mute + Menu */}
            <div className="flex flex-col items-end gap-2">
              <div className="flex items-center gap-2">
                {activeMode === 'blitz' && (
                  <div className="font-display text-xl font-bold tracking-tight text-[#fffaf0] tabular-nums sm:text-2xl [text-shadow:_0_2px_0_#5e3e22,_0_-1px_0_#5e3e22,_1px_0_0_#5e3e22,_-1px_0_0_#5e3e22]">
                    TIME: {formatClock(hud.timeLeftSec)}
                  </div>
                )}

                <div className="pointer-events-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleMute}
                    aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                    className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-[#5c4028]/20 bg-[#fff9ee]/82 text-[#3f2b19] shadow-sm backdrop-blur-md transition-colors hover:bg-[#fffaf2]"
                  >
                    {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isMultiRoom) {
                        mp.leaveRoom();
                      } else {
                        setSoloScreen('title');
                      }
                    }}
                    aria-label="Leave game"
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-[#5c4028]/20 bg-[#fff9ee]/82 px-3 text-xs font-semibold text-[#3f2b19] shadow-sm backdrop-blur-md transition-colors hover:bg-[#fffaf2]"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Menu</span>
                  </button>
                </div>
              </div>

              {/* Frosted Player / Live Standings Card matching Sarah card in concept! */}
              {isMultiRoom && standings.length > 0 ? (
                <div className="w-48 rounded-2xl border border-[#8c7050]/25 bg-[#fff8ec]/88 p-2.5 shadow-md backdrop-blur-md">
                  <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-[#7c5d3f]">
                    <span>Live Towers</span>
                    <span className="tabular-nums">
                      {standings.filter((p) => p.alive).length}/{standings.length}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {standings.slice(0, 5).map((p, idx) => (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between gap-2 text-xs tabular-nums ${
                          !p.alive ? 'opacity-45 line-through' : ''
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="text-[#8a6d4f]">{idx + 1}.</span>
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: p.color }}
                          />
                          <span className="truncate font-semibold text-[#3a2717]">
                            {p.id === mp.playerId ? 'You' : p.name}
                          </span>
                        </div>
                        <span className="font-bold text-[#7c4d25]">{p.distance}m</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="hidden rounded-2xl border border-[#8c7050]/25 bg-[#fff8ec]/86 px-3.5 py-2 text-right shadow-sm backdrop-blur-md sm:block">
                  <div className="text-xs font-bold text-[#3f2b19]">
                    {pilotName.trim() || 'Café Builder'}
                  </div>
                  <div className="text-[10px] text-[#7c5d3f] tabular-nums">
                    Best {bestScore.toLocaleString()}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom hint */}
          <div className="text-center text-xs font-semibold text-[#fff9ee] [text-shadow:_0_1px_4px_rgba(45,28,12,0.85)]">
            Tap anywhere or press Space to drop
          </div>
        </div>
      )}

      {/* TITLE SCREEN OVER LIVE ESPRESSO TOWER */}
      {!isMultiRoom && soloScreen === 'title' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 safe-pad-hud">
          <div className="max-h-[calc(100dvh-28px)] w-full max-w-[520px] overflow-y-auto rounded-2xl border border-[#8a6a4a]/25 bg-[#fff9ef]/88 p-6 text-[#3a2717] shadow-[0_24px_60px_rgba(68,42,18,0.24)] backdrop-blur-xl sm:p-8">
            <div className="flex items-center justify-between text-xs font-semibold text-[#9e5b3a]">
              <span>Breakroom Arcade · Espresso Tower</span>
              {bestScore > 0 && (
                <span className="tabular-nums text-[#6d4f32]">
                  Best {bestScore.toLocaleString()}
                </span>
              )}
            </div>

            <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#2e1c0e] sm:text-4xl md:text-5xl">
              Stack Rush
            </h1>

            <p className="mt-2.5 text-sm leading-relaxed text-[#5c432c] sm:text-[15px]">
              Drop ceramic espresso mugs, wooden coasters, and café journals onto a swaying tower. Nail dead-center for golden <span className="font-semibold text-[#9e5b3a]">PERFECT!</span> combos — every 3-streak sends a wind gust in multiplayer!
            </p>

            {/* Mode Selector */}
            <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-xl border border-[#8a6a4a]/20 bg-[#efe5d5]/85 p-1">
              <button
                type="button"
                onClick={() => setSoloMode('survival')}
                className={`cursor-pointer rounded-lg px-3 py-2 text-left transition-colors ${
                  soloMode === 'survival'
                    ? 'bg-[#6b4426] text-[#fff9ef] shadow-sm'
                    : 'text-[#5c432c] hover:bg-white/60'
                }`}
              >
                <div className="text-xs font-bold">Classic Tower</div>
                <div
                  className={`text-[10px] ${
                    soloMode === 'survival' ? 'text-[#f2dfc4]' : 'text-[#7c5d3f]'
                  }`}
                >
                  Stack high with 3 chances
                </div>
              </button>
              <button
                type="button"
                onClick={() => setSoloMode('blitz')}
                className={`cursor-pointer rounded-lg px-3 py-2 text-left transition-colors ${
                  soloMode === 'blitz'
                    ? 'bg-[#6b4426] text-[#fff9ef] shadow-sm'
                    : 'text-[#5c432c] hover:bg-white/60'
                }`}
              >
                <div className="text-xs font-bold">60s Tower Blitz</div>
                <div
                  className={`text-[10px] ${
                    soloMode === 'blitz' ? 'text-[#f2dfc4]' : 'text-[#7c5d3f]'
                  }`}
                >
                  Top score before buzzer
                </div>
              </button>
            </div>

            {/* Primary Actions */}
            <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:gap-3">
              <button
                type="button"
                onClick={() => startSolo(soloMode)}
                className="inline-flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#9e5b3a] px-5 text-sm font-bold text-[#fffaf2] transition-colors hover:bg-[#84492c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9e5b3a]"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Play Solo</span>
              </button>

              <button
                type="button"
                onClick={() => setShowMultiPanel((v) => !v)}
                className={`inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border px-5 text-sm font-semibold transition-colors ${
                  showMultiPanel
                    ? 'border-[#7c5d3f] bg-[#e9d9c2] text-[#3a2410]'
                    : 'border-[#8a6a4a]/25 bg-white/75 text-[#3a2717] hover:bg-white'
                }`}
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>Multiplayer Room</span>
              </button>
            </div>

            {/* Expandable Multiplayer Controls */}
            {showMultiPanel && (
              <div className="mt-4 space-y-3 rounded-xl border border-[#8a6a4a]/20 bg-[#f4ebdc]/90 p-4">
                <div>
                  <label htmlFor="stack-player-name" className="block text-xs font-semibold text-[#5c4028]">
                    Player Name
                  </label>
                  <input
                    id="stack-player-name"
                    type="text"
                    maxLength={16}
                    value={pilotName}
                    onChange={(e) => onPilotNameChange(e.target.value)}
                    placeholder="Enter your name"
                    className="mt-1 h-10 w-full rounded-lg border border-[#c8b396] bg-white px-3 text-sm text-[#2e1c0e] placeholder:text-[#a48f74] focus:border-[#9e5b3a] focus:outline-none focus:ring-1 focus:ring-[#9e5b3a]"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#d6c5ad] bg-white p-1">
                      <button
                        type="button"
                        onClick={() => setCreateMode('survival')}
                        className={`cursor-pointer rounded-md py-1.5 text-[11px] font-semibold ${
                          createMode === 'survival'
                            ? 'bg-[#6b4426] text-white'
                            : 'text-[#6d5137] hover:bg-[#f4ebdc]'
                        }`}
                      >
                        Classic
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateMode('blitz')}
                        className={`cursor-pointer rounded-md py-1.5 text-[11px] font-semibold ${
                          createMode === 'blitz'
                            ? 'bg-[#6b4426] text-white'
                            : 'text-[#6d5137] hover:bg-[#f4ebdc]'
                        }`}
                      >
                        60s Blitz
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={mp.status !== 'connected'}
                      onClick={handleCreateRoom}
                      className="h-10 cursor-pointer rounded-lg bg-[#7f8d68] text-xs font-bold text-white transition-colors hover:bg-[#697754] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Create Room
                    </button>
                  </div>

                  <form onSubmit={handleJoinRoom} className="flex flex-col gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      value={joinCode}
                      onChange={(e) => onJoinCodeChange(e.target.value.toUpperCase())}
                      placeholder="ROOM CODE"
                      aria-label="Room code"
                      className="h-[34px] rounded-lg border border-[#c8b396] bg-white px-3 text-center font-display text-xs font-bold tracking-[0.18em] text-[#2e1c0e] placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-[#a48f74] focus:border-[#9e5b3a] focus:outline-none focus:ring-1 focus:ring-[#9e5b3a]"
                    />
                    <button
                      type="submit"
                      disabled={mp.status !== 'connected' || joinCode.trim().length < 3}
                      className="h-10 cursor-pointer rounded-lg bg-[#9e5b3a] text-xs font-bold text-white transition-colors hover:bg-[#84492c] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      Join Room
                    </button>
                  </form>
                </div>

                {mp.error && (
                  <p className="text-xs font-medium text-rose-700" role="alert">
                    {mp.error}
                  </p>
                )}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-[#8a6a4a]/15 pt-3 text-[11px] text-[#7c5d3f]">
              <span>Space / Click / Tap: Drop piece</span>
              <span aria-hidden="true">·</span>
              <span>3× Perfects: Wind gust attack</span>
            </div>
          </div>
        </div>
      )}

      {/* MULTIPLAYER COUNTDOWN */}
      {isMultiRoom && mp.room?.phase === 'countdown' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-center">
          <div className="font-display text-8xl font-bold text-[#fffaf0] [text-shadow:_0_4px_0_#5e3e22,_0_8px_28px_rgba(68,42,18,0.45)] tabular-nums md:text-9xl">
            {mp.room.countdownRemaining}
          </div>
          <p className="mt-2 rounded-lg bg-[#fff9ee]/85 px-4 py-1.5 text-sm font-semibold text-[#4a3019] backdrop-blur-md">
            Get ready to stack!
          </p>
        </div>
      )}

      {/* SOLO GAME OVER */}
      {!isMultiRoom && soloScreen === 'gameover' && soloResult && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 safe-pad-hud">
          <div className="w-full max-w-md rounded-2xl border border-[#8a6a4a]/25 bg-[#fff9ef]/92 p-6 text-center text-[#3a2717] shadow-2xl backdrop-blur-xl sm:p-7">
            <div className="text-xs font-semibold text-[#9e5b3a]">
              {soloResult.isNewBest
                ? 'New Personal Best'
                : soloResult.mode === 'blitz'
                ? '60s Tower Blitz Complete'
                : 'Tower Complete'}
            </div>
            <div className="mt-1.5 font-display text-5xl font-bold tracking-tight text-[#2e1c0e] tabular-nums">
              {soloResult.score.toLocaleString()}
            </div>

            <div className="mt-6 grid grid-cols-3 divide-x divide-[#8a6a4a]/15 rounded-xl border border-[#8a6a4a]/15 bg-[#f2e8d8]/80 py-3.5 tabular-nums">
              <div>
                <div className="text-[11px] text-[#7c5d3f]">Height</div>
                <div className="mt-0.5 font-display text-lg font-bold text-[#2e1c0e]">
                  {soloResult.height}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#7c5d3f]">Perfects</div>
                <div className="mt-0.5 font-display text-lg font-bold text-[#9e5b3a]">
                  {soloResult.perfects}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#7c5d3f]">Peak Combo</div>
                <div className="mt-0.5 font-display text-lg font-bold text-[#6f7e58]">
                  ×{soloResult.maxCombo}
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => startSolo(soloResult.mode)}
                className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#9e5b3a] px-5 text-sm font-bold text-white transition-colors hover:bg-[#84492c]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={() => setSoloScreen('title')}
                className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-[#8a6a4a]/25 bg-white px-5 text-sm font-semibold text-[#3a2717] transition-colors hover:bg-[#f7efe2]"
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MULTIPLAYER PODIUM */}
      {isMultiRoom && mp.room?.phase === 'finished' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 safe-pad-hud">
          <div className="max-h-[calc(100dvh-24px)] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#8a6a4a]/25 bg-[#fff9ef]/94 p-6 text-[#3a2717] shadow-2xl backdrop-blur-xl sm:p-7">
            <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#9e5b3a]">
              <Trophy className="h-4 w-4" aria-hidden="true" />
              <span>
                {mp.room.mode === 'survival' ? 'Classic Tower Results' : '60s Tower Blitz Results'}
              </span>
            </div>

            {sortedFinishPlayers[0] && (
              <h2 className="mt-2 text-center font-display text-3xl font-bold text-[#2e1c0e]">
                {sortedFinishPlayers[0].id === mp.playerId
                  ? 'You built the highest!'
                  : `${sortedFinishPlayers[0].name} wins`}
              </h2>
            )}

            <div className="mt-6 divide-y divide-[#8a6a4a]/10 overflow-hidden rounded-xl border border-[#8a6a4a]/15 bg-[#f7efe2]/80">
              {sortedFinishPlayers.map((player, index) => (
                <div
                  key={player.id}
                  className={`flex items-center justify-between px-4 py-3 text-sm tabular-nums ${
                    index === 0 ? 'bg-[#efc062]/28' : ''
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-5 font-display font-bold text-[#8a6a4a]">
                      #{index + 1}
                    </span>
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: player.color }}
                    />
                    <span className="truncate font-semibold text-[#2e1c0e]">
                      {player.name}
                      {player.id === mp.playerId ? ' (you)' : ''}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 text-xs text-[#6d5137]">
                    <span>H:{player.distance}</span>
                    <span className="font-display text-sm font-bold text-[#2e1c0e]">
                      {player.score.toLocaleString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 flex items-center gap-3">
              {isHost ? (
                <button
                  type="button"
                  onClick={mp.startRace}
                  className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#9e5b3a] px-5 text-sm font-bold text-white transition-colors hover:bg-[#84492c]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Play Again</span>
                </button>
              ) : (
                <div className="flex h-11 flex-1 items-center justify-center rounded-xl border border-[#8a6a4a]/15 bg-[#f2e8d8] text-xs font-medium text-[#6d5137]">
                  Waiting for host to start rematch
                </div>
              )}

              {isHost && (
                <button
                  type="button"
                  onClick={mp.returnToLobby}
                  className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-[#8a6a4a]/25 bg-white px-4 text-sm font-medium text-[#3a2717] hover:bg-[#f7efe2]"
                >
                  Lobby
                </button>
              )}

              <button
                type="button"
                onClick={mp.leaveRoom}
                className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-[#8a6a4a]/25 bg-white px-4 text-sm font-medium text-[#3a2717] hover:bg-[#f7efe2]"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
