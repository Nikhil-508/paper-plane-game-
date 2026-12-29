import { useEffect, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Heart } from 'lucide-react';
import type { GameConcept } from '../data/concepts';

interface ConceptLightboxProps {
  concept: GameConcept;
  position: number;
  total: number;
  isFavorite: boolean;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleFavorite: (id: string) => void;
}

export function ConceptLightbox({
  concept,
  position,
  total,
  isFavorite,
  onClose,
  onPrev,
  onNext,
  onToggleFavorite,
}: ConceptLightboxProps) {
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [concept.id]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      } else if (event.key === 'ArrowLeft') {
        onPrev();
      } else if (event.key === 'ArrowRight') {
        onNext();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, onPrev, onNext]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lightbox-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 p-4 md:p-8 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#111318]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-white/8 px-5 py-3.5 md:px-6">
          <div className="flex min-w-0 items-center gap-3 text-xs text-zinc-400 tabular-nums">
            <span className="whitespace-nowrap shrink-0">
              {position} of {total}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{concept.subtitle}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleFavorite(concept.id)}
              aria-pressed={isFavorite}
              className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                isFavorite
                  ? 'border-amber-400/50 bg-amber-400/12 text-amber-300'
                  : 'border-white/10 bg-white/[0.03] text-zinc-200 hover:border-white/25'
              }`}
            >
              <Heart
                className="h-3.5 w-3.5"
                fill={isFavorite ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
              <span>{isFavorite ? 'Saved' : 'Save pick'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close full-screen preview"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-zinc-200 transition-colors hover:border-white/25 hover:bg-white/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 items-center justify-center bg-[#090a0d]">
          {!imageError ? (
            <img
              src={concept.image}
              alt={`${concept.title} full-resolution concept screenshot`}
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="max-h-[62vh] w-full object-contain"
            />
          ) : (
            <div className="flex h-72 w-full items-center justify-center text-sm text-zinc-400">
              Preview image unavailable
            </div>
          )}

          {total > 1 && (
            <>
              <button
                type="button"
                onClick={onPrev}
                aria-label="Previous concept"
                className="absolute left-3 top-1/2 -translate-y-1/2 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/70 text-zinc-100 border border-white/15 transition-colors hover:bg-black/90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onNext}
                aria-label="Next concept"
                className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/70 text-zinc-100 border border-white/15 transition-colors hover:bg-black/90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        <div className="grid gap-4 border-t border-white/8 bg-[#111318] px-5 py-5 md:grid-cols-[1.5fr_1fr] md:px-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 tabular-nums">
              <span>{concept.index}</span>
              <span aria-hidden="true">·</span>
              <span>{concept.categoryLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{concept.roundLength}</span>
              <span aria-hidden="true">·</span>
              <span>{concept.controls}</span>
            </div>
            <h2
              id="lightbox-title"
              className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-zinc-100"
            >
              {concept.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-300">
              {concept.summary}
            </p>
          </div>

          <div className="flex flex-col justify-between gap-3 md:border-l md:border-white/8 md:pl-6">
            <div>
              <p className="text-xs font-medium text-zinc-400">Why it hooks players</p>
              <p className="mt-1 text-sm leading-relaxed text-zinc-200">
                {concept.hook}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span>Palette</span>
              <span aria-hidden="true">·</span>
              <div className="flex items-center gap-1.5">
                {concept.palette.map((hex) => (
                  <span
                    key={hex}
                    title={hex}
                    style={{ backgroundColor: hex }}
                    className="h-3.5 w-3.5 rounded-full ring-1 ring-white/20"
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
