import { useCallback, useEffect, useState } from 'react';

import { fetchDashboard, type DashboardSnapshot } from '@/api/dashboard';
import { getApiErrorMessage } from '@/api/client';
import { loadMeta, saveMeta } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';

export function useDashboardSnapshot() {
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const role = (bootstrap?.user.role ?? session?.user.role ?? '').toLowerCase();
  const canView = role === 'owner' || bootstrap?.permissions.includes('dashboard.view') === true;
  const scopeKey = session ? sessionScopeKey(session) : null;

  useEffect(() => {
    if (!session || !scopeKey) return;

    let cancelled = false;

    void (async () => {
      if (!cancelled) {
        setLoading(true);
        setError(null);
      }
      const cached = await loadMeta<DashboardSnapshot>(scopeKey, 'dashboard.snapshot');
      if (!cancelled && cached) setSnapshot(cached);

      try {
        // Let the API enforce dashboard permissions. A stale or missing local
        // bootstrap must not prevent an otherwise valid session from loading.
        const fresh = await fetchDashboard(session.tenant.slug);
        if (cancelled) return;
        setSnapshot(fresh);
        setError(null);
        await saveMeta(scopeKey, 'dashboard.snapshot', fresh);
      } catch (requestError) {
        if (!cancelled) setError(getApiErrorMessage(requestError));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [scopeKey, session]);

  const refresh = useCallback(async () => {
    if (!session || !scopeKey) return;
    setRefreshing(true);
    setError(null);
    try {
      const fresh = await fetchDashboard(session.tenant.slug);
      setSnapshot(fresh);
      await saveMeta(scopeKey, 'dashboard.snapshot', fresh);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally { setRefreshing(false); }
  }, [scopeKey, session]);

  return { snapshot, loading, refreshing, error, refresh, canView };
}
