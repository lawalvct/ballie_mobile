import { router, type Href } from 'expo-router';
import { Building2, FileBarChart, FileText, Plus, ReceiptText, WalletCards } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  Animated,
  type LayoutChangeEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import {
  clampDragPoint,
  getDragBounds,
  type DragBounds,
  type DragPoint,
  type DragSize,
} from '@/features/accounting/draggable-actions';
import { useDashboardSnapshot } from '@/features/dashboard/use-dashboard';
import { ActionGrid, type ActionItem } from '@/features/shared/ActionGrid';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

const DRAG_START_DISTANCE = 6;

function createDraggableActionsController() {
  const position = new Animated.ValueXY();
  const transform = position.getTranslateTransform();
  let currentPosition: DragPoint = { x: 0, y: 0 };
  let dragStart: DragPoint = { x: 0, y: 0 };
  let bounds: DragBounds = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  let containerSize: DragSize | null = null;
  let actionSize: DragSize | null = null;
  let topInset = 0;
  let initialized = false;

  const updatePosition = () => {
    if (!containerSize || !actionSize) return false;

    bounds = getDragBounds(containerSize, actionSize, topInset);
    currentPosition = initialized
      ? clampDragPoint(currentPosition, bounds)
      : { x: bounds.maxX, y: bounds.maxY };
    initialized = true;
    position.setValue(currentPosition);
    return true;
  };

  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => initialized
      && (Math.abs(gesture.dx) > DRAG_START_DISTANCE || Math.abs(gesture.dy) > DRAG_START_DISTANCE),
    onMoveShouldSetPanResponderCapture: (_, gesture) => initialized
      && (Math.abs(gesture.dx) > DRAG_START_DISTANCE || Math.abs(gesture.dy) > DRAG_START_DISTANCE),
    onPanResponderGrant: () => {
      dragStart = currentPosition;
    },
    onPanResponderMove: (_, gesture) => {
      currentPosition = clampDragPoint({
        x: dragStart.x + gesture.dx,
        y: dragStart.y + gesture.dy,
      }, bounds);
      position.setValue(currentPosition);
    },
    onPanResponderTerminationRequest: () => true,
  });

  return {
    panHandlers: responder.panHandlers,
    transform,
    setContainerSize: (size: DragSize) => {
      containerSize = size;
      return updatePosition();
    },
    setActionSize: (size: DragSize) => {
      actionSize = size;
      return updatePosition();
    },
    setTopInset: (inset: number) => {
      topInset = inset;
      return updatePosition();
    },
  };
}

export function AccountingScreen() {
  const { colors, isDark, styles } = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const { snapshot } = useDashboardSnapshot();
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';
  const format = (value?: number) => value == null
    ? '—'
    : `${currency}${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

  const [dragController] = useState(createDraggableActionsController);
  const [actionsReady, setActionsReady] = useState(false);

  useEffect(() => {
    dragController.setTopInset(insets.top);
  }, [dragController, insets.top]);

  const handleContainerLayout = ({ nativeEvent }: LayoutChangeEvent) => {
    const { width, height } = nativeEvent.layout;
    if (dragController.setContainerSize({ width, height })) setActionsReady(true);
  };
  const handleActionsLayout = ({ nativeEvent }: LayoutChangeEvent) => {
    const { width, height } = nativeEvent.layout;
    if (dragController.setActionSize({ width, height })) setActionsReady(true);
  };

  const items: ActionItem[] = [
    { label: 'Invoices', caption: 'Sales documents and balances', icon: ReceiptText, href: '/documents/invoices' as Href },
    { label: 'Vouchers', caption: 'Journal, payment, receipt and contra entries', icon: FileText, href: '/accounting/vouchers' as Href, color: colors.secondary, soft: colors.secondarySoft },
    { label: 'Accounts', caption: 'Chart of accounts and ledger balances', icon: Building2, href: '/accounting/accounts' as Href },
    {
      label: 'Financial reports',
      caption: 'Profit or loss, financial position, cash flows and trial balance',
      icon: FileBarChart,
      href: { pathname: '/reports', params: { module: 'financial' } } as Href,
    },
    { label: 'Sync centre', caption: 'Pending work and conflicts', icon: WalletCards, href: '/sync-center' as Href },
  ];
  const stats = [
    { label: 'Total Revenue', value: snapshot?.summary.total_revenue, lightStyle: styles.revenueCardLight },
    { label: 'Receivables', value: snapshot?.balances.receivables, lightStyle: styles.receivablesCardLight },
    { label: 'Payables', value: snapshot?.balances.payables, lightStyle: styles.payablesCardLight },
    {
      label: 'Net profit',
      value: snapshot?.summary.net_profit,
      lightStyle: (snapshot?.summary.net_profit ?? 0) < 0
        ? styles.lossCardLight
        : styles.profitCardLight,
    },
  ];

  return (
    <View style={styles.page}>
      <Screen contentContainerStyle={styles.content}>
        <Text style={styles.title}>Accounting</Text>
        <Text style={styles.subtitle}>Accounts, balances, documents and reports</Text>
        <View style={styles.grid}>
          {stats.map((stat) => (
            <View key={stat.label} style={[styles.card, !isDark && stat.lightStyle]}>
              <Text style={styles.label}>{stat.label}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={styles.value}>{format(stat.value)}</Text>
            </View>
          ))}
        </View>
        <ActionGrid items={items} />
      </Screen>

      <View
        pointerEvents="box-none"
        onLayout={handleContainerLayout}
        style={styles.actionOverlay}>
        <Animated.View
          pointerEvents={actionsReady ? 'auto' : 'none'}
          onLayout={handleActionsLayout}
          {...dragController.panHandlers}
          style={[
            styles.fabStack,
            { opacity: actionsReady ? 1 : 0, transform: dragController.transform },
          ]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Create invoice"
            onPress={() => router.push({ pathname: '/documents/[kind]/edit', params: { kind: 'invoices' } })}
            style={({ pressed }) => [
              styles.fab,
              isDark ? styles.invoiceFabDark : styles.invoiceFabLight,
              pressed && styles.fabPressed,
            ]}>
            <View style={styles.fabIcon}><Plus size={21} color={colors.white} strokeWidth={2.7} /></View>
            <Text style={styles.fabText}>Invoice</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Create voucher"
            onPress={() => router.push('/accounting/vouchers/create')}
            style={({ pressed }) => [
              styles.fab,
              isDark ? styles.voucherFabDark : styles.voucherFabLight,
              pressed && styles.fabPressed,
            ]}>
            <View style={styles.fabIcon}><Plus size={21} color={colors.white} strokeWidth={2.7} /></View>
            <Text style={styles.fabText}>Voucher</Text>
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas },
  content: { paddingBottom: 154 },
  title: { color: colors.ink, fontSize: 27, fontWeight: '800', marginTop: 16 },
  subtitle: { color: colors.inkMuted, fontSize: 14, marginTop: 5, marginBottom: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginBottom: 22 },
  card: { width: '48%', minHeight: 88, justifyContent: 'center', padding: 15, borderRadius: radius.md, backgroundColor: colors.surface },
  revenueCardLight: { backgroundColor: '#EEE8FF' },
  receivablesCardLight: { backgroundColor: '#E7F5FF' },
  payablesCardLight: { backgroundColor: '#FFF3DD' },
  profitCardLight: { backgroundColor: '#E5F8F1' },
  lossCardLight: { backgroundColor: '#FFECEF' },
  label: { color: colors.inkMuted, fontSize: 11, fontWeight: '700' },
  value: { color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: 7 },
  actionOverlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  fabStack: { position: 'absolute', left: 0, top: 0, width: 140, alignItems: 'stretch', gap: 11 },
  fab: { width: '100%', minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, borderWidth: 1, borderRadius: radius.pill, shadowColor: '#111827', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.2, shadowRadius: 13, elevation: 8 },
  invoiceFabLight: { borderColor: 'rgba(109,59,245,0.5)', backgroundColor: 'rgba(77,36,200,0.86)' },
  voucherFabLight: { borderColor: 'rgba(24,185,130,0.5)', backgroundColor: 'rgba(13,148,103,0.86)' },
  invoiceFabDark: { borderColor: colors.primary, backgroundColor: 'rgba(41,32,68,0.94)' },
  voucherFabDark: { borderColor: colors.secondary, backgroundColor: 'rgba(21,58,49,0.94)' },
  fabPressed: { opacity: 0.88, transform: [{ scale: 0.97 }] },
  fabIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.18)' },
  fabText: { flex: 1, color: colors.white, fontSize: 13, fontWeight: '900' },
});
