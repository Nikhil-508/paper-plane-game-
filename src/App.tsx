import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Users, RotateCcw, Trophy, Volume2, VolumeX, Palette, Gamepad2 } from 'lucide-react';
import {
  DeadlineDriftCanvas,
  type CanvasRunMode,
  type LiveHudSnapshot,
} from './components/DeadlineDriftCanvas';
import { GameHud } from './components/GameHud';
import { ArcadeGalleryModal } from './components/ArcadeGalleryModal';
import { InboxZeroBlitz } from './components/InboxZeroBlitz';
import { StackRush } from './components/StackRush';
import { MultiplayerLobby } from './components/MultiplayerLobby';
import { RotateDeviceOverlay } from './components/RotateDeviceOverlay';
import { ThemePicker } from './components/ThemePicker';
import { useMultiplayer } from './hooks/useMultiplayer';
import { useMobileOrientation } from './hooks/useMobileOrientation';
import { driftAudio } from './game/audio';
import { inboxAudio } from './game/inboxAudio';
import { stackAudio } from './game/stackAudio';
import { THEME_BY_ID, THEME_STORAGE_KEY, type ThemeId } from './game/themes';
import type { GameType, PlayerSummary, RaceMode } from './shared/protocol';

const BEST_SCORE_KEY = 'deadline-drift-best-score';
const PILOT_NAME_KEY = 'deadline-drift-pilot-name';

type SoloScreen = 'title' | 'playing' | 'gameover';

interface SoloResult {
  score: number;
  distance: number;
  grazes: number;
  bestMultiplier: number;
  isNewBest: boolean;
}

const DEFAULT_HUD: LiveHudSnapshot = {
  score: 0,
  distance: 0,
  multiplier: 1,
  focus: 40,
  grazes: 0,
  crashes: 0,
  speedKph: 113,
  slowMoActive: false,
  alive: true,
  respawning: false,
  calloutText: null,
};

export default function App() {
  const mp = useMultiplayer();

  const [activeGame, setActiveGame] = useState<GameType>(() => {
    if (typeof window === 'undefined') return 'stack';
    const g = new URLSearchParams(window.location.search).get('game');
    if (g === 'drift' || g === 'inbox' || g === 'stack') return g;
    return 'stack';
  });
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [soloScreen, setSoloScreen] = useState<SoloScreen>('title');
  const [soloSeed, setSoloSeed] = useState(() => Math.floor(Math.random() * 1_000_000) + 1);
  const [runNonce, setRunNonce] = useState(1);
  const [soloResult, setSoloResult] = useState<SoloResult | null>(null);
  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      const saved = window.localStorage.getItem(BEST_SCORE_KEY);
      return saved ? Number(saved) || 0 : 0;
    } catch {
      return 0;
    }
  });

  const [pilotName, setPilotName] = useState<string>(() => {
    try {
      return window.localStorage.getItem(PILOT_NAME_KEY) || '';
    } catch {
      return '';
    }
  });
  const [joinCode, setJoinCode] = useState<string>('');
  const [createMode, setCreateMode] = useState<RaceMode>('survival');
  const [muted, setMuted] = useState(false);
  const [hud, setHud] = useState<LiveHudSnapshot>(DEFAULT_HUD);
  const [standings, setStandings] = useState<PlayerSummary[]>([]);
  const [blitzTimeLeftSec, setBlitzTimeLeftSec] = useState<number | null>(null);
  const [showMultiPanel, setShowMultiPanel] = useState(false);
  const [menuThemeOpen, setMenuThemeOpen] = useState(false);
  const [themeId, setThemeId] = useState<ThemeId>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY) as ThemeId | null;
      return saved && saved in THEME_BY_ID ? saved : 'dusk';
    } catch {
      return 'dusk';
    }
  });

  const activeTheme = THEME_BY_ID[themeId];

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themeId);
    } catch {
      // Ignore storage errors
    }
  }, [themeId]);

  const orientation = useMobileOrientation();
  const focusRequestedRef = useRef(false);
  const climbRequestedRef = useRef(false);
  const lastCountdownRef = useRef<number | null>(null);
  const raceStartLocalRef = useRef<number | null>(null);
  const lastRoomPhaseRef = useRef<string>('none');

  // Auto-detect shared room invite code & game from URL query (?game=inbox&room=XXXXX)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    const gameParam = params.get('game');
    if (gameParam === 'drift' || gameParam === 'inbox' || gameParam === 'stack') {
      setActiveGame(gameParam);
    }
    if (roomParam) {
      setJoinCode(roomParam.toUpperCase().slice(0, 6));
      setShowMultiPanel(true);
    }
  }, []);

  // Automatically switch active game view when joining a room of either game
  useEffect(() => {
    if (mp.room && mp.room.gameType !== activeGame) {
      setActiveGame(mp.room.gameType);
    }
  }, [mp.room, activeGame]);

  // Sync audio mute state
  useEffect(() => {
    driftAudio.setMuted(muted);
    inboxAudio.setMuted(muted);
    stackAudio.setMuted(muted);
  }, [muted]);

  // Persist pilot name
  useEffect(() => {
    try {
      if (pilotName.trim()) {
        window.localStorage.setItem(PILOT_NAME_KEY, pilotName.trim());
      }
    } catch {
      // Ignore storage errors
    }
  }, [pilotName]);

  // Handle multiplayer phase transitions cleanly
  useEffect(() => {
    if (!mp.room) {
      lastRoomPhaseRef.current = 'none';
      lastCountdownRef.current = null;
      raceStartLocalRef.current = null;
      setBlitzTimeLeftSec(null);
      return;
    }

    const prevPhase = lastRoomPhaseRef.current;
    const phase = mp.room.phase;
    lastRoomPhaseRef.current = phase;

    if (mp.room.gameType !== 'drift') {
      return;
    }

    if (phase === 'countdown') {
      if (lastCountdownRef.current !== mp.room.countdownRemaining) {
        lastCountdownRef.current = mp.room.countdownRemaining;
        driftAudio.unlock();
        driftAudio.playCountdown(false);
      }
      if (prevPhase !== 'countdown') {
        setHud(DEFAULT_HUD);
        setRunNonce((n) => n + 1);
      }
    }

    if (phase === 'racing' && prevPhase !== 'racing') {
      driftAudio.unlock();
      driftAudio.playCountdown(true);
      raceStartLocalRef.current = Date.now() - mp.room.raceElapsedMs;
      setHud(DEFAULT_HUD);
      setRunNonce((n) => n + 1);
    }

    if (phase === 'finished') {
      raceStartLocalRef.current = null;
      setBlitzTimeLeftSec(0);
      const sorted = [...mp.room.players].sort((a, b) => {
        if (mp.room?.mode === 'survival' && a.alive !== b.alive) {
          return a.alive ? -1 : 1;
        }
        if (b.score !== a.score) return b.score - a.score;
        return b.distance - a.distance;
      });
      setStandings(sorted);
    }
  }, [mp.room]);

  // Periodic live standings + Blitz timer tick during multiplayer races
  useEffect(() => {
    if (!mp.room || mp.room.phase !== 'racing') return;

    const timer = window.setInterval(() => {
      const list = Array.from(mp.peersRef.current.values());
      list.sort((a, b) => {
        if (mp.room?.mode === 'survival' && a.alive !== b.alive) {
          return a.alive ? -1 : 1;
        }
        if (b.score !== a.score) return b.score - a.score;
        return b.distance - a.distance;
      });
      setStandings(list);

      if (mp.room?.mode === 'blitz' && raceStartLocalRef.current !== null) {
        const elapsed = Date.now() - raceStartLocalRef.current;
        const left = Math.max(0, (mp.room.raceDurationMs - elapsed) / 1000);
        setBlitzTimeLeftSec(left);
      } else {
        setBlitzTimeLeftSec(null);
      }
    }, 150);

    return () => window.clearInterval(timer);
  }, [mp.room, mp.peersRef]);

  const startSoloRun = useCallback(() => {
    driftAudio.unlock();
    climbRequestedRef.current = false;
    focusRequestedRef.current = false;
    setSoloResult(null);
    setHud(DEFAULT_HUD);
    setSoloSeed(Math.floor(Math.random() * 1_000_000) + 1);
    setRunNonce((n) => n + 1);
    setSoloScreen('playing');
  }, []);

  const handleSoloCrash = useCallback(
    (result: { score: number; distance: number; grazes: number; bestMultiplier: number }) => {
      climbRequestedRef.current = false;
      focusRequestedRef.current = false;
      const isNewBest = result.score > bestScore;
      if (isNewBest) {
        setBestScore(result.score);
        try {
          window.localStorage.setItem(BEST_SCORE_KEY, String(result.score));
        } catch {
          // Ignore storage errors
        }
      }
      setSoloResult({ ...result, isNewBest });
      setSoloScreen('gameover');
    },
    [bestScore]
  );

  const handleCreateRoom = () => {
    driftAudio.unlock();
    const name = pilotName.trim() || 'Pilot';
    mp.createRoom(name, createMode, 'drift');
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    driftAudio.unlock();
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    const name = pilotName.trim() || 'Pilot';
    mp.joinRoom(code, name);
  };

  const handleExitToMenu = () => {
    climbRequestedRef.current = false;
    focusRequestedRef.current = false;
    if (mp.room) {
      mp.leaveRoom();
    }
    setSoloScreen('title');
    setSoloResult(null);
    setRunNonce((n) => n + 1);
  };

  const handleFocusPress = useCallback((pressed: boolean) => {
    focusRequestedRef.current = pressed;
  }, []);

  const handleClimbPress = useCallback((pressed: boolean) => {
    climbRequestedRef.current = pressed;
  }, []);

  const canvasMode: CanvasRunMode = useMemo(() => {
    if (mp.room) {
      if (mp.room.phase === 'countdown') return 'multi-countdown';
      if (mp.room.phase === 'racing') {
        return hud.alive || mp.room.mode === 'blitz' ? 'multi-race' : 'multi-spectate';
      }
      return 'attract';
    }
    if (soloScreen === 'playing') return 'solo';
    return 'attract';
  }, [mp.room, soloScreen, hud.alive]);

  const activeSeed = mp.room ? mp.room.seed : soloSeed;
  const activeRaceMode: RaceMode = mp.room ? mp.room.mode : 'survival';

  const isInActiveHud =
    (!mp.room && soloScreen === 'playing') ||
    (mp.room && mp.room.phase === 'racing');

  const isHost = mp.room ? mp.room.hostId === mp.playerId : false;

  const sortedFinishPlayers = useMemo(() => {
    if (!mp.room) return [];
    return [...mp.room.players].sort((a, b) => {
      if (mp.room?.mode === 'survival' && a.alive !== b.alive) {
        return a.alive ? -1 : 1;
      }
      if (b.score !== a.score) return b.score - a.score;
      return b.distance - a.distance;
    });
  }, [mp.room]);

  const handleSelectGame = useCallback(
    (target: GameType) => {
      if (target !== activeGame) {
        if (mp.room) {
          mp.leaveRoom();
        }
        climbRequestedRef.current = false;
        focusRequestedRef.current = false;
        setSoloScreen('title');
        setSoloResult(null);
        setActiveGame(target);
      }
      setGalleryOpen(false);
    },
    [activeGame, mp]
  );

  if (activeGame === 'stack') {
    return (
      <>
        <StackRush
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          onOpenGallery={() => setGalleryOpen(true)}
          pilotName={pilotName}
          onPilotNameChange={setPilotName}
          joinCode={joinCode}
          onJoinCodeChange={setJoinCode}
          autoOpenMulti={showMultiPanel}
          mp={mp}
          standings={standings}
        />
        {mp.room && mp.room.gameType === 'stack' && mp.room.phase === 'lobby' && (
          <MultiplayerLobby
            room={mp.room}
            selfId={mp.playerId}
            onSetMode={mp.setMode}
            onStartRace={mp.startRace}
            onLeave={mp.leaveRoom}
          />
        )}
        {galleryOpen && (
          <ArcadeGalleryModal
            activeGame={activeGame}
            onSelectGame={handleSelectGame}
            onClose={() => setGalleryOpen(false)}
          />
        )}
      </>
    );
  }

  if (activeGame === 'inbox') {
    return (
      <>
        <InboxZeroBlitz
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          onSwitchGame={() => setGalleryOpen(true)}
          pilotName={pilotName}
          onPilotNameChange={setPilotName}
          joinCode={joinCode}
          onJoinCodeChange={setJoinCode}
          autoOpenMulti={showMultiPanel}
          mp={mp}
          standings={standings}
        />
        {mp.room && mp.room.gameType === 'inbox' && mp.room.phase === 'lobby' && (
          <MultiplayerLobby
            room={mp.room}
            selfId={mp.playerId}
            onSetMode={mp.setMode}
            onStartRace={mp.startRace}
            onLeave={mp.leaveRoom}
          />
        )}
        {galleryOpen && (
          <ArcadeGalleryModal
            activeGame={activeGame}
            onSelectGame={handleSelectGame}
            onClose={() => setGalleryOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <div
      className="relative h-[100dvh] w-screen overflow-hidden text-slate-100"
      style={{ backgroundColor: activeTheme.skyStops[0] }}
    >
      <DeadlineDriftCanvas
        mode={canvasMode}
        raceMode={activeRaceMode}
        seed={activeSeed}
        runNonce={runNonce}
        selfId={mp.playerId}
        theme={activeTheme}
        pausedForRotate={orientation.needsRotate}
        peersRef={mp.peersRef}
        focusRequestedRef={focusRequestedRef}
        climbRequestedRef={climbRequestedRef}
        onHudUpdate={setHud}
        onSoloCrash={handleSoloCrash}
        onTelemetry={mp.sendTelemetry}
        onMultiCrash={mp.sendCrash}
      />

      {/* Game switcher, Theme & Audio toggles on Title / Lobby / End screens */}
      {!isInActiveHud && (
        <div className="fixed safe-top-right z-40 flex items-center gap-2 md:right-5 md:top-5">
          <button
            type="button"
            onClick={() => setGalleryOpen(true)}
            className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/55 px-3 text-xs font-medium text-slate-100 backdrop-blur-md transition-colors hover:bg-slate-900/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 md:h-10 whitespace-nowrap shrink-0"
          >
            <Gamepad2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            <span>Games</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuThemeOpen((open) => !open)}
              aria-label="Change background theme"
              aria-expanded={menuThemeOpen}
              className={`inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 md:h-10 md:w-10 ${
                menuThemeOpen
                  ? 'border-amber-400/60 bg-slate-900/90 text-amber-300'
                  : 'border-white/15 bg-slate-950/55 text-slate-100 hover:bg-slate-900/80'
              }`}
            >
              <Palette className="h-4 w-4" aria-hidden="true" />
            </button>

            {menuThemeOpen && (
              <div className="absolute right-0 top-12 w-44 rounded-xl border border-white/14 bg-[#0c1421]/92 p-2 shadow-2xl backdrop-blur-xl">
                <div className="mb-1.5 px-1 text-[11px] font-medium text-slate-400">
                  Background Theme
                </div>
                <ThemePicker
                  activeThemeId={themeId}
                  compact
                  onSelect={(id) => {
                    setThemeId(id);
                    setMenuThemeOpen(false);
                  }}
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-slate-950/55 text-slate-100 backdrop-blur-md transition-colors hover:bg-slate-900/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 md:h-10 md:w-10"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      )}

      {/* Active Gameplay HUD */}
      {isInActiveHud && (
        <GameHud
          hud={hud}
          theme={activeTheme}
          isTouchDevice={orientation.isTouchDevice}
          isShortLandscape={orientation.isShortLandscape}
          isMultiplayer={Boolean(mp.room)}
          raceMode={activeRaceMode}
          blitzTimeLeftSec={blitzTimeLeftSec}
          muted={muted}
          selfId={mp.playerId}
          standings={standings}
          onSelectTheme={setThemeId}
          onToggleMute={() => setMuted((m) => !m)}
          onExit={handleExitToMenu}
          onFocusPress={handleFocusPress}
          onClimbPress={handleClimbPress}
        />
      )}

      {/* Title Screen & Multiplayer Entry */}
      {!mp.room && soloScreen === 'title' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-3 safe-pad-hud md:p-8">
          <div className="max-h-[calc(100dvh-24px)] w-full max-w-[540px] overflow-y-auto rounded-2xl border border-white/14 bg-[#0c1421]/78 p-5 shadow-2xl backdrop-blur-xl sm:p-7 md:p-9">
            <div className="flex items-center justify-between text-xs font-medium text-amber-300/90">
              <span>Breakroom Arcade · {activeTheme.name} Skyline</span>
              {bestScore > 0 && (
                <span className="tabular-nums text-slate-300">
                  Best {bestScore.toLocaleString()}
                </span>
              )}
            </div>

            <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl md:text-5xl">
              Deadline Drift
            </h1>

            <p className="mt-2 text-sm leading-relaxed text-slate-300 sm:mt-3 sm:text-[15px]">
              Hold to climb, release to dive through narrowing frosted-glass towers. Graze close to beam edges for sparks, multipliers, and slow-motion Focus.
            </p>

            {/* Primary Solo Action */}
            <div className="mt-4 flex flex-col gap-2.5 sm:mt-6 sm:flex-row sm:gap-3">
              <button
                type="button"
                onClick={startSoloRun}
                className="inline-flex h-12 flex-1 cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-amber-400 px-5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Fly Solo</span>
              </button>

              <button
                type="button"
                onClick={() => setShowMultiPanel((v) => !v)}
                className={`inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  showMultiPanel
                    ? 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                    : 'border-white/15 bg-white/6 text-white hover:bg-white/12'
                }`}
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>Multiplayer Room</span>
              </button>
            </div>

            {/* Expandable Real-Time Multiplayer Room Controls */}
            {showMultiPanel && (
              <div className="mt-5 space-y-4 rounded-xl border border-white/10 bg-slate-950/55 p-4">
                <div>
                  <label
                    htmlFor="pilot-name"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Pilot Name
                  </label>
                  <input
                    id="pilot-name"
                    type="text"
                    maxLength={16}
                    value={pilotName}
                    onChange={(e) => setPilotName(e.target.value)}
                    placeholder="Enter your name"
                    className="mt-1.5 h-10 w-full rounded-lg border border-white/12 bg-slate-900/90 px-3 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-400"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-900 p-1 border border-white/8">
                      <button
                        type="button"
                        onClick={() => setCreateMode('survival')}
                        className={`cursor-pointer rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                          createMode === 'survival'
                            ? 'bg-slate-100 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Survival
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateMode('blitz')}
                        className={`cursor-pointer rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                          createMode === 'blitz'
                            ? 'bg-slate-100 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        60s Blitz
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={mp.status !== 'connected'}
                      onClick={handleCreateRoom}
                      className="h-10 cursor-pointer rounded-lg bg-white/12 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Create Room
                    </button>
                  </div>

                  <form onSubmit={handleJoinRoom} className="flex flex-col gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="ROOM CODE"
                      aria-label="Room code"
                      className="h-[34px] rounded-lg border border-white/12 bg-slate-900/90 px-3 text-center font-display text-xs font-bold tracking-[0.18em] text-white placeholder:tracking-normal placeholder:font-sans placeholder:font-normal placeholder:text-slate-500 focus:border-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-400"
                    />
                    <button
                      type="submit"
                      disabled={mp.status !== 'connected' || joinCode.trim().length < 3}
                      className="h-10 cursor-pointer rounded-lg border border-amber-400/50 bg-amber-400/15 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-400/25 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      Join Room
                    </button>
                  </form>
                </div>

                {mp.error && (
                  <p className="text-xs font-medium text-rose-300" role="alert">
                    {mp.error}
                  </p>
                )}

                {mp.status !== 'connected' && (
                  <p className="text-[11px] text-slate-400">
                    Connecting to multiplayer server...
                  </p>
                )}
              </div>
            )}

            <div className="mt-5">
              <div className="mb-2 text-xs font-medium text-slate-400">
                Background Theme
              </div>
              <ThemePicker activeThemeId={themeId} onSelect={setThemeId} />
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/10 pt-3.5 text-xs text-slate-400 sm:mt-5 sm:pt-4">
              {orientation.isTouchDevice ? (
                <>
                  <span>Right Thumb / Tap: Climb</span>
                  <span aria-hidden="true">·</span>
                  <span>Left Thumb: Focus Slow-Mo</span>
                </>
              ) : (
                <>
                  <span>Space / Click: Climb</span>
                  <span aria-hidden="true">·</span>
                  <span>Release: Dive</span>
                  <span aria-hidden="true">·</span>
                  <span>Shift / Right-Click: Slow-Mo Focus</span>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Solo Game Over Modal */}
      {!mp.room && soloScreen === 'gameover' && soloResult && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-3 safe-pad-hud md:p-4">
          <div className="max-h-[calc(100dvh-24px)] w-full max-w-md overflow-y-auto rounded-2xl border border-white/14 bg-[#0d1522]/90 p-5 text-center shadow-2xl backdrop-blur-xl sm:p-7">
            <div className="text-xs font-medium text-amber-300">
              {soloResult.isNewBest ? 'New Personal Best' : 'Run Complete'}
            </div>
            <div className="mt-2 font-display text-5xl font-bold tracking-tight text-white tabular-nums">
              {soloResult.score.toLocaleString()}
            </div>

            <div className="mt-6 grid grid-cols-3 divide-x divide-white/10 rounded-xl border border-white/10 bg-slate-950/50 py-3.5 tabular-nums">
              <div>
                <div className="text-[11px] text-slate-400">Distance</div>
                <div className="mt-0.5 font-display text-lg font-bold text-white">
                  {soloResult.distance.toLocaleString()}m
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Close Calls</div>
                <div className="mt-0.5 font-display text-lg font-bold text-amber-300">
                  {soloResult.grazes}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Peak Multi</div>
                <div className="mt-0.5 font-display text-lg font-bold text-white">
                  ×{soloResult.bestMultiplier}
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={startSoloRun}
                className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={handleExitToMenu}
                className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/6 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/12"
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multiplayer Lobby */}
      {mp.room && mp.room.phase === 'lobby' && (
        <MultiplayerLobby
          room={mp.room}
          selfId={mp.playerId}
          onSetMode={mp.setMode}
          onStartRace={mp.startRace}
          onLeave={mp.leaveRoom}
        />
      )}

      {/* Multiplayer Synchronized Countdown */}
      {mp.room && mp.room.phase === 'countdown' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-center">
          <div className="font-display text-8xl font-bold text-amber-300 drop-shadow-[0_6px_30px_rgba(245,158,11,0.5)] tabular-nums md:text-9xl">
            {mp.room.countdownRemaining}
          </div>
          <p className="mt-2 text-sm font-medium text-white/90 drop-shadow">
            Get ready — hold Space or Click on launch
          </p>
        </div>
      )}

      {/* Multiplayer Finish Podium */}
      {mp.room && mp.room.phase === 'finished' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-3 safe-pad-hud md:p-4">
          <div className="max-h-[calc(100dvh-24px)] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/14 bg-[#0d1522]/92 p-5 shadow-2xl backdrop-blur-xl sm:p-7">
            <div className="flex items-center justify-center gap-2 text-xs font-medium text-amber-300">
              <Trophy className="h-4 w-4" aria-hidden="true" />
              <span>
                {mp.room.mode === 'survival' ? 'Last Plane Flying Results' : '60s Blitz Results'}
              </span>
            </div>

            {sortedFinishPlayers[0] && (
              <h2 className="mt-2 text-center font-display text-3xl font-bold text-white">
                {sortedFinishPlayers[0].id === mp.playerId
                  ? 'You won the drift!'
                  : `${sortedFinishPlayers[0].name} wins`}
              </h2>
            )}

            <div className="mt-6 divide-y divide-white/8 overflow-hidden rounded-xl border border-white/10 bg-slate-950/50">
              {sortedFinishPlayers.map((player, index) => (
                <div
                  key={player.id}
                  className={`flex items-center justify-between px-4 py-3 text-sm tabular-nums ${
                    index === 0 ? 'bg-amber-400/10' : ''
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
                    <span className="truncate font-semibold text-white">
                      {player.name}
                      {player.id === mp.playerId ? ' (you)' : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-slate-300 shrink-0">
                    <span>{player.distance.toLocaleString()}m</span>
                    <span className="font-display text-sm font-bold text-amber-300">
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
                  className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Race Again</span>
                </button>
              ) : (
                <div className="flex h-11 flex-1 items-center justify-center rounded-xl border border-white/12 bg-white/5 text-xs font-medium text-slate-300">
                  Waiting for host to start rematch
                </div>
              )}

              {isHost && (
                <button
                  type="button"
                  onClick={mp.returnToLobby}
                  className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/6 px-4 text-sm font-medium text-white transition-colors hover:bg-white/12"
                >
                  Lobby
                </button>
              )}

              <button
                type="button"
                onClick={handleExitToMenu}
                className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/6 px-4 text-sm font-medium text-white transition-colors hover:bg-white/12"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Portrait-to-Landscape Blocker */}
      {orientation.needsRotate && (
        <RotateDeviceOverlay
          onTryLock={orientation.tryLockLandscape}
          lockSupported={orientation.lockSupported}
        />
      )}

      {/* Games & Concept Previews Gallery */}
      {galleryOpen && (
        <ArcadeGalleryModal
          activeGame={activeGame}
          onSelectGame={handleSelectGame}
          onClose={() => setGalleryOpen(false)}
        />
      )}
    </div>
  );
}
