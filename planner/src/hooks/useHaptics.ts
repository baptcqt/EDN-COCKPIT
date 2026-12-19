// Hook pour les retours haptiques (vibration)
import { useCallback } from 'react';
import { useAppStore } from '@/store/useAppStore';

export function useHaptics() {
  const hapticsEnabled = useAppStore(state => state.settings.hapticsEnabled);

  const vibrate = useCallback((pattern: number | number[] = 15) => {
    if (!hapticsEnabled) return;
    if ('vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  }, [hapticsEnabled]);

  const vibrateLight = useCallback(() => vibrate(10), [vibrate]);
  const vibrateMedium = useCallback(() => vibrate(25), [vibrate]);
  const vibrateSuccess = useCallback(() => vibrate([15, 50, 15]), [vibrate]);
  const vibrateError = useCallback(() => vibrate([50, 30, 50]), [vibrate]);

  return { vibrate, vibrateLight, vibrateMedium, vibrateSuccess, vibrateError };
}
