import { BACKGROUND_THEMES, type ThemeId } from '../game/themes';

interface ThemePickerProps {
  activeThemeId: ThemeId;
  onSelect: (id: ThemeId) => void;
  compact?: boolean;
}

export function ThemePicker({
  activeThemeId,
  onSelect,
  compact = false,
}: ThemePickerProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Skyline background theme"
      className={
        compact
          ? 'flex flex-col gap-1.5'
          : 'grid grid-cols-2 gap-2 sm:grid-cols-4'
      }
    >
      {BACKGROUND_THEMES.map((theme) => {
        const selected = theme.id === activeThemeId;
        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(theme.id);
            }}
            className={`group flex cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              selected
                ? 'border-amber-400/75 bg-amber-400/14 text-white'
                : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/25 hover:text-white'
            }`}
          >
            <span
              aria-hidden="true"
              className="h-5 w-5 shrink-0 rounded-full ring-1 ring-white/25"
              style={{
                background: `linear-gradient(135deg, ${theme.swatch[0]} 0%, ${theme.swatch[1]} 52%, ${theme.swatch[2]} 100%)`,
              }}
            />
            <span className="truncate text-xs font-medium whitespace-nowrap">
              {theme.name}
            </span>
          </button>
        );
      })}
    </div>
  );
}
