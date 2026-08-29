import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { BarChart3, ChevronRight, RefreshCw } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getApiErrorMessage } from '@/api/client';
import {
  fetchReportsManifest,
  type ReportManifestEntry,
  type ReportsManifest,
} from '@/api/reports';
import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { loadMeta, saveMeta } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { selectReportsForModule } from '@/features/reports/report-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type ReportsScreenProps = {
  moduleOverride?: string;
  reportBasePath?: string;
};

function reportDetailHref(entry: ReportManifestEntry, basePath: string): Href {
  const detailBasePath = entry.module === 'inventory' ? '/inventory/reports' : basePath;
  return `${detailBasePath}/${encodeURIComponent(entry.key)}` as Href;
}

export function ReportsScreen({
  moduleOverride,
  reportBasePath = '/reports',
}: ReportsScreenProps = {}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const { module } = useLocalSearchParams<{ module?: string | string[] }>();
  const session = useAuthStore((state) => state.session);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const [manifest, setManifest] = useState<ReportsManifest | null>(null);
  const [cachedKeys, setCachedKeys] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const markCaches = useCallback(
    async (reports: ReportManifestEntry[]) => {
      if (!scopeKey) return;
      const pairs = await Promise.all(
        reports.map(
          async (entry) =>
            [entry.key, Boolean(await loadMeta(scopeKey, `report.${entry.key}`))] as const,
        ),
      );
      setCachedKeys(new Set(pairs.filter((pair) => pair[1]).map((pair) => pair[0])));
    },
    [scopeKey],
  );
  const load = useCallback(async () => {
    if (!scopeKey) return;
    const cached = await loadMeta<ReportsManifest>(scopeKey, 'reports.manifest');
    if (cached) {
      setManifest(cached);
      await markCaches(cached.reports);
    }
    if (!session) return;
    setRefreshing(true);
    setError(null);
    try {
      const fresh = await fetchReportsManifest(session.tenant.slug);
      setManifest(fresh);
      await saveMeta(scopeKey, 'reports.manifest', fresh);
      await markCaches(fresh.reports);
    } catch (loadError) {
      setError(getApiErrorMessage(loadError));
    } finally {
      setRefreshing(false);
    }
  }, [markCaches, scopeKey, session]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  const requestedModule = moduleOverride ?? (Array.isArray(module) ? module[0] : module);
  const visibleReports = selectReportsForModule(manifest?.reports ?? [], requestedModule);
  const financialOnly = requestedModule === 'financial';
  const inventoryOnly = requestedModule === 'inventory';
  return (
    <Screen>
      <AppHeader
        back
        title={
          financialOnly ? 'Financial reports' : inventoryOnly ? 'Inventory reports' : 'Reports'
        }
        subtitle={
          financialOnly
            ? 'Core accounting statements and balances'
            : inventoryOnly
              ? 'Stock, valuation and inventory movement snapshots'
              : 'Read-only, timestamped business snapshots'
        }
        action={
          <Pressable onPress={() => void load()} style={styles.refresh}>
            <RefreshCw size={19} color={colors.primary} />
          </Pressable>
        }
      />
      {error ? (
        <View style={styles.error}>
          <Text style={styles.errorText}>
            {manifest ? `${error} Showing saved report options.` : error}
          </Text>
        </View>
      ) : null}
      {visibleReports.map((entry) => (
        <Pressable
          key={entry.key}
          onPress={() => router.push(reportDetailHref(entry, reportBasePath))}
          style={styles.row}
        >
          <View style={styles.icon}>
            <BarChart3 size={20} color={colors.primary} />
          </View>
          <View style={styles.copy}>
            <Text style={styles.title}>{entry.description}</Text>
            <Text style={styles.meta}>
              {entry.module ?? 'business'} ·{' '}
              {cachedKeys.has(entry.key) ? 'Available offline' : 'Open online to cache'}
            </Text>
          </View>
          <ChevronRight size={18} color={colors.inkMuted} />
        </Pressable>
      ))}
      {manifest && visibleReports.length === 0 && !refreshing ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>
            No {financialOnly ? 'financial ' : inventoryOnly ? 'inventory ' : ''}reports available
          </Text>
          <Text style={styles.emptyText}>
            Your role does not currently have access to reports in this section.
          </Text>
        </View>
      ) : null}
      {!manifest && !refreshing ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Reports are not cached yet</Text>
          <Text style={styles.emptyText}>Connect to load the reports available to your role.</Text>
        </View>
      ) : null}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    refresh: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: colors.primarySoft,
    },
    error: {
      padding: 12,
      marginTop: 10,
      borderRadius: radius.md,
      backgroundColor: colors.dangerSoft,
    },
    errorText: { color: colors.danger, fontSize: 12, lineHeight: 18 },
    row: {
      minHeight: 78,
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 14,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    icon: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: colors.primarySoft,
    },
    copy: { flex: 1 },
    title: { color: colors.ink, fontSize: 14, fontWeight: '800' },
    meta: { color: colors.inkMuted, fontSize: 11, marginTop: 4, textTransform: 'capitalize' },
    empty: { alignItems: 'center', marginTop: 80 },
    emptyTitle: { color: colors.ink, fontSize: 17, fontWeight: '800' },
    emptyText: { color: colors.inkMuted, fontSize: 12, marginTop: 6 },
  });
