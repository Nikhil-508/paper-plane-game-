import { useCallback, useEffect, useState } from 'react';

interface MobileOrientationState {
  isTouchDevice: boolean;
  isPortrait: boolean;
  isShortLandscape: boolean;
  needsRotate: boolean;
  lockSupported: boolean;
  tryLockLandscape: () => Promise<boolean>;
}

function measureViewport() {
  if (typeof window === 'undefined') {
    return {
      isTouchDevice: false,
      isPortrait: false,
      isShortLandscape: false,
      needsRotate: false,
    };
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  const isTouchDevice =
    window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const isPortrait = h > w;
  const smallest = Math.min(w, h);
  const needsRotate = isTouchDevice && isPortrait && smallest < 920;
  const isShortLandscape = !isPortrait && h <= 520;

  return { isTouchDevice, isPortrait, isShortLandscape, needsRotate };
}

export function useMobileOrientation(): MobileOrientationState {
  const [state, setState] = useState(measureViewport);

  const lockSupported =
    typeof screen !== 'undefined' &&
    typeof (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })
      ?.lock === 'function';

  useEffect(() => {
    const update = () => setState(measureViewport());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);

    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  const tryLockLandscape = useCallback(async () => {
    try {
      const root = document.documentElement;
      if (!document.fullscreenElement && root.requestFullscreen) {
        await root.requestFullscreen();
      }
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
        setState(measureViewport());
        return true;
      }
    } catch {
      // iOS Safari and some embedded webviews block programmatic orientation lock
    }
    return false;
  }, []);

  return {
    ...state,
    lockSupported,
    tryLockLandscape,
  };
}
