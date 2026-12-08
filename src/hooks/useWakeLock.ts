import { useEffect, useRef } from 'react';

/**
 * Reusable Screen Wake Lock hook per Hopewell Creations & Satori Kairos PWA Standards.
 * Automatically re-acquires on visibilitychange when enabled and releases cleanly on unmount.
 */
export function useWakeLock(enabled: boolean): void {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!enabled) {
      if (sentinelRef.current) {
        void sentinelRef.current.release().catch(() => {});
        sentinelRef.current = null;
      }
      return;
    }

    let cancelled = false;

    const requestLock = async () => {
      if (cancelled || document.hidden || !('wakeLock' in navigator)) return;
      try {
        sentinelRef.current = await navigator.wakeLock.request('screen');
        sentinelRef.current.addEventListener('release', () => {
          sentinelRef.current = null;
        });
      } catch {
        // Gracefully no-op when unsupported or rejected (e.g. low battery / background tab)
      }
    };

    const onVisibilityChange = () => {
      if (!document.hidden && enabled && !sentinelRef.current) {
        void requestLock();
      }
    };

    void requestLock();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (sentinelRef.current) {
        void sentinelRef.current.release().catch(() => {});
        sentinelRef.current = null;
      }
    };
  }, [enabled]);
}
