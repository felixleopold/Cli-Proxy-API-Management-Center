import { useEffect, useState } from 'react';
import { apiClient } from '@/services/api/client';
import { activeResetNotices, fetchResetNotices } from '@/services/api/quotaResetNotices';
import { useAuthStore } from '@/stores';
import { MINUTE_MS } from '@/utils/time/durations';

export function useResetNotices(nowMs: number) {
  const connected = useAuthStore((state) => state.connectionStatus === 'connected');
  const revision = apiClient.getConnectionRevision();
  const [loaded, setLoaded] = useState<{
    revision: number;
    report: Awaited<ReturnType<typeof fetchResetNotices>>;
  }>();

  useEffect(() => {
    if (!connected) return;
    let active = true;
    const refresh = async () => {
      try {
        const report = await fetchResetNotices();
        if (active) setLoaded({ revision, report });
      } catch (error) {
        // Keep the last fresh report through transient failures.
        if (
          active &&
          error &&
          typeof error === 'object' &&
          'status' in error &&
          error.status === 404
        ) {
          setLoaded(undefined);
        }
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 5 * MINUTE_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [connected, revision]);

  return connected && loaded?.revision === revision ? activeResetNotices(loaded.report, nowMs) : [];
}
