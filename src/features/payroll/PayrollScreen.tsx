import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import {
  AlertCircle,
  Banknote,
  BarChart3,
  CalendarCheck2,
  ChevronRight,
  CircleDollarSign,
  ExternalLink,
  FileClock,
  RefreshCw,
  UserRoundCheck,
  UsersRound,
  WalletCards,
} from 'lucide-react-native';
import { useCallback, useEffect, useState, type ComponentType } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { fetchPayrollOverview } from '@/api/payroll';
import { getApiErrorMessage } from '@/api/client';
import { Screen } from '@/components/ui/Screen';
import { loadMeta, saveMeta } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import type { PayrollOverview } from '@/features/payroll/payroll-overview';
import { isModuleEnabled } from '@/features/shared/module-visibility';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type Tool = {
  label: string;
  caption: string;
  icon: ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  color: string;
  soft: string;
  onPress: () => void;
  external?: boolean;
};

const cacheKey = 'payroll.overview';

function formatStatus(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatDate(value: string | null): string {
  if (!value) return 'Pay date not set';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function PayrollScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const [overview, setOverview] = useState<PayrollOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const moduleUnavailable =
    bootstrap !== null && !isModuleEnabled(bootstrap.tenant.enabled_modules, 'payroll');
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';

  const refresh = useCallback(
    async (pullToRefresh = false) => {
      if (!session || !scopeKey || moduleUnavailable) {
        setLoading(false);
        return;
      }
      if (pullToRefresh) setRefreshing(true);
      try {
        const fresh = await fetchPayrollOverview(session.tenant.slug);
        setOverview(fresh);
        setError(fresh.partial ? 'Some payroll figures could not be refreshed.' : null);
        await saveMeta(scopeKey, cacheKey, fresh);
      } catch (caught) {
        setError(getApiErrorMessage(caught));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [moduleUnavailable, scopeKey, session],
  );

  useEffect(() => {
    let active = true;
    if (!scopeKey) return;

    void loadMeta<PayrollOverview>(scopeKey, cacheKey)
      .then((cached) => {
        if (active && cached) setOverview(cached);
      })
      .finally(() => {
        if (active) void refresh();
      });

    return () => {
      active = false;
    };
  }, [refresh, scopeKey]);

  const openWeb = useCallback(
    async (path: string) => {
      const slug = session?.tenant.slug;
      if (!slug) {
        Alert.alert('Company unavailable', 'Sign in again before opening payroll on the web.');
        return;
      }
      try {
        await Linking.openURL(
          `https://ballie.co/${encodeURIComponent(slug)}/payroll/${path.replace(/^\/+/, '')}`,
        );
      } catch {
        Alert.alert('Could not open payroll', 'Check your connection and try again.');
      }
    },
    [session?.tenant.slug],
  );

  const formatMoney = (value: number | undefined) =>
    value == null
      ? '—'
      : `${currency}${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const formatCount = (value: number | undefined) => value?.toLocaleString() ?? '—';
  const latestPeriod = overview?.periods[0];
  const snapshotLabel = overview?.cachedAt
    ? `Updated ${new Date(overview.cachedAt).toLocaleString()}`
    : loading
      ? 'Loading payroll data'
      : 'No payroll snapshot';

  const tools: Tool[] = [
    {
      label: 'Attendance',
      caption: 'Clock in, clock out or scan the workplace QR',
      icon: CalendarCheck2,
      color: colors.secondary,
      soft: colors.secondarySoft,
      onPress: () => router.push('/attendance'),
    },
    {
      label: 'Employees',
      caption: 'Manage employee profiles and salary setup on web',
      icon: UsersRound,
      color: colors.pink,
      soft: colors.pinkSoft,
      external: true,
      onPress: () => void openWeb('employees'),
    },
    {
      label: 'Process payroll',
      caption: 'Create, review and approve payroll securely on web',
      icon: CircleDollarSign,
      color: colors.primary,
      soft: colors.primarySoft,
      external: true,
      onPress: () => void openWeb('processing'),
    },
    {
      label: 'Salary advances',
      caption: 'Review loans and employee salary advances on web',
      icon: WalletCards,
      color: colors.orange,
      soft: colors.orangeSoft,
      external: true,
      onPress: () => void openWeb('salary-advance'),
    },
    {
      label: 'Payroll reports',
      caption: 'Open payroll, tax and bank schedule reports',
      icon: BarChart3,
      color: colors.primary,
      soft: colors.primarySoft,
      external: true,
      onPress: () => void openWeb('reports/summary'),
    },
  ];

  return (
    <Screen
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh(true)}
          colors={[colors.pink]}
          tintColor={colors.pink}
        />
      }
    >
      <LinearGradient
        colors={[colors.surface, colors.pinkSoft]}
        end={{ x: 1, y: 1 }}
        start={{ x: 0, y: 0 }}
        style={styles.moduleHeader}
      >
        <View pointerEvents="none" style={styles.headerGlow} />
        <View pointerEvents="none" style={styles.headerAccent} />
        <Pressable
          accessibilityLabel="Go back"
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
        >
          <ChevronRight size={20} color={colors.ink} style={styles.backIcon} />
        </Pressable>
        <View style={styles.headerCopy}>
          <View style={styles.eyebrowRow}>
            <View style={styles.eyebrowDot} />
            <Text style={styles.eyebrow}>PEOPLE WORKSPACE</Text>
          </View>
          <Text style={styles.title}>Payroll & HR</Text>
          <Text style={styles.subtitle}>Employees, attendance and payroll overview</Text>
        </View>
        <View style={styles.headerIcon}>
          <Banknote size={27} color={colors.white} strokeWidth={2.5} />
        </View>
      </LinearGradient>

      {moduleUnavailable ? (
        <View style={styles.noticeCard}>
          <View style={styles.noticeIcon}>
            <AlertCircle size={19} color={colors.warning} />
          </View>
          <View style={styles.noticeCopy}>
            <Text style={styles.noticeTitle}>Payroll is not enabled</Text>
            <Text style={styles.noticeText}>
              Enable the Payroll module for this company before using its mobile workspace.
            </Text>
          </View>
        </View>
      ) : error ? (
        <View style={styles.noticeCard}>
          <View style={styles.noticeIcon}>
            <AlertCircle size={19} color={colors.warning} />
          </View>
          <View style={styles.noticeCopy}>
            <Text style={styles.noticeTitle}>
              {overview ? 'Showing your saved payroll snapshot' : 'Payroll snapshot unavailable'}
            </Text>
            <Text numberOfLines={2} style={styles.noticeText}>
              {error}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Retry payroll overview"
            accessibilityRole="button"
            onPress={() => void refresh(true)}
            style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
          >
            <RefreshCw size={17} color={colors.pink} />
          </Pressable>
        </View>
      ) : null}

      {!moduleUnavailable ? (
        <>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Payroll snapshot</Text>
            <Text numberOfLines={1} style={styles.sectionHint}>
              {snapshotLabel}
            </Text>
          </View>

          <View style={styles.statGrid}>
            <View style={styles.statCard}>
              <View style={[styles.statIcon, { backgroundColor: colors.pinkSoft }]}>
                <UsersRound size={20} color={colors.pink} />
              </View>
              <Text style={styles.statLabel}>Employees</Text>
              <Text style={styles.statValue}>{formatCount(overview?.employees.total)}</Text>
              <Text style={styles.statHint}>All employee records</Text>
            </View>
            <View style={styles.statCard}>
              <View style={[styles.statIcon, { backgroundColor: colors.secondarySoft }]}>
                <UserRoundCheck size={20} color={colors.secondary} />
              </View>
              <Text style={styles.statLabel}>Active</Text>
              <Text style={styles.statValue}>{formatCount(overview?.employees.active)}</Text>
              <Text style={styles.statHint}>Included workforce</Text>
            </View>
            <View style={styles.statCard}>
              <View style={[styles.statIcon, { backgroundColor: colors.primarySoft }]}>
                <CircleDollarSign size={20} color={colors.primary} />
              </View>
              <Text style={styles.statLabel}>{overview?.year ?? new Date().getFullYear()} net pay</Text>
              <Text adjustsFontSizeToFit minimumFontScale={0.55} numberOfLines={1} style={styles.statValue}>
                {formatMoney(overview?.totals.net)}
              </Text>
              <Text style={styles.statHint}>Approved and processed</Text>
            </View>
            <View style={styles.statCard}>
              <View style={[styles.statIcon, { backgroundColor: colors.orangeSoft }]}>
                <FileClock size={20} color={colors.orange} />
              </View>
              <Text style={styles.statLabel}>Payroll periods</Text>
              <Text style={styles.statValue}>{formatCount(overview?.totals.periods)}</Text>
              <Text style={styles.statHint}>This reporting year</Text>
            </View>
          </View>

          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Latest payroll</Text>
            <Text style={styles.sectionHint}>Review on web</Text>
          </View>
          {latestPeriod ? (
            <Pressable
              accessibilityLabel={`Open ${latestPeriod.name} on web`}
              accessibilityRole="link"
              onPress={() => void openWeb(`processing/${latestPeriod.id}`)}
              style={({ pressed }) => [styles.latestCard, pressed && styles.pressed]}
            >
              <View style={styles.latestTop}>
                <View style={styles.latestCopy}>
                  <Text numberOfLines={1} style={styles.latestTitle}>{latestPeriod.name}</Text>
                  <Text style={styles.latestDate}>{formatDate(latestPeriod.payDate)}</Text>
                </View>
                <View style={styles.statusPill}>
                  <Text style={styles.statusText}>{formatStatus(latestPeriod.status)}</Text>
                </View>
              </View>
              <View style={styles.latestBottom}>
                <View>
                  <Text style={styles.latestLabel}>Employees</Text>
                  <Text style={styles.latestValue}>{latestPeriod.employees.toLocaleString()}</Text>
                </View>
                <View style={styles.latestMoney}>
                  <Text style={styles.latestLabel}>Net payroll</Text>
                  <Text style={styles.latestValue}>{formatMoney(latestPeriod.net)}</Text>
                </View>
                <ExternalLink size={18} color={colors.pink} />
              </View>
            </Pressable>
          ) : (
            <View style={styles.emptyCard}>
              <FileClock size={23} color={colors.pink} />
              <View style={styles.noticeCopy}>
                <Text style={styles.noticeTitle}>{loading ? 'Loading payroll periods' : 'No payroll period yet'}</Text>
                <Text style={styles.noticeText}>Create and process the first payroll period on the web.</Text>
              </View>
            </View>
          )}

          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Payroll tools</Text>
            <Text style={styles.sectionHint}>Safe mobile actions</Text>
          </View>
          <View style={styles.toolList}>
            {tools.map((tool, index) => {
              const Icon = tool.icon;
              return (
                <Pressable
                  key={tool.label}
                  accessibilityLabel={`${tool.label}${tool.external ? ', opens on web' : ''}`}
                  accessibilityRole={tool.external ? 'link' : 'button'}
                  onPress={tool.onPress}
                  style={({ pressed }) => [
                    styles.toolRow,
                    index < tools.length - 1 && styles.toolDivider,
                    pressed && styles.toolPressed,
                  ]}
                >
                  <View style={[styles.toolIcon, { backgroundColor: tool.soft }]}>
                    <Icon size={21} color={tool.color} strokeWidth={2.3} />
                  </View>
                  <View style={styles.toolCopy}>
                    <Text style={styles.toolLabel}>{tool.label}</Text>
                    <Text numberOfLines={2} style={styles.toolCaption}>{tool.caption}</Text>
                  </View>
                  {tool.external ? (
                    <ExternalLink size={18} color={colors.inkMuted} />
                  ) : (
                    <ChevronRight size={18} color={colors.inkMuted} />
                  )}
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingBottom: 52 },
    moduleHeader: {
      minHeight: 112,
      marginTop: 10,
      paddingVertical: 17,
      paddingHorizontal: 16,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      overflow: 'hidden',
      shadowColor: colors.primaryDark,
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.1,
      shadowRadius: 20,
      elevation: 4,
    },
    headerGlow: { position: 'absolute', width: 150, height: 150, borderRadius: 75, right: -55, top: -72, backgroundColor: 'rgba(226,74,144,0.14)' },
    headerAccent: { position: 'absolute', left: 0, top: 25, bottom: 25, width: 3, borderTopRightRadius: 3, borderBottomRightRadius: 3, backgroundColor: colors.pink },
    backButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.surface, ...shadow.card },
    backIcon: { transform: [{ rotate: '180deg' }] },
    headerCopy: { flex: 1, minWidth: 0 },
    eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    eyebrowDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.pink },
    eyebrow: { color: colors.pink, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
    title: { color: colors.ink, fontSize: 23, lineHeight: 28, fontWeight: '900', marginTop: 5 },
    subtitle: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, fontWeight: '600', marginTop: 3 },
    headerIcon: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderWidth: 3, borderColor: colors.surface, backgroundColor: colors.pink, ...shadow.card },
    noticeCard: { minHeight: 68, marginTop: 14, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderColor: colors.warningSoft, borderRadius: radius.md, backgroundColor: colors.surface },
    noticeIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.warningSoft },
    noticeCopy: { flex: 1, minWidth: 0 },
    noticeTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    noticeText: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginTop: 3 },
    retryButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.pinkSoft },
    sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    sectionTitle: { flexShrink: 1, color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: 26, marginBottom: 14 },
    sectionHint: { flexShrink: 1, color: colors.inkMuted, fontSize: 9, fontWeight: '700', textAlign: 'right', marginTop: 26, marginBottom: 14 },
    statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    statCard: { flexGrow: 1, flexBasis: '46%', minWidth: 140, minHeight: 138, padding: 15, borderRadius: radius.md, backgroundColor: colors.surface, ...shadow.card },
    statIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
    statLabel: { color: colors.inkMuted, fontSize: 11, fontWeight: '700', marginTop: 11 },
    statValue: { color: colors.ink, fontSize: 19, fontWeight: '900', marginTop: 4 },
    statHint: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
    latestCard: { padding: 16, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card },
    latestTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    latestCopy: { flex: 1, minWidth: 0 },
    latestTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' },
    latestDate: { color: colors.inkMuted, fontSize: 10, marginTop: 4 },
    statusPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.pinkSoft },
    statusText: { color: colors.pink, fontSize: 9, fontWeight: '900' },
    latestBottom: { flexDirection: 'row', alignItems: 'flex-end', gap: 20, marginTop: 18, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    latestMoney: { flex: 1 },
    latestLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '700' },
    latestValue: { color: colors.ink, fontSize: 14, fontWeight: '900', marginTop: 3 },
    emptyCard: { minHeight: 82, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, borderRadius: radius.md, backgroundColor: colors.surface, ...shadow.card },
    toolList: { overflow: 'hidden', borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card },
    toolRow: { minHeight: 80, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
    toolDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    toolPressed: { backgroundColor: colors.pinkSoft },
    toolIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
    toolCopy: { flex: 1, minWidth: 0 },
    toolLabel: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    toolCaption: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginTop: 3 },
    pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
  });
