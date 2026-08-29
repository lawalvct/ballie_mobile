import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, type Href } from 'expo-router';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Boxes,
  ChevronRight,
  CircleOff,
  ClipboardCheck,
  Coins,
  ExternalLink,
  Layers3,
  Package,
  PackagePlus,
  Plus,
  RefreshCw,
  Ruler,
  Tags,
  TriangleAlert,
  Warehouse,
  WifiOff,
  type LucideIcon,
} from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Linking, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/ui/Screen';
import { listAllRecords } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  buildInventoryOverview,
  type InventoryOverview,
} from '@/features/inventory/inventory-overview';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type InventoryActionBase = {
  label: string;
  caption: string;
  icon: LucideIcon;
  color: string;
  soft: string;
};

type InventoryAction = InventoryActionBase &
  (
    | { href: Href; onPress?: never; external?: false }
    | { href?: never; onPress: () => void; external: true }
  );

type InventoryMetric = {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  color: string;
  soft: string;
  href: Href;
};

function snapshotFreshness(
  lastSyncedAt: string | null,
  loading: boolean,
  refreshing: boolean,
): string {
  if (refreshing) return 'Refreshing stock';
  if (loading) return 'Reading saved stock';
  if (!lastSyncedAt) return 'Saved on this device';

  const timestamp = new Date(lastSyncedAt);
  if (Number.isNaN(timestamp.getTime())) return 'Saved stock position';

  return `Updated ${timestamp.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

export function InventoryScreen({ inTab = false }: { inTab?: boolean }) {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncStatus = useSyncStore((state) => state.status);
  const syncError = useSyncStore((state) => state.error);
  const lastSyncedAt = useSyncStore((state) => state.lastSyncedAt);
  const [overview, setOverview] = useState<InventoryOverview | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const currency =
    bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '\u20A6';
  const pullable = useMemo(
    () => new Set(bootstrap?.sync.pullable_tables ?? []),
    [bootstrap?.sync.pullable_tables],
  );
  const pushable = useMemo(
    () => new Set(bootstrap?.sync.pushable_tables ?? []),
    [bootstrap?.sync.pushable_tables],
  );
  const permissions = useMemo(
    () => new Set(bootstrap?.permissions.map((permission) => permission.toLocaleLowerCase()) ?? []),
    [bootstrap?.permissions],
  );
  const role = (bootstrap?.user.role ?? session?.user.role ?? '').toLocaleLowerCase();
  const canViewInventoryReports =
    role === 'owner' ||
    permissions.has('reports.view') ||
    permissions.has('reports.inventory.view') ||
    permissions.has('inventory.reports.view');
  const canViewProducts = pullable.has('products');

  const loadOverview = useCallback(async () => {
    if (!scopeKey || !pullable.has('products')) {
      setOverview(null);
      setOverviewError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const products = await listAllRecords(scopeKey, 'products');
      setOverview(buildInventoryOverview(products));
      setOverviewError(null);
    } catch (error) {
      setOverviewError(
        error instanceof Error ? error.message : 'Could not read the saved inventory snapshot.',
      );
    } finally {
      setLoading(false);
    }
  }, [pullable, scopeKey]);

  const refreshOverview = useCallback(async () => {
    setRefreshing(true);
    try {
      await sync();
      await loadOverview();
    } finally {
      setRefreshing(false);
    }
  }, [loadOverview, sync]);

  useFocusEffect(
    useCallback(() => {
      void loadOverview();
    }, [loadOverview]),
  );

  const formatCount = (value: number | undefined) => value?.toLocaleString() ?? '—';
  const formatMoney = (value: number | undefined) =>
    value == null
      ? '—'
      : `${currency}${value.toLocaleString(undefined, {
          maximumFractionDigits: 2,
        })}`;

  const productsHref = '/inventory/products' as Href;
  const metrics: InventoryMetric[] = [
    {
      label: 'Products & services',
      value: formatCount(overview?.totalProducts),
      hint: 'Saved catalogue',
      icon: Package,
      color: colors.orange,
      soft: colors.orangeSoft,
      href: productsHref,
    },
    {
      label: 'Low stock',
      value: formatCount(overview?.lowStockProducts),
      hint: 'Below reorder level',
      icon: TriangleAlert,
      color: colors.warning,
      soft: colors.warningSoft,
      href: productsHref,
    },
    {
      label: 'Out of stock',
      value: formatCount(overview?.outOfStockProducts),
      hint: 'Needs replenishment',
      icon: CircleOff,
      color: colors.danger,
      soft: colors.dangerSoft,
      href: productsHref,
    },
    {
      label: 'Stock value',
      value: formatMoney(overview?.estimatedStockValue),
      hint: 'At saved purchase rates',
      icon: Coins,
      color: colors.secondary,
      soft: colors.secondarySoft,
      href: productsHref,
    },
  ];

  const createActions: InventoryAction[] = [
    ...(pushable.has('products')
      ? [
          {
            label: 'Add product',
            caption: 'Create a product or service',
            icon: PackagePlus,
            href: {
              pathname: '/inventory/[kind]/edit',
              params: { kind: 'products' },
            } as Href,
            color: colors.orange,
            soft: colors.orangeSoft,
          } satisfies InventoryAction,
        ]
      : []),
    ...(pushable.has('stock_journal_entries')
      ? [
          {
            label: 'Stock Journal',
            caption: 'Adjustment, transfer or production',
            icon: Layers3,
            href: '/stock-journal/edit' as Href,
            color: colors.secondary,
            soft: colors.secondarySoft,
          } satisfies InventoryAction,
        ]
      : []),
    ...(pushable.has('physical_stock_vouchers')
      ? [
          {
            label: 'Start stock count',
            caption: 'Capture physical quantities',
            icon: ClipboardCheck,
            href: '/physical-stock/edit' as Href,
            color: colors.primary,
            soft: colors.primarySoft,
          } satisfies InventoryAction,
        ]
      : []),
  ];

  const openInventoryOnWeb = () => {
    const slug = session?.tenant.slug;
    if (!slug) {
      Alert.alert('Company unavailable', 'Sign in again before opening inventory on the web.');
      return;
    }
    void Linking.openURL(`https://ballie.co/${encodeURIComponent(slug)}/inventory/products`).catch(
      () => Alert.alert('Could not open inventory', 'Please check your connection and try again.'),
    );
  };

  const tools: InventoryAction[] = [
    ...(pullable.has('products')
      ? [
          {
            label: 'Products & services',
            caption: 'Catalogue, prices and current item stock',
            icon: Package,
            href: productsHref,
            color: colors.orange,
            soft: colors.orangeSoft,
          } satisfies InventoryAction,
        ]
      : []),
    ...(pullable.has('product_categories')
      ? [
          {
            label: 'Categories',
            caption: 'Organise products and services',
            icon: Tags,
            href: '/inventory/product_categories' as Href,
            color: colors.primary,
            soft: colors.primarySoft,
          } satisfies InventoryAction,
        ]
      : []),
    ...(pullable.has('units')
      ? [
          {
            label: 'Units',
            caption: 'Measurement reference data',
            icon: Ruler,
            href: '/inventory/units' as Href,
            color: colors.primary,
            soft: colors.primarySoft,
          } satisfies InventoryAction,
        ]
      : []),
    ...(pullable.has('stock_locations')
      ? [
          {
            label: 'Stock locations',
            caption: 'Stores, warehouses and stock locations',
            icon: Warehouse,
            href: '/records/stock_locations' as Href,
            color: colors.secondary,
            soft: colors.secondarySoft,
          } satisfies InventoryAction,
        ]
      : []),
    ...(pullable.has('stock_journal_entries')
      ? [
          {
            label: 'Stock journal',
            caption: 'Review adjustment and transfer drafts',
            icon: Layers3,
            href: '/stock-journal' as Href,
            color: colors.secondary,
            soft: colors.secondarySoft,
          } satisfies InventoryAction,
        ]
      : []),
    ...(pullable.has('physical_stock_vouchers')
      ? [
          {
            label: 'Physical stock',
            caption: 'Review offline stock counts',
            icon: ClipboardCheck,
            href: '/physical-stock' as Href,
            color: colors.orange,
            soft: colors.orangeSoft,
          } satisfies InventoryAction,
        ]
      : []),
    ...(canViewInventoryReports
      ? [
          {
            label: 'Inventory reports',
            caption: 'Stock summaries, valuation and movement',
            icon: BarChart3,
            href: { pathname: '/reports', params: { module: 'inventory' } } as Href,
            color: colors.primary,
            soft: colors.primarySoft,
          } satisfies InventoryAction,
        ]
      : []),
    {
      label: 'Inventory on web',
      caption: 'Open complete inventory management',
      icon: Boxes,
      external: true,
      onPress: openInventoryOnWeb,
      color: colors.primary,
      soft: colors.primarySoft,
    },
  ];

  const statusMessage =
    overviewError ??
    (syncStatus === 'offline'
      ? 'Saved inventory records remain available. Reconnect to load recent stock changes.'
      : syncStatus === 'error'
        ? syncError || 'Your saved stock position is available. Try syncing again.'
        : null);
  const statusTitle = overviewError
    ? overview
      ? 'Showing your last stock snapshot'
      : 'Stock snapshot unavailable'
    : syncStatus === 'offline'
      ? 'Working offline'
      : 'Sync needs attention';
  const statusIsError = Boolean(overviewError) || syncStatus === 'error';
  const StatusIcon = syncStatus === 'offline' && !overviewError ? WifiOff : AlertCircle;

  return (
    <Screen
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refreshOverview()}
          colors={[colors.orange]}
          tintColor={colors.orange}
        />
      }
    >
      <LinearGradient
        colors={[colors.surface, colors.orangeSoft]}
        end={{ x: 1, y: 1 }}
        start={{ x: 0, y: 0 }}
        style={styles.moduleHeader}
      >
        <View pointerEvents="none" style={styles.headerGlow} />
        <View pointerEvents="none" style={styles.headerAccent} />
        {!inTab ? (
          <Pressable
            accessibilityLabel="Go back"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => router.back()}
            style={({ pressed }) => [styles.headerBack, pressed && styles.pressed]}
          >
            <ArrowLeft size={20} color={colors.ink} />
          </Pressable>
        ) : null}
        <View style={styles.headerCopy}>
          <View style={styles.eyebrowRow}>
            <View style={styles.eyebrowDot} />
            <Text style={styles.eyebrow}>STOCK WORKSPACE</Text>
          </View>
          <Text style={styles.title}>Inventory</Text>
          <Text style={styles.subtitle}>Products, counts and stock movements</Text>
        </View>
        <View style={styles.headerIcon}>
          <Boxes size={27} color={colors.white} strokeWidth={2.5} />
        </View>
      </LinearGradient>

      {statusMessage ? (
        <View style={[styles.statusCard, statusIsError && styles.statusErrorCard]}>
          <View style={[styles.statusIcon, statusIsError && styles.statusErrorIcon]}>
            <StatusIcon size={18} color={statusIsError ? colors.danger : colors.warning} />
          </View>
          <View style={styles.statusCopy}>
            <Text style={styles.statusTitle}>{statusTitle}</Text>
            <Text numberOfLines={2} style={styles.statusText}>
              {statusMessage}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Retry inventory sync"
            accessibilityRole="button"
            hitSlop={4}
            onPress={() => void refreshOverview()}
            style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
          >
            <RefreshCw size={17} color={colors.orange} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>Stock snapshot</Text>
        <Text style={styles.sectionHint}>
          {canViewProducts
            ? snapshotFreshness(lastSyncedAt, loading, refreshing)
            : 'Product access required'}
        </Text>
      </View>
      {canViewProducts ? (
        <View style={styles.statGrid}>
          {metrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <Pressable
                key={metric.label}
                accessibilityLabel={`${metric.label}, ${metric.value}. ${metric.hint}`}
                accessibilityRole="button"
                onPress={() => router.push(metric.href)}
                style={({ pressed }) => [styles.statCard, pressed && styles.pressed]}
              >
                <View style={[styles.statIcon, { backgroundColor: metric.soft }]}>
                  <Icon size={20} color={metric.color} strokeWidth={2.4} />
                </View>
                <Text style={styles.statLabel}>{metric.label}</Text>
                <Text
                  adjustsFontSizeToFit
                  minimumFontScale={0.55}
                  numberOfLines={1}
                  style={styles.statValue}
                >
                  {metric.value}
                </Text>
                <Text numberOfLines={1} style={styles.statHint}>
                  {metric.hint}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Boxes size={25} color={colors.orange} />
          </View>
          <View style={styles.emptyCopy}>
            <Text style={styles.emptyTitle}>Stock snapshot is unavailable</Text>
            <Text style={styles.emptyText}>
              This role does not currently have mobile access to product records.
            </Text>
          </View>
        </View>
      )}

      {createActions.length ? (
        <>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Quick actions</Text>
            <Text style={styles.sectionHint}>Capture stock work</Text>
          </View>
          <View style={styles.createGrid}>
            {createActions.map((action) => {
              const Icon = action.icon;
              return (
                <Pressable
                  key={action.label}
                  accessibilityLabel={action.label}
                  accessibilityRole="button"
                  onPress={() => {
                    if (action.onPress) action.onPress();
                    else if (action.href) router.push(action.href);
                  }}
                  style={({ pressed }) => [styles.createCard, pressed && styles.pressed]}
                >
                  <View style={[styles.createIcon, { backgroundColor: action.soft }]}>
                    <Icon size={21} color={action.color} strokeWidth={2.4} />
                  </View>
                  <View style={styles.createCopy}>
                    <Text style={styles.createLabel}>{action.label}</Text>
                    <Text numberOfLines={2} style={styles.createCaption}>
                      {action.caption}
                    </Text>
                  </View>
                  <View style={[styles.createPlus, { backgroundColor: action.soft }]}>
                    <Plus size={16} color={action.color} strokeWidth={2.8} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>Inventory tools</Text>
        <Text style={styles.sectionHint}>Manage your stock</Text>
      </View>
      <View style={styles.toolList}>
        {tools.map((tool, index) => {
          const Icon = tool.icon;
          return (
            <Pressable
              key={tool.label}
              accessibilityLabel={`${tool.label}. ${tool.caption}${tool.external ? '. Opens on web' : ''}`}
              accessibilityRole={tool.external ? 'link' : 'button'}
              onPress={() => {
                if (tool.onPress) tool.onPress();
                else if (tool.href) router.push(tool.href);
              }}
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
                <Text numberOfLines={2} style={styles.toolCaption}>
                  {tool.caption}
                </Text>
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
      paddingLeft: 18,
      paddingRight: 16,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      overflow: 'hidden',
      shadowColor: colors.primaryDark,
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.1,
      shadowRadius: 20,
      elevation: 4,
    },
    headerGlow: {
      position: 'absolute',
      width: 150,
      height: 150,
      borderRadius: 75,
      right: -55,
      top: -72,
      backgroundColor: 'rgba(237,145,33,0.12)',
    },
    headerAccent: {
      position: 'absolute',
      left: 0,
      top: 25,
      bottom: 25,
      width: 3,
      borderTopRightRadius: 3,
      borderBottomRightRadius: 3,
      backgroundColor: colors.orange,
    },
    headerBack: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    headerCopy: { flex: 1, minWidth: 0 },
    eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    eyebrowDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.orange },
    eyebrow: { color: colors.orange, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
    title: { color: colors.ink, fontSize: 23, lineHeight: 28, fontWeight: '900', marginTop: 5 },
    subtitle: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '600',
      marginTop: 3,
    },
    headerIcon: {
      width: 54,
      height: 54,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 18,
      borderWidth: 3,
      borderColor: colors.surface,
      backgroundColor: colors.orange,
      ...shadow.card,
    },
    statusCard: {
      minHeight: 68,
      marginTop: 14,
      padding: 13,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      borderWidth: 1,
      borderColor: colors.warningSoft,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    statusIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.warningSoft,
    },
    statusErrorCard: { borderColor: colors.dangerSoft },
    statusErrorIcon: { backgroundColor: colors.dangerSoft },
    statusCopy: { flex: 1, minWidth: 0 },
    statusTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    statusText: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginTop: 3 },
    retryButton: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.orangeSoft,
    },
    sectionHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    sectionTitle: {
      flexShrink: 1,
      color: colors.ink,
      fontSize: 17,
      fontWeight: '800',
      marginTop: 26,
      marginBottom: 14,
    },
    sectionHint: {
      flexShrink: 1,
      color: colors.inkMuted,
      fontSize: 10,
      fontWeight: '700',
      textAlign: 'right',
      marginTop: 26,
      marginBottom: 14,
    },
    statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    statCard: {
      flexGrow: 1,
      flexBasis: '46%',
      minWidth: 140,
      minHeight: 138,
      padding: 15,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    statIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
    },
    statLabel: { color: colors.inkMuted, fontSize: 11, fontWeight: '700', marginTop: 11 },
    statValue: { color: colors.ink, fontSize: 19, fontWeight: '900', marginTop: 4 },
    statHint: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
    emptyCard: {
      minHeight: 92,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 13,
      padding: 15,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    emptyIcon: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: colors.orangeSoft,
    },
    emptyCopy: { flex: 1, minWidth: 0 },
    emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    emptyText: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginTop: 3 },
    createGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    createCard: {
      flexGrow: 1,
      flexBasis: '46%',
      minWidth: 140,
      minHeight: 112,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    createIcon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
    },
    createCopy: { minWidth: 0, paddingRight: 26 },
    createLabel: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: 10 },
    createCaption: { color: colors.inkMuted, fontSize: 9, lineHeight: 13, marginTop: 3 },
    createPlus: {
      position: 'absolute',
      top: 14,
      right: 14,
      width: 28,
      height: 28,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
    },
    toolList: {
      overflow: 'hidden',
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    toolRow: {
      minHeight: 80,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    toolDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    toolPressed: { backgroundColor: colors.orangeSoft },
    toolIcon: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
    },
    toolCopy: { flex: 1, minWidth: 0 },
    toolLabel: { color: colors.ink, fontSize: 14, fontWeight: '900' },
    toolCaption: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginTop: 3 },
    pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
  });
