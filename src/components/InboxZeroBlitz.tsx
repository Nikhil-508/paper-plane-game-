import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Flame,
  Check,
  Trash2,
  Snowflake,
  Play,
  Users,
  RotateCcw,
  Volume2,
  VolumeX,
  LogOut,
  Trophy,
  Gamepad2,
  Send,
  Heart,
} from 'lucide-react';
import {
  InboxConveyorCanvas,
  type InboxCanvasHandle,
  type InboxCanvasMode,
  type InboxHudSnapshot,
} from './InboxConveyorCanvas';
import { inboxAudio } from '../game/inboxAudio';
import type { IncomingAttackEvent } from '../hooks/useMultiplayer';
import type { PlayerSummary, RaceMode, RoomSnapshot } from '../shared/protocol';

const INBOX_BEST_KEY = 'inbox-zero-blitz-best';

type SoloInboxScreen = 'title' | 'playing' | 'gameover';

interface SoloInboxResult {
  score: number;
  sorted: number;
  accuracy: number;
  maxStreak: number;
  isNewBest: boolean;
  mode: RaceMode;
}

const DEFAULT_HUD: InboxHudSnapshot = {
  score: 0,
  combo: 1,
  streak: 0,
  maxStreak: 0,
  streakCharge: 35,
  sorted: 0,
  mistakes: 0,
  lives: 3,
  maxLives: 3,
  timeLeftSec: 60,
  freezeLeftSec: 0,
  queueCount: 3,
  alive: true,
};

interface InboxZeroBlitzProps {
  muted: boolean;
  onToggleMute: () => void;
  onSwitchGame: () => void;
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
    createRoom: (name: string, mode: RaceMode, gameType?: 'drift' | 'inbox') => void;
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

export function InboxZeroBlitz({
  muted,
  onToggleMute,
  onSwitchGame,
  pilotName,
  onPilotNameChange,
  joinCode,
  onJoinCodeChange,
  autoOpenMulti = false,
  mp,
  standings,
}: InboxZeroBlitzProps) {
  const canvasHandleRef = useRef<InboxCanvasHandle | null>(null);
  const [soloScreen, setSoloScreen] = useState<SoloInboxScreen>('title');
  const [soloMode, setSoloMode] = useState<RaceMode>('blitz');
  const [createMode, setCreateMode] = useState<RaceMode>('blitz');
  const [showMultiPanel, setShowMultiPanel] = useState(autoOpenMulti);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1_000_000) + 1);
  const [runNonce, setRunNonce] = useState(1);
  const [hud, setHud] = useState<InboxHudSnapshot>(DEFAULT_HUD);
  const [soloResult, setSoloResult] = useState<SoloInboxResult | null>(null);
  const [attackToast, setAttackToast] = useState<string | null>(null);
  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      return Number(window.localStorage.getItem(INBOX_BEST_KEY)) || 0;
    } catch {
      return 0;
    }
  });

  const lastRoomPhaseRef = useRef<string>('none');
  const lastCountdownRef = useRef<number | null>(null);

  const isMultiRoom = mp.room?.gameType === 'inbox';
  const activeMode: RaceMode = isMultiRoom && mp.room ? mp.room.mode : soloMode;
  const activeSeed = isMultiRoom && mp.room ? mp.room.seed : seed;
  const isHost = isMultiRoom && mp.room ? mp.room.hostId === mp.playerId : false;

  const canvasMode: InboxCanvasMode = useMemo(() => {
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
    inboxAudio.setMuted(muted);
  }, [muted]);

  const flashToast = useCallback((message: string) => {
    setAttackToast(message);
    window.setTimeout(() => {
      setAttackToast((cur) => (cur === message ? null : cur));
    }, 2200);
  }, []);

  // Route incoming multiplayer CC Bombs onto the player's conveyor belt
  useEffect(() => {
    if (!isMultiRoom) {
      mp.onAttackRef.current = null;
      return;
    }
    mp.onAttackRef.current = (event) => {
      canvasHandleRef.current?.injectCcBomb(event.fromName, event.amount);
    };
    return () => {
      mp.onAttackRef.current = null;
    };
  }, [isMultiRoom, mp]);

  // Synchronize multiplayer room phase transitions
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
        inboxAudio.unlock();
        inboxAudio.playCountdown(false);
      }
      if (prev !== 'countdown') {
        setHud(DEFAULT_HUD);
        setRunNonce((n) => n + 1);
      }
    }
    if (phase === 'racing' && prev !== 'racing') {
      inboxAudio.unlock();
      inboxAudio.playCountdown(true);
      setHud(DEFAULT_HUD);
      setRunNonce((n) => n + 1);
    }
  }, [isMultiRoom, mp.room]);

  const startSolo = useCallback(
    (mode: RaceMode = soloMode) => {
      inboxAudio.unlock();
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
      sorted: number;
      mistakes: number;
      maxStreak: number;
      bestMultiplier: number;
    }) => {
      if (isMultiRoom) {
        mp.sendCrash({
          finalScore: result.score,
          finalDistance: result.sorted,
          grazes: result.sorted,
          bestMultiplier: result.bestMultiplier,
          crashes: result.mistakes,
        });
        return;
      }

      const total = result.sorted + result.mistakes;
      const accuracy = total > 0 ? Math.round((result.sorted / total) * 100) : 100;
      const isNewBest = result.score > bestScore;
      if (isNewBest) {
        setBestScore(result.score);
        try {
          window.localStorage.setItem(INBOX_BEST_KEY, String(result.score));
        } catch {
          // Ignore storage errors
        }
      }
      setSoloResult({
        score: result.score,
        sorted: result.sorted,
        accuracy,
        maxStreak: result.maxStreak,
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
      sorted: number;
      combo: number;
      multiplier: number;
      mistakes: number;
      queueCount: number;
      boosting: boolean;
      alive: boolean;
    }) => {
      if (!isMultiRoom || mp.room?.phase !== 'racing') return;
      mp.sendTelemetry({
        x: payload.sorted,
        y: 0,
        angle: 0,
        score: payload.score,
        distance: payload.sorted,
        multiplier: payload.multiplier,
        grazes: payload.sorted,
        crashes: payload.mistakes,
        boosting: payload.boosting,
        alive: payload.alive,
        queueCount: payload.queueCount,
        combo: payload.combo,
      });
    },
    [isMultiRoom, mp]
  );

  const handleCreateRoom = () => {
    inboxAudio.unlock();
    mp.createRoom(pilotName.trim() || 'Player', createMode, 'inbox');
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    inboxAudio.unlock();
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

  const freezeReady = hud.streakCharge >= 100 && hud.freezeLeftSec <= 0;
  const freezeActive = hud.freezeLeftSec > 0;

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#d5e0eb] text-slate-900">
      {/* Live 60fps Animated Conveyor Belt & Molded Chutes Canvas */}
      <InboxConveyorCanvas
        ref={canvasHandleRef}
        mode={canvasMode}
        raceMode={activeMode}
        seed={activeSeed}
        runNonce={runNonce}
        isMultiplayer={Boolean(isMultiRoom)}
        onHudUpdate={setHud}
        onRunEnd={handleRunEnd}
        onSendAttack={mp.sendAttack}
        onAttackToast={flashToast}
        onTelemetry={handleTelemetry}
      />

      {/* Top Utility Buttons on Title / End screens */}
      {!isPlaying && (
        <div className="fixed safe-top-right z-40 flex items-center gap-2 md:right-5 md:top-5">
          <button
            type="button"
            onClick={onSwitchGame}
            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-900/12 bg-white/75 px-3 text-xs font-semibold text-slate-800 shadow-sm backdrop-blur-md transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 whitespace-nowrap shrink-0"
          >
            <Gamepad2 className="h-3.5 w-3.5 text-[#d97363]" aria-hidden="true" />
            <span>Games & Concepts</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-slate-900/12 bg-white/75 text-slate-800 shadow-sm backdrop-blur-md transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      )}

      {/* ACTIVE GAMEPLAY HUD (modeled cleanly after the frosted studio scoreboard) */}
      {isPlaying && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between safe-pad-hud md:p-5">
          {/* Top Bar */}
          <div className="flex items-start justify-between gap-3">
            {/* Left: Timer or Lives */}
            <div className="flex flex-col gap-1.5">
              <div className="inline-flex items-center gap-2 rounded-xl border border-slate-900/10 bg-white/80 px-3.5 py-2 shadow-sm backdrop-blur-md">
                {activeMode === 'blitz' ? (
                  <span
                    className={`font-display text-lg font-bold tabular-nums sm:text-xl ${
                      hud.timeLeftSec <= 10 ? 'text-rose-600' : 'text-slate-900'
                    }`}
                  >
                    {hud.timeLeftSec.toFixed(1)}s
                  </span>
                ) : (
                  <div className="flex items-center gap-1" aria-label={`${hud.lives} lives remaining`}>
                    {Array.from({ length: hud.maxLives }).map((_, i) => (
                      <Heart
                        key={i}
                        className={`h-4 w-4 ${
                          i < hud.lives
                            ? 'fill-[#df7868] text-[#df7868]'
                            : 'fill-slate-300/60 text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Compact live standings on multiplayer */}
              {isMultiRoom && standings.length > 0 && (
                <div className="hidden w-48 rounded-xl border border-slate-900/10 bg-white/78 p-2.5 text-xs shadow-sm backdrop-blur-md sm:block">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    <span>Live Standings</span>
                    <span className="tabular-nums">
                      {standings.filter((p) => p.alive).length}/{standings.length}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {standings.slice(0, 5).map((p, idx) => (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between gap-2 tabular-nums ${
                          !p.alive ? 'opacity-40 line-through' : ''
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="text-slate-400">{idx + 1}.</span>
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: p.color }}
                          />
                          <span className="truncate font-medium text-slate-800">
                            {p.id === mp.playerId ? 'You' : p.name}
                          </span>
                        </div>
                        <span className="font-bold text-slate-900">
                          {p.score.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Center: Frosted Scoreboard Bar (exact visual anchor from concept!) */}
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-4 rounded-2xl border border-white/80 bg-white/82 px-5 py-2.5 shadow-[0_8px_28px_rgba(30,41,59,0.12)] backdrop-blur-xl sm:gap-7 sm:px-7">
                <div className="flex flex-col items-center leading-none">
                  <span className="text-[10px] font-semibold tracking-wider text-slate-500">
                    COMBO
                  </span>
                  <span className="mt-0.5 font-display text-xl font-bold text-slate-900 tabular-nums sm:text-2xl">
                    ×{hud.combo}
                  </span>
                </div>

                <div className="font-display text-2xl font-bold tracking-tight text-slate-950 tabular-nums sm:text-4xl">
                  {hud.score.toLocaleString()}
                </div>

                <div className="hidden flex-col items-center gap-1 sm:flex">
                  <span className="text-[10px] font-semibold tracking-wider text-slate-500">
                    {freezeActive
                      ? 'FROZEN'
                      : freezeReady
                      ? 'FREEZE READY'
                      : 'STREAK'}
                  </span>
                  <div className="h-2.5 w-24 overflow-hidden rounded-full bg-slate-300/70">
                    <div
                      className={`h-full rounded-full transition-[width] duration-100 ${
                        freezeActive || freezeReady ? 'bg-sky-500' : 'bg-slate-600'
                      }`}
                      style={{
                        width: `${
                          freezeActive
                            ? Math.min(100, Math.round((hud.freezeLeftSec / 3.8) * 100))
                            : Math.round(hud.streakCharge)
                        }%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              {attackToast && (
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-white/92 px-3 py-1 text-xs font-semibold text-rose-700 shadow-sm backdrop-blur-md">
                  <Send className="h-3 w-3" aria-hidden="true" />
                  <span>{attackToast}</span>
                </div>
              )}
            </div>

            {/* Right: Mute + Menu */}
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-slate-900/12 bg-white/80 text-slate-800 shadow-sm backdrop-blur-md transition-colors hover:bg-white"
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
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-900/12 bg-white/80 px-3 text-xs font-semibold text-slate-800 shadow-sm backdrop-blur-md transition-colors hover:bg-white"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Menu</span>
              </button>
            </div>
          </div>

          {/* Bottom Zone: Tactile 3-Chute Controls + Freeze Button */}
          <div className="pointer-events-auto mx-auto flex w-full max-w-[660px] flex-col items-center gap-2 pb-1">
            {(freezeReady || freezeActive) && (
              <button
                type="button"
                onClick={() => canvasHandleRef.current?.triggerFreeze()}
                className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-4 text-xs font-bold shadow-md backdrop-blur-md transition-all ${
                  freezeActive
                    ? 'border-sky-400 bg-sky-500/90 text-white'
                    : 'border-sky-500 bg-sky-100 text-sky-900 hover:bg-sky-200'
                }`}
              >
                <Snowflake className="h-4 w-4" aria-hidden="true" />
                <span>
                  {freezeActive
                    ? `BELT FROZEN · ${hud.freezeLeftSec.toFixed(1)}s`
                    : 'FREEZE BELT (Space)'}
                </span>
              </button>
            )}

            <div className="grid w-full grid-cols-3 gap-2.5 sm:gap-4">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  canvasHandleRef.current?.sortActive('urgent');
                }}
                className="flex min-h-[58px] cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-2xl border border-[#b75749]/35 bg-[#df7868] px-3 py-2.5 text-white shadow-[0_6px_18px_rgba(223,120,104,0.34)] transition-transform active:scale-[0.94] sm:min-h-[62px]"
              >
                <Flame className="h-5 w-5 shrink-0" aria-hidden="true" />
                <div className="flex flex-col items-start leading-tight">
                  <span className="font-display text-sm font-bold sm:text-base">URGENT</span>
                  <span className="hidden text-[10px] font-medium opacity-85 sm:inline">
                    Sticky note · ←
                  </span>
                </div>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  canvasHandleRef.current?.sortActive('approve');
                }}
                className="flex min-h-[58px] cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-2xl border border-[#2a8573]/35 bg-[#3db39c] px-3 py-2.5 text-white shadow-[0_6px_18px_rgba(61,179,156,0.34)] transition-transform active:scale-[0.94] sm:min-h-[62px]"
              >
                <Check className="h-5 w-5 shrink-0" strokeWidth={2.8} aria-hidden="true" />
                <div className="flex flex-col items-start leading-tight">
                  <span className="font-display text-sm font-bold sm:text-base">APPROVE</span>
                  <span className="hidden text-[10px] font-medium opacity-85 sm:inline">
                    Envelope · ↑
                  </span>
                </div>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  canvasHandleRef.current?.sortActive('spam');
                }}
                className="flex min-h-[58px] cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-2xl border border-[#3e4a5c]/35 bg-[#5c6c82] px-3 py-2.5 text-white shadow-[0_6px_18px_rgba(92,108,130,0.34)] transition-transform active:scale-[0.94] sm:min-h-[62px]"
              >
                <Trash2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <div className="flex flex-col items-start leading-tight">
                  <span className="font-display text-sm font-bold sm:text-base">SPAM</span>
                  <span className="hidden text-[10px] font-medium opacity-85 sm:inline">
                    Red stamp · →
                  </span>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TITLE SCREEN OVER LIVE MOVING CONVEYOR BELT */}
      {!isMultiRoom && soloScreen === 'title' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 safe-pad-hud">
          <div className="max-h-[calc(100dvh-28px)] w-full max-w-[540px] overflow-y-auto rounded-2xl border border-white/80 bg-white/84 p-6 text-slate-900 shadow-[0_24px_60px_rgba(15,23,42,0.18)] backdrop-blur-xl sm:p-8">
            <div className="flex items-center justify-between text-xs font-semibold text-[#b75749]">
              <span>Breakroom Arcade · Live Conveyor</span>
              {bestScore > 0 && (
                <span className="tabular-nums text-slate-600">
                  Best {bestScore.toLocaleString()}
                </span>
              )}
            </div>

            <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl md:text-5xl">
              Inbox Zero Blitz
            </h1>

            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
              Sort moving mail straight off the conveyor belt into the right chute before it overflows. Grab icy snowflakes to freeze the belt!
            </p>

            {/* Clean Color-Coded Visual Legend matching the physical items on the belt */}
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-900/8 bg-slate-100/80 p-2.5 text-center text-xs">
              <div>
                <div className="mx-auto mb-1 h-4 w-5 rounded-sm border border-amber-500/60 bg-[#f7e37b]" />
                <div className="font-bold text-[#b75749]">URGENT ←</div>
                <div className="text-[10px] text-slate-500">Sticky note</div>
              </div>
              <div>
                <div className="mx-auto mb-1 h-4 w-6 rounded-sm border border-slate-400/70 bg-white" />
                <div className="font-bold text-[#2a8573]">APPROVE ↑</div>
                <div className="text-[10px] text-slate-500">Envelope</div>
              </div>
              <div>
                <div className="mx-auto mb-1 h-4 w-6 rounded-sm border border-dashed border-rose-500 bg-rose-50" />
                <div className="font-bold text-[#3e4a5c]">SPAM →</div>
                <div className="text-[10px] text-slate-500">Red stamp</div>
              </div>
            </div>

            {/* Mode Selector */}
            <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-900/10 bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => setSoloMode('blitz')}
                className={`cursor-pointer rounded-lg px-3 py-2 text-left transition-colors ${
                  soloMode === 'blitz'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-700 hover:bg-white/60'
                }`}
              >
                <div className="text-xs font-bold">60s Blitz</div>
                <div className={`text-[10px] ${soloMode === 'blitz' ? 'text-slate-300' : 'text-slate-500'}`}>
                  Top score before buzzer
                </div>
              </button>
              <button
                type="button"
                onClick={() => setSoloMode('survival')}
                className={`cursor-pointer rounded-lg px-3 py-2 text-left transition-colors ${
                  soloMode === 'survival'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-700 hover:bg-white/60'
                }`}
              >
                <div className="text-xs font-bold">3-Strike Survival</div>
                <div className={`text-[10px] ${soloMode === 'survival' ? 'text-slate-300' : 'text-slate-500'}`}>
                  Speed ramps until 3 misses
                </div>
              </button>
            </div>

            {/* Primary Actions */}
            <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:gap-3">
              <button
                type="button"
                onClick={() => startSolo(soloMode)}
                className="inline-flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Play Solo</span>
              </button>

              <button
                type="button"
                onClick={() => setShowMultiPanel((v) => !v)}
                className={`inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border px-5 text-sm font-semibold transition-colors ${
                  showMultiPanel
                    ? 'border-[#2a8573] bg-[#3db39c]/15 text-[#174f45]'
                    : 'border-slate-900/15 bg-white/80 text-slate-800 hover:bg-white'
                }`}
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>Multiplayer Room</span>
              </button>
            </div>

            {/* Expandable Multiplayer Panel */}
            {showMultiPanel && (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-900/10 bg-slate-100/90 p-4">
                <div>
                  <label htmlFor="conveyor-player-name" className="block text-xs font-semibold text-slate-700">
                    Player Name
                  </label>
                  <input
                    id="conveyor-player-name"
                    type="text"
                    maxLength={16}
                    value={pilotName}
                    onChange={(e) => onPilotNameChange(e.target.value)}
                    placeholder="Enter your name"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-300/80 bg-white p-1">
                      <button
                        type="button"
                        onClick={() => setCreateMode('blitz')}
                        className={`cursor-pointer rounded-md py-1.5 text-[11px] font-semibold ${
                          createMode === 'blitz'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        60s Blitz
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateMode('survival')}
                        className={`cursor-pointer rounded-md py-1.5 text-[11px] font-semibold ${
                          createMode === 'survival'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        Survival
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={mp.status !== 'connected'}
                      onClick={handleCreateRoom}
                      className="h-10 cursor-pointer rounded-lg bg-[#3db39c] text-xs font-bold text-white transition-colors hover:bg-[#319985] disabled:cursor-not-allowed disabled:opacity-50"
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
                      className="h-[34px] rounded-lg border border-slate-300 bg-white px-3 text-center font-display text-xs font-bold tracking-[0.18em] text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                    />
                    <button
                      type="submit"
                      disabled={mp.status !== 'connected' || joinCode.trim().length < 3}
                      className="h-10 cursor-pointer rounded-lg bg-slate-900 text-xs font-bold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      Join Room
                    </button>
                  </form>
                </div>

                {mp.error && (
                  <p className="text-xs font-medium text-rose-600" role="alert">
                    {mp.error}
                  </p>
                )}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-slate-900/10 pt-3 text-[11px] text-slate-500">
              <span>Arrows / WASD / Tap Chutes</span>
              <span aria-hidden="true">·</span>
              <span>Space / Tap Snowflake: Freeze Belt</span>
            </div>
          </div>
        </div>
      )}

      {/* MULTIPLAYER COUNTDOWN */}
      {isMultiRoom && mp.room?.phase === 'countdown' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-center">
          <div className="font-display text-8xl font-bold text-slate-900 drop-shadow-[0_6px_28px_rgba(255,255,255,0.9)] tabular-nums md:text-9xl">
            {mp.room.countdownRemaining}
          </div>
          <p className="mt-2 rounded-lg bg-white/80 px-4 py-1.5 text-sm font-semibold text-slate-800 backdrop-blur-md">
            Conveyor starting — sort fast!
          </p>
        </div>
      )}

      {/* SOLO GAME OVER */}
      {!isMultiRoom && soloScreen === 'gameover' && soloResult && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 safe-pad-hud">
          <div className="w-full max-w-md rounded-2xl border border-white/80 bg-white/90 p-6 text-center text-slate-900 shadow-2xl backdrop-blur-xl sm:p-7">
            <div className="text-xs font-semibold text-[#b75749]">
              {soloResult.isNewBest
                ? 'New Personal Best'
                : soloResult.mode === 'blitz'
                ? '60s Blitz Complete'
                : 'Conveyor Overflowed'}
            </div>
            <div className="mt-1.5 font-display text-5xl font-bold tracking-tight text-slate-950 tabular-nums">
              {soloResult.score.toLocaleString()}
            </div>

            <div className="mt-6 grid grid-cols-3 divide-x divide-slate-900/10 rounded-xl border border-slate-900/10 bg-slate-100/80 py-3.5 tabular-nums">
              <div>
                <div className="text-[11px] text-slate-500">Sorted</div>
                <div className="mt-0.5 font-display text-lg font-bold text-slate-900">
                  {soloResult.sorted}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Accuracy</div>
                <div className="mt-0.5 font-display text-lg font-bold text-[#2a8573]">
                  {soloResult.accuracy}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Max Streak</div>
                <div className="mt-0.5 font-display text-lg font-bold text-[#b75749]">
                  {soloResult.maxStreak}
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => startSolo(soloResult.mode)}
                className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white transition-colors hover:bg-slate-800"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={() => setSoloScreen('title')}
                className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-slate-900/15 bg-white px-5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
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
          <div className="max-h-[calc(100dvh-24px)] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/80 bg-white/92 p-6 text-slate-900 shadow-2xl backdrop-blur-xl sm:p-7">
            <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#b75749]">
              <Trophy className="h-4 w-4" aria-hidden="true" />
              <span>
                {mp.room.mode === 'survival' ? 'Survival Conveyor Results' : '60s Blitz Results'}
              </span>
            </div>

            {sortedFinishPlayers[0] && (
              <h2 className="mt-2 text-center font-display text-3xl font-bold text-slate-950">
                {sortedFinishPlayers[0].id === mp.playerId
                  ? 'You won the blitz!'
                  : `${sortedFinishPlayers[0].name} wins`}
              </h2>
            )}

            <div className="mt-6 divide-y divide-slate-900/8 overflow-hidden rounded-xl border border-slate-900/10 bg-slate-50">
              {sortedFinishPlayers.map((player, index) => (
                <div
                  key={player.id}
                  className={`flex items-center justify-between px-4 py-3 text-sm tabular-nums ${
                    index === 0 ? 'bg-amber-100/70' : ''
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-5 font-display font-bold text-slate-400">
                      #{index + 1}
                    </span>
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: player.color }}
                    />
                    <span className="truncate font-semibold text-slate-900">
                      {player.name}
                      {player.id === mp.playerId ? ' (you)' : ''}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 text-xs text-slate-600">
                    <span>{player.distance} sorted</span>
                    <span className="font-display text-sm font-bold text-slate-950">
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
                  className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white transition-colors hover:bg-slate-800"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Play Again</span>
                </button>
              ) : (
                <div className="flex h-11 flex-1 items-center justify-center rounded-xl border border-slate-900/10 bg-slate-100 text-xs font-medium text-slate-600">
                  Waiting for host to start rematch
                </div>
              )}

              {isHost && (
                <button
                  type="button"
                  onClick={mp.returnToLobby}
                  className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-slate-900/15 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
                >
                  Lobby
                </button>
              )}

              <button
                type="button"
                onClick={mp.leaveRoom}
                className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-slate-900/15 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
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
