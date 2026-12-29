import { useState } from 'react';
import { Maximize2, Heart } from 'lucide-react';
import type { GameConcept } from '../data/concepts';

interface ConceptCardProps {
  concept: GameConcept;
  featured?: boolean;
  isFavorite: boolean;
  onInspect: (concept: GameConcept) => void;
  onToggleFavorite: (id: string) => void;
}

export function ConceptCard({
  concept,
  featured = false,
  isFavorite,
  onInspect,
  onToggleFavorite,
}: ConceptCardProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-2xl bg-[#111318] border border-white/8 transition-colors duration-200 hover:border-white/18 ${
        featured ? 'lg:col-span-2' : ''
      }`}
    >
      <div className="relative overflow-hidden bg-[#171a21]">
        <button
          type="button"
          onClick={() => onInspect(concept)}
          aria-label={`Inspect ${concept.title} screenshot`}
          className="relative block w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-inset"
        >
          <div className={featured ? 'aspect-[16/9] lg:aspect-[21/9]' : 'aspect-video'}>
            {!imageError ? (
              <img
                src={concept.image}
                alt={`${concept.title} sample gameplay screen`}
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className={`h-full w-full object-cover ${
                  concept.objectPosition ?? 'object-center'
                } transition-transform duration-300 ease-out group-hover:scale-[1.02]`}
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#191d26] to-[#0e1015] p-8 text-center">
                <span className="font-display text-xl font-semibold text-zinc-200">
                  {concept.title}
                </span>
                <span className="mt-1 text-sm text-zinc-400">
                  Preview image unavailable
                </span>
              </div>
            )}
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent opacity-60 transition-opacity duration-200 group-hover:opacity-80"
          />

          <span className="pointer-events-none absolute bottom-4 right-4 inline-flex items-center gap-2 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-medium text-zinc-100 backdrop-blur-sm transition-opacity duration-200 opacity-90 group-hover:opacity-100">
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Expand</span>
          </span>
        </button>
      </div>

      <div className="flex flex-1 flex-col justify-between p-6">
        <div>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 tabular-nums">
                <span>{concept.index}</span>
                <span aria-hidden="true">·</span>
                <span>{concept.categoryLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{concept.roundLength}</span>
              </div>
              <h2
                className={`mt-1.5 font-display font-semibold tracking-tight text-zinc-100 ${
                  featured ? 'text-2xl md:text-[28px]' : 'text-xl'
                }`}
              >
                {concept.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => onToggleFavorite(concept.id)}
              aria-label={
                isFavorite
                  ? `Remove ${concept.title} from favorites`
                  : `Save ${concept.title} as favorite`
              }
              aria-pressed={isFavorite}
              className={`shrink-0 inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                isFavorite
                  ? 'border-amber-400/50 bg-amber-400/12 text-amber-300'
                  : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/20 hover:text-zinc-200'
              }`}
            >
              <Heart
                className="h-4 w-4"
                fill={isFavorite ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
            </button>
          </div>

          <p className="mt-3 max-w-[68ch] text-[15px] leading-relaxed text-zinc-300">
            {concept.summary}
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-white/6 pt-4 text-xs text-zinc-400">
          <div className="flex items-center gap-3">
            <span>{concept.controls}</span>
            <span aria-hidden="true">·</span>
            <div className="flex items-center gap-1.5" aria-label="Color palette">
              {concept.palette.map((hex) => (
                <span
                  key={hex}
                  title={hex}
                  style={{ backgroundColor: hex }}
                  className="h-2.5 w-2.5 rounded-full ring-1 ring-white/15"
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onInspect(concept)}
            className="whitespace-nowrap shrink-0 font-medium text-amber-400 hover:text-amber-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded"
          >
            View full screen
          </button>
        </div>
      </div>
    </article>
  );
}
