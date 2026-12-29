import { useEffect, useState } from 'react';
import { Volume2, VolumeX, LogOut, Zap, Palette, ArrowUp } from 'lucide-react';
import type { LiveHudSnapshot } from './DeadlineDriftCanvas';
import type { BackgroundTheme, ThemeId } from '../game/themes';
import type { PlayerSummary, RaceMode } from '../shared/protocol';
import { ThemePicker } from './ThemePicker';

interface GameHudProps {
  hud: LiveHudSnapshot;
  theme: BackgroundTheme;
  isTouchDevice: boolean;
  isShortLandscape: boolean;
  isMultiplayer: boolean;
  raceMode: RaceMode;
  blitzTimeLeftSec: number | null;
  muted: boolean;
  selfId: string | null;
  standings: PlayerSummary[];
  onSelectTheme: (id: ThemeId) => void;
  onToggleMute: () => void;
  onExit: () => void;
  onFocusPress: (pressed: boolean) => void;
  onClimbPress: (pressed: boolean) => void;
}

export function GameHud({
  hud,
  theme,
  isTouchDevice,
  isShortLandscape,
  isMultiplayer,
  raceMode,
  blitzTimeLeftSec,
  muted,
  selfId,
  standings,
  onSelectTheme,
  onToggleMute,
  onExit,
  onFocusPress,
  onClimbPress,
}: GameHudProps) {
  const [themeOpen, setThemeOpen] = useState(false);
  const [climbHeld, setClimbHeld] = useState(false);

  // Always release mobile climb/focus inputs if HUD unmounts or player crashes
  useEffect(() => {
    return () => {
      onClimbPress(false);
      onFocusPress(false);
    };
  }, [onClimbPress, onFocusPress]);

  useEffect(() => {
    if (!hud.alive) {
      setClimbHeld(false);
      onClimbPress(false);
      onFocusPress(false);
    }
  }, [hud.alive, onClimbPress, onFocusPress]);

  const formatClock = (seconds: number) => {
    const clamped = Math.max(0, Math.ceil(seconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const safeCapture = (target: HTMLButtonElement, pointerId: number) => {
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // Some mobile browsers throw when capture is unavailable
    }
  };

  const handleClimbDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    safeCapture(e.currentTarget, e.pointerId);
    setClimbHeld(true);
    onClimbPress(true);
  };

  const handleClimbUp = (e?: React.SyntheticEvent<HTMLButtonElement>) => {
    e?.stopPropagation();
    setClimbHeld(false);
    onClimbPress(false);
  };

  const handleFocusDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    safeCapture(e.currentTarget, e.pointerId);
    onFocusPress(true);
  };

  const handleFocusUp = (e?: React.SyntheticEvent<HTMLButtonElement>) => {
    e?.stopPropagation();
    onFocusPress(false);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between safe-pad-hud md:p-7">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col">
          <div className="flex items-baseline gap-2.5">
            <span
              className={`font-display font-bold tracking-tight tabular-nums ${
                isShortLandscape ? 'text-2xl sm:text-3xl' : 'text-4xl md:text-5xl'
              } ${theme.hudTextClass} ${
                theme.isLight
                  ? 'drop-shadow-[0_1px_6px_rgba(255,255,255,0.45)]'
                  : 'drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]'
              }`}
            >
              {hud.score.toLocaleString()}
            </span>
            <span
              className={`font-display font-bold tabular-nums transition-colors ${
                isShortLandscape ? 'text-base' : 'text-xl'
              } ${
                theme.isLight
                  ? 'text-amber-700'
                  : hud.multiplier >= 4
                  ? 'text-amber-300'
                  : 'text-amber-400/90'
              }`}
            >
              ×{hud.multiplier}
            </span>
          </div>
          <div
            className={`mt-0.5 flex items-center gap-2 text-[11px] font-medium tabular-nums sm:text-xs ${
              theme.hudMutedClass
            } ${theme.isLight ? '' : 'drop-shadow-[0_1px_4px_rgba(0,0,0,0.55)]'}`}
          >
            <span>{hud.distance.toLocaleString()} m</span>
            <span aria-hidden="true">·</span>
            <span>{hud.grazes} grazes</span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">{hud.speedKph} kph</span>
          </div>
        </div>

        {/* Center compact standings chip for phone landscape multiplayer */}
        {isMultiplayer && isShortLandscape && standings.length > 0 && (
          <div className="hidden max-w-[260px] items-center gap-3 overflow-hidden rounded-lg border border-white/12 bg-slate-950/58 px-3 py-1.5 text-[11px] text-slate-200 backdrop-blur-md sm:flex">
            {standings.slice(0, 3).map((p, idx) => (
              <div
                key={p.id}
                className={`flex min-w-0 items-center gap-1.5 tabular-nums ${
                  !p.alive ? 'opacity-40 line-through' : ''
                }`}
              >
                <span className="text-slate-400">{idx + 1}</span>
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: p.color }}
                />
                <span className="max-w-[54px] truncate font-medium">
                  {p.id === selfId ? 'You' : p.name}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col items-end gap-2.5">
          <div className="pointer-events-auto relative flex items-center gap-2">
            {isMultiplayer && raceMode === 'blitz' && blitzTimeLeftSec !== null && (
              <div className="rounded-lg border border-white/15 bg-slate-950/65 px-3 py-2 font-display text-sm font-bold tracking-tight text-amber-300 tabular-nums backdrop-blur-md sm:text-lg">
                {formatClock(blitzTimeLeftSec)}
              </div>
            )}

            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setThemeOpen((open) => !open)}
              aria-label="Change background theme"
              aria-expanded={themeOpen}
              className={`inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 md:h-10 md:w-10 ${
                themeOpen
                  ? 'border-amber-400/60 bg-slate-900/90 text-amber-300'
                  : 'border-white/15 bg-slate-950/55 text-slate-100 hover:bg-slate-900/80'
              }`}
            >
              <Palette className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-slate-950/55 text-slate-100 backdrop-blur-md transition-colors hover:bg-slate-900/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 md:h-10 md:w-10"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onExit}
              aria-label="Leave race"
              className="inline-flex h-11 min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/55 px-3 text-xs font-medium text-slate-100 backdrop-blur-md transition-colors hover:bg-slate-900/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 md:h-10"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Menu</span>
            </button>

            {themeOpen && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute right-0 top-12 z-30 w-44 rounded-xl border border-white/14 bg-[#0c1421]/92 p-2 shadow-2xl backdrop-blur-xl"
              >
                <div className="mb-1.5 px-1 text-[11px] font-medium text-slate-400">
                  Background Theme
                </div>
                <ThemePicker
                  activeThemeId={theme.id}
                  compact
                  onSelect={(id) => {
                    onSelectTheme(id);
                    setThemeOpen(false);
                  }}
                />
              </div>
            )}
          </div>

          {/* Desktop top-right Focus meter */}
          {!isTouchDevice && (
            <button
              type="button"
              onPointerDown={handleFocusDown}
              onPointerUp={handleFocusUp}
              onPointerCancel={handleFocusUp}
              onPointerLeave={handleFocusUp}
              className={`pointer-events-auto flex w-44 cursor-pointer flex-col gap-1.5 rounded-lg border px-3 py-2 backdrop-blur-md transition-colors ${
                hud.slowMoActive
                  ? 'border-sky-300/60 bg-sky-950/75'
                  : 'border-white/12 bg-slate-950/50 hover:border-white/25'
              }`}
            >
              <div className="flex w-full items-center justify-between text-[11px] font-medium text-slate-200">
                <span className="inline-flex items-center gap-1">
                  <Zap
                    className={`h-3 w-3 ${hud.slowMoActive ? 'text-sky-300' : 'text-amber-300'}`}
                    aria-hidden="true"
                  />
                  <span>Focus</span>
                </span>
                <span className="tabular-nums text-slate-300">
                  {hud.slowMoActive ? 'ACTIVE' : 'SHIFT'}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hud.slowMoActive
                      ? 'bg-sky-300'
                      : hud.focus >= 20
                      ? 'bg-amber-400'
                      : 'bg-slate-400/60'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, hud.focus))}%` }}
                />
              </div>
            </button>
          )}
        </div>
      </div>

      {/* Bottom Zone: Touch dual-thumb controls on mobile OR Standings/Hints on desktop */}
      {isTouchDevice && hud.alive ? (
        <div className="flex items-end justify-between gap-4">
          {/* Left Thumb: Focus Slow-Mo */}
          <button
            type="button"
            onPointerDown={handleFocusDown}
            onPointerUp={handleFocusUp}
            onPointerCancel={handleFocusUp}
            onLostPointerCapture={handleFocusUp}
            onTouchEnd={handleFocusUp}
            onTouchCancel={handleFocusUp}
            aria-label="Hold for Focus slow motion"
            className={`pointer-events-auto flex min-h-[60px] min-w-[104px] touch-none cursor-pointer flex-col justify-between rounded-2xl border px-3.5 py-2.5 backdrop-blur-md transition-transform active:scale-[0.96] ${
              hud.slowMoActive
                ? 'border-sky-300/80 bg-sky-500/30 text-sky-100'
                : hud.focus >= 20
                ? 'border-white/25 bg-slate-950/60 text-white'
                : 'border-white/12 bg-slate-950/40 text-slate-400'
            }`}
          >
            <div className="flex w-full items-center justify-between gap-2 text-xs font-bold tracking-wide">
              <span className="inline-flex items-center gap-1">
                <Zap
                  className={`h-3.5 w-3.5 ${
                    hud.slowMoActive ? 'text-sky-200' : 'text-amber-300'
                  }`}
                  aria-hidden="true"
                />
                <span>FOCUS</span>
              </span>
              <span className="text-[10px] font-medium tabular-nums">
                {hud.focus}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/18">
              <div
                className={`h-full transition-[width] duration-75 ${
                  hud.slowMoActive
                    ? 'bg-sky-300'
                    : hud.focus >= 20
                    ? 'bg-amber-400'
                    : 'bg-slate-400/50'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, hud.focus))}%` }}
              />
            </div>
          </button>

          {isMultiplayer && !hud.alive && raceMode === 'survival' && (
            <div className="rounded-lg border border-amber-400/35 bg-slate-950/75 px-3.5 py-1.5 text-xs font-medium text-amber-200 backdrop-blur-md">
              Spectating
            </div>
          )}

          {/* Right Thumb: Hold to Climb */}
          <button
            type="button"
            onPointerDown={handleClimbDown}
            onPointerUp={handleClimbUp}
            onPointerCancel={handleClimbUp}
            onLostPointerCapture={handleClimbUp}
            onTouchEnd={handleClimbUp}
            onTouchCancel={handleClimbUp}
            aria-label="Hold to climb, release to dive"
            className={`pointer-events-auto flex min-h-[68px] min-w-[116px] touch-none cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border px-4 py-2.5 backdrop-blur-md transition-all active:scale-[0.95] ${
              climbHeld
                ? 'border-amber-300 bg-amber-400/90 text-slate-950 shadow-[0_0_24px_rgba(245,158,11,0.45)]'
                : 'border-amber-300/45 bg-slate-950/60 text-amber-200'
            }`}
          >
            <ArrowUp className="h-5 w-5" strokeWidth={2.6} aria-hidden="true" />
            <span className="text-[11px] font-bold tracking-[0.1em]">CLIMB</span>
          </button>
        </div>
      ) : (
        <div className="flex items-end justify-between gap-4">
          {isMultiplayer && standings.length > 0 && !isShortLandscape ? (
            <div className="w-60 rounded-xl border border-white/12 bg-slate-950/58 p-3 backdrop-blur-md">
              <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-slate-300">
                <span>Live Standings</span>
                <span className="tabular-nums">
                  {standings.filter((p) => p.alive).length}/{standings.length} flying
                </span>
              </div>
              <div className="space-y-1.5">
                {standings.slice(0, 6).map((p, idx) => {
                  const isSelf = p.id === selfId;
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-2 text-xs tabular-nums ${
                        !p.alive ? 'opacity-45 line-through' : ''
                      } ${isSelf ? 'font-semibold text-white' : 'text-slate-200'}`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="w-3 text-slate-400">{idx + 1}</span>
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="truncate">
                          {isSelf ? `${p.name} (you)` : p.name}
                        </span>
                      </div>
                      <span className="shrink-0 text-slate-300">
                        {p.score.toLocaleString()}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div
              className={`text-xs font-medium ${
                theme.isLight
                  ? 'text-slate-800/80'
                  : 'text-slate-200/70 drop-shadow-[0_1px_4px_rgba(0,0,0,0.6)]'
              }`}
            >
              Hold Space or Click to climb · Release to dive
            </div>
          )}

          {isMultiplayer && !hud.alive && raceMode === 'survival' && (
            <div className="rounded-lg border border-amber-400/35 bg-slate-950/75 px-4 py-2 text-xs font-medium text-amber-200 backdrop-blur-md">
              Spectating surviving pilots
            </div>
          )}
        </div>
      )}
    </div>
  );
}
