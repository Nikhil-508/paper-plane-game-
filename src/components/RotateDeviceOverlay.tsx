import { useState } from 'react';
import { Smartphone, Maximize2 } from 'lucide-react';

interface RotateDeviceOverlayProps {
  onTryLock: () => Promise<boolean>;
  lockSupported: boolean;
}

export function RotateDeviceOverlay({
  onTryLock,
  lockSupported,
}: RotateDeviceOverlayProps) {
  const [hint, setHint] = useState<string | null>(null);

  const handleLockClick = async () => {
    const ok = await onTryLock();
    if (!ok) {
      setHint('Turn off rotation lock and tilt your phone sideways to play.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rotate-title"
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-[#0c1421]/95 px-6 text-center backdrop-blur-xl"
    >
      <div className="flex h-24 w-24 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-400/10">
        <Smartphone
          className="h-12 w-12 text-amber-300 animate-phone-tilt"
          strokeWidth={1.6}
          aria-hidden="true"
        />
      </div>

      <h2
        id="rotate-title"
        className="mt-6 font-display text-2xl font-bold tracking-tight text-white"
      >
        Rotate to landscape
      </h2>
      <p className="mt-2.5 max-w-[30ch] text-sm leading-relaxed text-slate-300">
        Deadline Drift plays horizontally on mobile so you can see upcoming towers and use both thumbs comfortably.
      </p>

      {lockSupported && (
        <button
          type="button"
          onClick={handleLockClick}
          className="mt-6 inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-400 px-6 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300 active:scale-[0.98]"
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
          <span>Enter Landscape</span>
        </button>
      )}

      <p className="mt-4 max-w-[32ch] text-xs text-slate-400">
        {hint ?? 'Disable portrait lock on your phone if the screen does not rotate automatically.'}
      </p>
    </div>
  );
}
