import { useState } from 'react';
import { X, Play, ZoomIn, Gamepad2 } from 'lucide-react';
import type { GameType } from '../shared/protocol';

import inboxZeroImg from '../assets/images/inbox_zero_sample_1798519700422.jpg';
import deadlineDriftImg from '../assets/images/deadline_drift_sample_1798519697881.jpg';
import coffeeCupImg from '../assets/images/coffee_cup_relay_concept_1798539639750.jpg';
import shredderPanicImg from '../assets/images/shredder_panic_concept_1798539639946.jpg';
import bugSquashImg from '../assets/images/bug_squash_arena_concept_1798539640546.jpg';
import stackRushImg from '../assets/images/stack_rush_sample_1798519699034.jpg';
import safeCrackerImg from '../assets/images/safe_cracker_sample_1798519700620.jpg';
import ricochetBreachImg from '../assets/images/ricochet_breach_sample_1798519700869.jpg';

interface ConceptEntry {
  id: string;
  title: string;
  summary: string;
  players: string;
  image: string;
}

const PLAYABLE_GAMES: {
  id: GameType;
  title: string;
  summary: string;
  players: string;
  image: string;
}[] = [
  {
    id: 'stack',
    title: 'Stack Rush',
    summary: 'Drop espresso mugs, wooden coasters, and journals onto a swaying tower. 3× Perfects send a wind gust.',
    players: 'Solo · 2–6P Multiplayer',
    image: stackRushImg,
  },
  {
    id: 'inbox',
    title: 'Inbox Zero Blitz',
    summary: 'Sort moving mail off the conveyor belt into Urgent, Approve, and Spam chutes. Freeze the belt with snowflakes.',
    players: 'Solo · 2–6P Multiplayer',
    image: inboxZeroImg,
  },
  {
    id: 'drift',
    title: 'Deadline Drift',
    summary: 'Glide a paper plane through glass towers, graze edges for sparks, and race live ghost planes.',
    players: 'Solo · 2–6P Multiplayer',
    image: deadlineDriftImg,
  },
];

const UPCOMING_CONCEPTS: ConceptEntry[] = [
  {
    id: 'coffee',
    title: 'Coffee Cup Relay',
    summary: 'Slide a brimming espresso cup past wet-floor cones and rolling chairs. Bump rivals to splash their tray.',
    players: '2–6P Race',
    image: coffeeCupImg,
  },
  {
    id: 'shredder',
    title: 'Shredder Panic',
    summary: 'Let red confidential memos shred while pulling green contracts into the safe tray as speed climbs.',
    players: 'Solo · 2–6P Duel',
    image: shredderPanicImg,
  },
  {
    id: 'bugs',
    title: 'Bug Squash Arena',
    summary: 'Race on a shared office whiteboard to tap scurrying clockwork bugs while dodging golden butterflies.',
    players: '2–6P Arena',
    image: bugSquashImg,
  },
  {
    id: 'safe',
    title: 'Safe Cracker',
    summary: 'Crack spinning brass vault locks faster than rivals and jam opponents with clean streaks.',
    players: '2–6P Duel',
    image: safeCrackerImg,
  },
  {
    id: 'ricochet',
    title: 'Ricochet Breach',
    summary: 'Top-down bank-shot arena bouncing pucks off glass walls until one player remains.',
    players: '2–6P Arena',
    image: ricochetBreachImg,
  },
];

interface ArcadeGalleryModalProps {
  activeGame: GameType;
  onSelectGame: (game: GameType) => void;
  onClose: () => void;
}

export function ArcadeGalleryModal({
  activeGame,
  onSelectGame,
  onClose,
}: ArcadeGalleryModalProps) {
  const [zoomed, setZoomed] = useState<{ title: string; summary: string; image: string } | null>(
    null
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="arcade-gallery-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 safe-pad-hud backdrop-blur-md md:p-6"
    >
      <div className="flex max-h-[calc(100dvh-24px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/14 bg-[#0d1420]/96 text-slate-100 shadow-2xl md:max-h-[calc(100dvh-48px)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4 md:px-7">
          <div className="flex items-center gap-2.5 min-w-0">
            <Gamepad2 className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
            <h2
              id="arcade-gallery-title"
              className="truncate font-display text-lg font-bold tracking-tight text-white md:text-xl"
            >
              Breakroom Arcade · Games & Concepts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close gallery"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/12 bg-white/6 text-slate-200 transition-colors hover:bg-white/14 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto px-5 py-5 md:px-7 md:py-6">
          {/* Playable Now */}
          <div>
            <div className="mb-3 text-xs font-semibold text-amber-300">Playable Now</div>
            <div className="grid gap-4 md:grid-cols-3">
              {PLAYABLE_GAMES.map((game) => {
                const isCurrent = activeGame === game.id;
                return (
                  <div
                    key={game.id}
                    className={`overflow-hidden rounded-xl border transition-colors ${
                      isCurrent
                        ? 'border-amber-400/60 bg-slate-900/90'
                        : 'border-white/10 bg-slate-900/55 hover:border-white/25'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setZoomed(game)}
                      className="group relative block aspect-[16/9] w-full cursor-pointer overflow-hidden bg-slate-950 text-left"
                    >
                      <img
                        src={game.image}
                        alt={`${game.title} preview`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      <span className="absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-950/65 text-white opacity-0 transition-opacity group-hover:opacity-100">
                        <ZoomIn className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </button>
                    <div className="flex items-start justify-between gap-4 p-4">
                      <div className="min-w-0">
                        <h3 className="font-display text-lg font-bold text-white">{game.title}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-300">{game.summary}</p>
                        <div className="mt-2 text-[11px] text-slate-400">{game.players}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectGame(game.id);
                          onClose();
                        }}
                        className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-amber-400 px-4 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300 whitespace-nowrap"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span>{isCurrent ? 'Resume' : 'Play'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Upcoming Multiplayer Concepts */}
          <div className="mt-8">
            <div className="mb-3 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-200">Upcoming Game Concepts</span>
              <span className="text-slate-400">Tap any image to inspect full size</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {UPCOMING_CONCEPTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setZoomed(item)}
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-white/10 bg-slate-900/55 text-left transition-colors hover:border-amber-400/50"
                >
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-950">
                    <img
                      src={item.image}
                      alt={`${item.title} concept art`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                    <span className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-md bg-slate-950/65 text-white opacity-0 transition-opacity group-hover:opacity-100">
                      <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col p-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-white">{item.title}</h3>
                      <span className="shrink-0 text-[11px] text-slate-400">{item.players}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">{item.summary}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Full-Size Image Lightbox */}
      {zoomed && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomed(null)}
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl overflow-hidden rounded-2xl border border-white/15 bg-[#0d1420] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-white">{zoomed.title}</h3>
                <p className="truncate text-xs text-slate-400">{zoomed.summary}</p>
              </div>
              <button
                type="button"
                onClick={() => setZoomed(null)}
                aria-label="Close preview"
                className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/12 bg-white/8 text-white hover:bg-white/16"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <img
              src={zoomed.image}
              alt={`${zoomed.title} full concept preview`}
              referrerPolicy="no-referrer"
              className="max-h-[76dvh] w-full object-contain bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
}
