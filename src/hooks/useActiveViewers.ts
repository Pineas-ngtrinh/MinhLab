'use client';
// Hook định kỳ báo hiện diện và lấy số người đang xem website.

import { useEffect, useState } from 'react';

export function useActiveViewers(enabled: boolean) {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    let stopped = false;
    let current: AbortController | undefined;

    async function refresh() {
      window.clearTimeout(timer);
      if (stopped || document.visibilityState !== 'visible' || current) return;
      const controller = new AbortController();
      current = controller;
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch('/api/visitor-presence', {
          method: 'POST', cache: 'no-store', referrerPolicy: 'no-referrer',
          signal: controller.signal,
        });
        const payload: { success?: boolean; data?: { count?: number } } = await response.json();
        const viewers = payload.data?.count;
        if (!stopped) {
          setCount(response.ok && payload.success && typeof viewers === 'number' && Number.isSafeInteger(viewers) && viewers >= 0
            ? viewers : null);
        }
      } catch {
        if (!stopped) setCount(null);
      } finally {
        window.clearTimeout(timeout);
        current = undefined;
        if (!stopped && document.visibilityState === 'visible') {
          timer = window.setTimeout(refresh, 40_000);
        }
      }
    }

    document.addEventListener('visibilitychange', refresh);
    void refresh();
    return () => {
      stopped = true;
      current?.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled]);

  return enabled ? count : null;
}
