import { Volume2, VolumeX, LogOut, Zap } from 'lucide-react';
import type { LiveHudSnapshot } from './DeadlineDriftCanvas';
import type { PlayerSummary, RaceMode } from '../shared/protocol';

interface GameHudProps {
  hud: LiveHudSnapshot;
  isMultiplayer: boolean;
  raceMode: RaceMode;
  blitzTimeLeftSec: number | null;
  muted: boolean;
  selfId: string | null;
  standings: PlayerSummary[];
  onToggleMute: () => void;
  onExit: () => void;
  onFocusPress: (pressed: boolean) => void;
}

export function GameHud({
  hud,
  isMultiplayer,
  raceMode,
  blitzTimeLeftSec,
  muted,
  selfId,
  standings,
  onToggleMute,
  onExit,
  onFocusPress,
}: GameHudProps) {
  const formatClock = (seconds: number) => {
    const clamped = Math.max(0, Math.ceil(seconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 md:p-7">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-4xl font-bold tracking-tight text-white tabular-nums drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)] md:text-5xl">
              {hud.score.toLocaleString()}
            </span>
            <span
              className={`font-display text-xl font-bold tabular-nums transition-colors ${
                hud.multiplier >= 4 ? 'text-amber-300' : 'text-amber-400/90'
              }`}
            >
              ×{hud.multiplier}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2.5 text-xs font-medium text-slate-200/85 tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.55)]">
            <span>{hud.distance.toLocaleString()} m</span>
            <span aria-hidden="true">·</span>
            <span>{hud.grazes} close calls</span>
            <span aria-hidden="true">·</span>
            <span>{hud.speedKph} kph</span>
          </div>
        </div>

        <div className="flex flex-col items-end gap-3">
          <div className="pointer-events-auto flex items-center gap-2">
            {isMultiplayer && raceMode === 'blitz' && blitzTimeLeftSec !== null && (
              <div className="rounded-lg border border-white/15 bg-slate-950/65 px-3.5 py-2 font-display text-lg font-bold tracking-tight text-amber-300 tabular-nums backdrop-blur-md">
                {formatClock(blitzTimeLeftSec)}
              </div>
            )}

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-slate-950/55 text-slate-100 backdrop-blur-md transition-colors hover:bg-slate-900/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onExit}
              aria-label="Leave race"
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/55 px-3 text-xs font-medium text-slate-100 backdrop-blur-md transition-colors hover:bg-slate-900/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Menu</span>
            </button>
          </div>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onFocusPress(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onFocusPress(false);
            }}
            onPointerLeave={() => onFocusPress(false)}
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
        </div>
      </div>

      <div className="flex items-end justify-between gap-4">
        {isMultiplayer && standings.length > 0 ? (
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
                      <span className="truncate">{isSelf ? `${p.name} (you)` : p.name}</span>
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
          <div className="text-xs font-medium text-slate-200/70 drop-shadow-[0_1px_4px_rgba(0,0,0,0.6)]">
            Hold Space or Click to climb · Release to dive
          </div>
        )}

        {isMultiplayer && !hud.alive && raceMode === 'survival' && (
          <div className="rounded-lg border border-amber-400/35 bg-slate-950/75 px-4 py-2 text-xs font-medium text-amber-200 backdrop-blur-md">
            Spectating surviving pilots
          </div>
        )}
      </div>
    </div>
  );
}
