import { router, useFocusEffect, type Href } from 'expo-router';
import {
  ArrowDownLeft,
  FileText,
  Plus,
  ReceiptText,
  ShoppingCart,
  Store,
  Users,
  UsersRound,
} from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/ui/Screen';
import { getRecordSummary, type RecordSummary } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { ActionGrid, type ActionItem } from '@/features/shared/ActionGrid';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type CrmOverview = {
  customers: RecordSummary;
  vendors: RecordSummary;
};

const emptySummary: RecordSummary = { total: 0, active: 0, outstanding: 0 };
const emptyOverview: CrmOverview = { customers: emptySummary, vendors: emptySummary };

export function CrmScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const [overview, setOverview] = useState<CrmOverview>(emptyOverview);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const pullable = useMemo(
    () => new Set(bootstrap?.sync.pullable_tables ?? []),
    [bootstrap?.sync.pullable_tables],
  );
  const pushable = useMemo(
    () => new Set(bootstrap?.sync.pushable_tables ?? []),
    [bootstrap?.sync.pushable_tables],
  );
  const modules = useMemo(
    () => new Set(bootstrap?.tenant.enabled_modules ?? []),
    [bootstrap?.tenant.enabled_modules],
  );
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';
  const canAddCustomer = pushable.has('customers');

  const loadOverview = useCallback(async () => {
    if (!scopeKey) return;
    const [customers, vendors] = await Promise.all([
      pullable.has('customers') ? getRecordSummary(scopeKey, 'customers') : emptySummary,
      pullable.has('vendors') ? getRecordSummary(scopeKey, 'vendors') : emptySummary,
    ]);
    setOverview({ customers, vendors });
  }, [pullable, scopeKey]);

  useFocusEffect(
    useCallback(() => {
      void loadOverview();
    }, [loadOverview]),
  );

  const formatMoney = (value: number) =>
    `${currency}${value.toLocaleString(undefined, {
      maximumFractionDigits: 2,
    })}`;

  const relationshipItems: ActionItem[] = [
    ...(pullable.has('customers')
      ? [
          {
            label: 'Customers',
            caption: 'Profiles, balances, statements and offline updates',
            icon: UsersRound,
            href: '/entities/customers' as Href,
            color: colors.pink,
            soft: colors.pinkSoft,
          },
        ]
      : []),
    ...(pullable.has('vendors')
      ? [
          {
            label: 'Vendors',
            caption: 'Supplier contacts, payables and offline updates',
            icon: Store,
            href: '/entities/vendors' as Href,
            color: colors.orange,
            soft: colors.orangeSoft,
          },
        ]
      : []),
  ];

  const salesItems: ActionItem[] = [
    ...(pullable.has('quotations')
      ? [
          {
            label: 'Quotations',
            caption: 'Prepare and follow up customer offers',
            icon: FileText,
            href: '/documents/quotations' as Href,
          },
        ]
      : []),
    ...(pullable.has('vouchers')
      ? [
          {
            label: 'Invoices',
            caption: 'Create invoices and monitor customer balances',
            icon: ReceiptText,
            href: '/documents/invoices' as Href,
            color: colors.orange,
            soft: colors.orangeSoft,
          },
          {
            label: 'Record receipt',
            caption: 'Record money received from a customer',
            icon: ArrowDownLeft,
            href: {
              pathname: '/accounting/vouchers/create',
              params: { workflow: 'receipt' },
            } as Href,
            color: colors.secondary,
            soft: colors.secondarySoft,
          },
        ]
      : []),
    ...(modules.has('pos') && pullable.has('sales')
      ? [
          {
            label: 'Point of sale',
            caption: 'Complete an offline-safe counter sale',
            icon: ShoppingCart,
            href: '/pos' as Href,
            color: colors.secondary,
            soft: colors.secondarySoft,
          },
        ]
      : []),
  ];

  const hasCrmTools = relationshipItems.length > 0 || salesItems.length > 0;

  return (
    <Screen contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>CRM</Text>
          <Text style={styles.subtitle}>Relationships, quotations, invoices and collections</Text>
        </View>
        {canAddCustomer ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add customer"
            onPress={() =>
              router.push({ pathname: '/entities/[kind]/edit', params: { kind: 'customers' } })
            }
            style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
          >
            <Plus size={23} color={colors.white} strokeWidth={2.8} />
          </Pressable>
        ) : null}
      </View>

      <Text style={styles.sectionTitle}>Relationship overview</Text>
      <View style={styles.metrics}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !pullable.has('customers') }}
          disabled={!pullable.has('customers')}
          onPress={() => router.push('/entities/customers' as Href)}
          style={styles.metricCard}
        >
          <View style={[styles.metricIcon, { backgroundColor: colors.pinkSoft }]}>
            <UsersRound size={20} color={colors.pink} />
          </View>
          <Text style={styles.metricLabel}>Customers</Text>
          <Text style={styles.metricValue}>{overview.customers.total.toLocaleString()}</Text>
          <Text style={styles.metricHint}>{overview.customers.active.toLocaleString()} active</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !pullable.has('vendors') }}
          disabled={!pullable.has('vendors')}
          onPress={() => router.push('/entities/vendors' as Href)}
          style={styles.metricCard}
        >
          <View style={[styles.metricIcon, { backgroundColor: colors.orangeSoft }]}>
            <Users size={20} color={colors.orange} />
          </View>
          <Text style={styles.metricLabel}>Vendors</Text>
          <Text style={styles.metricValue}>{overview.vendors.total.toLocaleString()}</Text>
          <Text style={styles.metricHint}>{overview.vendors.active.toLocaleString()} active</Text>
        </Pressable>
        <View style={styles.metricCard}>
          <View style={[styles.metricIcon, { backgroundColor: colors.secondarySoft }]}>
            <ArrowDownLeft size={20} color={colors.secondary} />
          </View>
          <Text style={styles.metricLabel}>Receivable</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={styles.metricValue}>
            {formatMoney(overview.customers.outstanding)}
          </Text>
          <Text style={styles.metricHint}>Customers owe you</Text>
        </View>
        <View style={styles.metricCard}>
          <View style={[styles.metricIcon, { backgroundColor: colors.warningSoft }]}>
            <Store size={20} color={colors.warning} />
          </View>
          <Text style={styles.metricLabel}>Payable</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={styles.metricValue}>
            {formatMoney(overview.vendors.outstanding)}
          </Text>
          <Text style={styles.metricHint}>You owe vendors</Text>
        </View>
      </View>

      {relationshipItems.length ? (
        <>
          <Text style={styles.sectionTitle}>Relationships</Text>
          <ActionGrid items={relationshipItems} />
        </>
      ) : null}

      {salesItems.length ? (
        <>
          <Text style={styles.sectionTitle}>Sales & collections</Text>
          <ActionGrid items={salesItems} />
        </>
      ) : null}

      {!hasCrmTools ? (
        <View style={styles.emptyCard}>
          <UsersRound size={30} color={colors.primary} />
          <Text style={styles.emptyTitle}>CRM data is not available yet</Text>
          <Text style={styles.emptyText}>
            Connect and sync this company to load the CRM tools allowed for your role.
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingBottom: 48 },
    header: { marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
    headerCopy: { flex: 1 },
    title: { color: colors.ink, fontSize: 27, fontWeight: '800' },
    subtitle: { color: colors.inkMuted, fontSize: 14, lineHeight: 20, marginTop: 5 },
    addButton: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 16,
      backgroundColor: colors.primary,
      ...shadow.card,
    },
    pressed: { opacity: 0.82, transform: [{ scale: 0.97 }] },
    sectionTitle: {
      color: colors.ink,
      fontSize: 16,
      fontWeight: '800',
      marginTop: 24,
      marginBottom: 12,
    },
    metrics: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
    metricCard: {
      width: '48%',
      minHeight: 135,
      padding: 15,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    metricIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
    },
    metricLabel: { color: colors.inkMuted, fontSize: 11, fontWeight: '700', marginTop: 12 },
    metricValue: { color: colors.ink, fontSize: 20, fontWeight: '800', marginTop: 4 },
    metricHint: { color: colors.inkMuted, fontSize: 10, lineHeight: 14, marginTop: 4 },
    emptyCard: {
      marginTop: 24,
      alignItems: 'center',
      padding: 24,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    emptyTitle: {
      color: colors.ink,
      fontSize: 16,
      fontWeight: '800',
      textAlign: 'center',
      marginTop: 12,
    },
    emptyText: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
      marginTop: 6,
    },
  });
