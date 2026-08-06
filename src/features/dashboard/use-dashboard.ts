import { useCallback, useEffect, useState } from 'react';

import { fetchDashboard, type DashboardSnapshot } from '@/api/dashboard';
import { loadMeta, saveMeta } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';

export function useDashboardSnapshot() {
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const canView = bootstrap?.user.role === 'owner' || bootstrap?.permissions.includes('dashboard.view') === true;
  const scopeKey = session ? sessionScopeKey(session) : null;

  useEffect(() => {
    if (!scopeKey) return;
    void loadMeta<DashboardSnapshot>(scopeKey, 'dashboard.snapshot').then(setSnapshot);
  }, [scopeKey]);

  const refresh = useCallback(async () => {
    if (!session || !scopeKey || !canView) return;
    setRefreshing(true);
    try {
      const fresh = await fetchDashboard(session.tenant.slug);
      setSnapshot(fresh);
      await saveMeta(scopeKey, 'dashboard.snapshot', fresh);
    } catch {
      // Keep the last successful snapshot available offline.
    } finally { setRefreshing(false); }
  }, [canView, scopeKey, session]);

  useEffect(() => {
    if (!session || !scopeKey || !canView) return;
    void fetchDashboard(session.tenant.slug).then(async (fresh) => {
      setSnapshot(fresh);
      await saveMeta(scopeKey, 'dashboard.snapshot', fresh);
    }).catch(() => undefined);
  }, [canView, scopeKey, session]);
  return { snapshot, refreshing, refresh, canView };
}
