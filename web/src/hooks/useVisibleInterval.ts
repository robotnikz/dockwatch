import { useEffect, useRef } from 'react';

/**
 * Like setInterval, but pauses while the browser tab is hidden and refreshes once as
 * soon as it becomes visible again. Every poll costs Docker daemon work (e.g. `docker
 * stats`), so a forgotten background tab should not keep it busy.
 */
export function useVisibleInterval(callback: () => void, delayMs: number): void {
  const saved = useRef(callback);

  useEffect(() => {
    saved.current = callback;
  }, [callback]);

  useEffect(() => {
    const tick = () => {
      if (!document.hidden) saved.current();
    };
    const onVisibility = () => {
      if (!document.hidden) saved.current();
    };
    const id = setInterval(tick, delayMs);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [delayMs]);
}
