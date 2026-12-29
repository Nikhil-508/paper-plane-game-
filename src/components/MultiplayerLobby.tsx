import { useState } from 'react';
import { Copy, Check, Users, Play, LogOut, Trophy } from 'lucide-react';
import type { RaceMode, RoomSnapshot } from '../shared/protocol';

interface MultiplayerLobbyProps {
  room: RoomSnapshot;
  selfId: string | null;
  onSetMode: (mode: RaceMode) => void;
  onStartRace: () => void;
  onLeave: () => void;
}

export function MultiplayerLobby({
  room,
  selfId,
  onSetMode,
  onStartRace,
  onLeave,
}: MultiplayerLobbyProps) {
  const [copiedMode, setCopiedMode] = useState<'none' | 'code' | 'link'>('none');
  const isHost = room.hostId === selfId;
  const isInbox = room.gameType === 'inbox';
  const isStack = room.gameType === 'stack';
  const isPrivateDevPreview =
    typeof window !== 'undefined' && window.location.hostname.includes('ais-dev-');

  const writeClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

  const copyRoomCode = async () => {
    if (await writeClipboard(room.code)) {
      setCopiedMode('code');
      window.setTimeout(() => setCopiedMode('none'), 1800);
    }
  };

  const copyInviteLink = async () => {
    const shareUrl = `${window.location.origin}/?game=${room.gameType}&room=${room.code}`;
    if (await writeClipboard(shareUrl)) {
      setCopiedMode('link');
      window.setTimeout(() => setCopiedMode('none'), 1800);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-3 safe-pad-hud md:p-4">
      <div className="max-h-[calc(100dvh-24px)] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/14 bg-[#0d1522]/88 p-4 text-slate-100 shadow-2xl backdrop-blur-xl sm:p-6 md:p-8">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4 sm:pb-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <Users className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>
                {isStack
                  ? 'Stack Rush Room'
                  : isInbox
                  ? 'Inbox Zero Blitz Room'
                  : 'Deadline Drift Room'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {room.players.length}/6 {isInbox || isStack ? 'players' : 'pilots'}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-3xl font-bold tracking-[0.14em] text-white tabular-nums">
                {room.code}
              </h2>
              <button
                type="button"
                onClick={copyRoomCode}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/14 bg-white/6 px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 whitespace-nowrap shrink-0"
              >
                {copiedMode === 'code' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Code copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy code</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={copyInviteLink}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/14 bg-white/6 px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 whitespace-nowrap shrink-0"
              >
                {copiedMode === 'link' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Link copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy link</span>
                  </>
                )}
              </button>
            </div>
            {isPrivateDevPreview && (
              <p className="mt-2.5 text-xs leading-relaxed text-amber-200/90">
                This editor preview URL is private to your account. Publish or share the app first, then have both players open the shared URL and join with code {room.code}.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onLeave}
            aria-label="Leave room"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/12 bg-white/5 text-slate-300 transition-colors hover:bg-white/12 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5">
          <div className="mb-2.5 flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Race Format</span>
            {!isHost && <span>Host chooses mode</span>}
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-950/60 p-1 border border-white/8">
            <button
              type="button"
              disabled={!isHost}
              onClick={() => onSetMode('survival')}
              className={`cursor-pointer rounded-lg px-3 py-2.5 text-left transition-colors disabled:cursor-default ${
                room.mode === 'survival'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:bg-white/6'
              }`}
            >
              <div className="text-xs font-bold">
                {isStack
                  ? 'Classic Tower'
                  : isInbox
                  ? '3-Strike Survival'
                  : 'Last Plane Flying'}
              </div>
              <div
                className={`mt-0.5 text-[11px] ${
                  room.mode === 'survival' ? 'text-slate-900/80' : 'text-slate-400'
                }`}
              >
                {isStack
                  ? '3 slipped pieces eliminates'
                  : isInbox
                  ? '3 misses or overflows eliminates'
                  : 'One crash eliminates'}
              </div>
            </button>

            <button
              type="button"
              disabled={!isHost}
              onClick={() => onSetMode('blitz')}
              className={`cursor-pointer rounded-lg px-3 py-2.5 text-left transition-colors disabled:cursor-default ${
                room.mode === 'blitz'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:bg-white/6'
              }`}
            >
              <div className="text-xs font-bold">
                {isStack ? '60s Tower Blitz' : '60s Score Blitz'}
              </div>
              <div
                className={`mt-0.5 text-[11px] ${
                  room.mode === 'blitz' ? 'text-slate-900/80' : 'text-slate-400'
                }`}
              >
                {isStack
                  ? 'Highest score before buzzer'
                  : isInbox
                  ? 'Clear fast, top score wins'
                  : 'Instant respawn, top score wins'}
              </div>
            </button>
          </div>
        </div>

        <div className="mt-6">
          <div className="mb-2.5 text-xs font-medium text-slate-400">
            {isInbox || isStack ? 'Connected Players' : 'Connected Pilots'}
          </div>
          <ul className="divide-y divide-white/8 rounded-xl border border-white/10 bg-slate-950/40">
            {room.players.map((player) => (
              <li
                key={player.id}
                className="flex items-center justify-between px-4 py-2.5 text-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white/20"
                    style={{ backgroundColor: player.color }}
                  />
                  <span className="truncate font-medium text-white">
                    {player.name}
                    {player.id === selfId ? ' (you)' : ''}
                  </span>
                </div>
                <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                  {player.isHost ? 'Host' : 'Ready'}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-6 flex items-center justify-between gap-4">
          <p className="text-xs leading-relaxed text-slate-400">
            {isStack
              ? 'Same seeded mugs, coasters & journals. Every 3 Perfects sends a wind gust at the leader.'
              : isInbox
              ? 'Same seeded conveyor belt for everyone. Every 8-streak sends 2 spam cards to the leader.'
              : 'Everyone flies the exact same seeded skyline with live ghost planes.'}
          </p>

          {isHost ? (
            <button
              type="button"
              onClick={onStartRace}
              className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-amber-400 px-5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 whitespace-nowrap shrink-0"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>{isStack ? 'Start Stack' : isInbox ? 'Start Blitz' : 'Start Race'}</span>
            </button>
          ) : (
            <div className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/12 bg-white/5 px-4 text-xs font-medium text-slate-300 whitespace-nowrap shrink-0">
              <Trophy className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>Waiting for host</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
