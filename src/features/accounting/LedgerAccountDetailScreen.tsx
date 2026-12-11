import { useQuery } from '@tanstack/react-query';
import { router, type Href, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { AlertCircle, ArrowRight, BookOpen, ChevronRight, RefreshCw } from 'lucide-react-native';
import { useCallback, useEffect } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import type { LedgerAccount, LedgerAccountType } from '@/api/ledger-accounts';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { sessionScopeKey } from '@/database/scope';
import { loadCachedLedgerAccount } from '@/features/accounting/ledger-account-offline';
import { LedgerOfflineNotice } from '@/features/accounting/LedgerOfflineNotice';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { toCalendarDate } from '@/utils/calendar-date';

function routeValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function amount(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function balanceSide(accountType: LedgerAccountType, value: number | string): 'DR' | 'CR' {
  const normalDebit = accountType === 'asset' || accountType === 'expense';
  return amount(value) >= 0 === normalDebit ? 'DR' : 'CR';
}

function balanceTone(colors: ThemeColors, accountType: LedgerAccountType) {
  if (accountType === 'asset') return { color: colors.primary, soft: colors.primarySoft };
  if (accountType === 'liability') return { color: colors.orange, soft: colors.orangeSoft };
  if (accountType === 'equity') return { color: colors.pink, soft: colors.pinkSoft };
  if (accountType === 'income') return { color: colors.secondary, soft: colors.secondarySoft };
  return { color: colors.warning, soft: colors.warningSoft };
}

export function LedgerAccountDetailScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const syncStatus = useSyncStore((state) => state.status);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const currency =
    bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '\u20A6';
  const accountId = Number(routeValue(params.id));
  const validAccountId = Number.isInteger(accountId) && accountId > 0;

  const accountQuery = useQuery({
    queryKey: ['cached-ledger-account', scopeKey, accountId],
    queryFn: () => loadCachedLedgerAccount(scopeKey!, accountId),
    enabled: Boolean(scopeKey && validAccountId),
  });
  const { refetch } = accountQuery;
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );
  useEffect(
    () =>
      useSyncStore.subscribe((state, previous) => {
        if (previous.status === 'syncing' && state.status !== 'syncing') void refetch();
      }),
    [refetch],
  );

  const refresh = useCallback(async () => {
    await sync();
    await refetch();
  }, [refetch, sync]);

  const cached = accountQuery.data;
  const data = cached?.data;
  const account = data?.ledger_account;
  const tone = account
    ? balanceTone(colors, account.account_type)
    : { color: colors.primary, soft: colors.primarySoft };
  const money = (value: number | string | undefined) =>
    `${currency}${Math.abs(amount(value)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const openAccount = (child: Pick<LedgerAccount, 'id'>) => {
    router.push(`/accounting/accounts?id=${encodeURIComponent(String(child.id))}` as Href);
  };

  return (
    <Screen
      refreshControl={
        validAccountId ? (
          <RefreshControl
            refreshing={
              syncStatus === 'syncing' || (accountQuery.isRefetching && !accountQuery.isLoading)
            }
            onRefresh={() => void refresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        ) : undefined
      }
    >
      <AppHeader
        back
        title={account?.name || 'Ledger account'}
        subtitle={
          account
            ? `${account.code} · ${account.account_type_label || account.account_type}`
            : 'Chart of accounts'
        }
      />

      {validAccountId ? (
        <LedgerOfflineNotice
          ready={cached?.ready === true}
          lastSyncedAt={cached?.lastSyncedAt ?? null}
        />
      ) : null}

      {!validAccountId ? (
        <View style={styles.errorCard}>
          <AlertCircle size={28} color={colors.danger} />
          <Text style={styles.errorTitle}>Invalid account</Text>
          <Text style={styles.errorText}>This ledger account link is not valid.</Text>
        </View>
      ) : accountQuery.isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading ledger account...</Text>
        </View>
      ) : accountQuery.isError ? (
        <View style={styles.errorCard}>
          <AlertCircle size={30} color={colors.danger} />
          <Text style={styles.errorTitle}>Saved account could not be read</Text>
          <Text style={styles.errorText}>
            {accountQuery.error instanceof Error
              ? accountQuery.error.message
              : 'Try reopening the screen.'}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.retry}>
            <RefreshCw size={17} color={colors.white} />
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : !account || !data ? (
        <View style={styles.errorCard}>
          <BookOpen size={30} color={colors.inkMuted} />
          <Text style={styles.errorTitle}>
            {cached?.ready ? 'Account not found' : 'Account not saved yet'}
          </Text>
          <Text style={styles.errorText}>
            {cached?.ready
              ? 'This ledger account may have been removed.'
              : 'Connect and sync once to save this ledger account for offline viewing.'}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.retry}>
            <RefreshCw size={17} color={colors.white} />
            <Text style={styles.retryText}>Sync accounts</Text>
          </Pressable>
        </View>
      ) : account && data ? (
        <>
          <View style={[styles.hero, { backgroundColor: tone.soft }]}>
            <View style={[styles.heroIcon, { backgroundColor: colors.surface }]}>
              <Text style={[styles.heroInitial, { color: tone.color }]}>
                {account.code.slice(0, 2).toUpperCase()}
              </Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.heroLabel}>Current balance</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={styles.heroAmount}>
                {money(account.current_balance)}
              </Text>
              <Text style={[styles.balanceSide, { color: tone.color }]}>
                {balanceSide(account.account_type, account.current_balance)} balance
              </Text>
            </View>
            <View style={[styles.statusBadge, !account.is_active && styles.inactiveBadge]}>
              <Text style={[styles.statusText, !account.is_active && styles.inactiveText]}>
                {account.is_active ? 'ACTIVE' : 'INACTIVE'}
              </Text>
            </View>
          </View>

          <View style={styles.actionRow}>
            <Button
              label="View statement"
              onPress={() =>
                router.push(
                  `/accounting/accounts?id=${encodeURIComponent(String(account.id))}&mode=statement` as Href,
                )
              }
              style={styles.actionButton}
            />
            <Button
              label="Add transaction"
              variant="secondary"
              onPress={() =>
                router.push({
                  pathname: '/accounting/vouchers/create',
                  params: { accountId: String(account.id) },
                })
              }
              style={styles.actionButton}
            />
          </View>

          <Text style={styles.sectionTitle}>Account overview</Text>
          <View style={styles.infoCard}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Account code</Text>
              <Text style={styles.infoValue}>{account.code}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Account type</Text>
              <Text style={styles.infoValue}>
                {account.account_type_label || account.account_type}
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Normal balance</Text>
              <Text style={styles.infoValue}>
                {account.account_type === 'asset' || account.account_type === 'expense'
                  ? 'Debit'
                  : 'Credit'}
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Account group</Text>
              <Text numberOfLines={2} style={styles.infoValue}>
                {account.account_group?.name || '—'}
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Opening balance</Text>
              <Text style={styles.infoValue}>
                {money(account.opening_balance)}{' '}
                {balanceSide(account.account_type, account.opening_balance)}
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Opening date</Text>
              <Text style={styles.infoValue}>
                {toCalendarDate(account.opening_balance_date) || '—'}
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Account source</Text>
              <Text style={styles.infoValue}>
                {account.is_system_account ? 'Ballie system account' : 'Custom account'}
              </Text>
            </View>
          </View>

          {account.parent ? (
            <>
              <Text style={styles.sectionTitle}>Parent account</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => openAccount(account.parent!)}
                style={({ pressed }) => [styles.linkedAccount, pressed && styles.pressed]}
              >
                <View style={styles.linkedIcon}>
                  <ArrowRight size={18} color={colors.primary} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.linkedName}>{account.parent.name}</Text>
                  <Text style={styles.linkedMeta}>{account.parent.code}</Text>
                </View>
                <ChevronRight size={17} color={colors.inkMuted} />
              </Pressable>
            </>
          ) : null}

          {account.description ? (
            <>
              <Text style={styles.sectionTitle}>Description</Text>
              <View style={styles.descriptionCard}>
                <Text style={styles.description}>{account.description}</Text>
              </View>
            </>
          ) : null}

          {data.children.length ? (
            <>
              <View style={styles.sectionHeading}>
                <Text style={styles.sectionTitle}>Sub-accounts</Text>
                <Text style={styles.sectionCount}>{data.children.length}</Text>
              </View>
              {data.children.map((child) => (
                <Pressable
                  key={child.id}
                  accessibilityRole="button"
                  onPress={() => openAccount(child)}
                  style={({ pressed }) => [styles.linkedAccount, pressed && styles.pressed]}
                >
                  <View style={styles.linkedIcon}>
                    <BookOpen size={18} color={colors.primary} />
                  </View>
                  <View style={styles.flex}>
                    <Text numberOfLines={1} style={styles.linkedName}>
                      {child.name}
                    </Text>
                    <Text style={styles.linkedMeta}>
                      {child.code} · {money(child.current_balance)}{' '}
                      {balanceSide(child.account_type, child.current_balance)}
                    </Text>
                  </View>
                  <ChevronRight size={17} color={colors.inkMuted} />
                </Pressable>
              ))}
            </>
          ) : null}

          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Recent posted transactions</Text>
            <Text style={styles.sectionCount}>{data.statistics.total_transactions} total</Text>
          </View>
          {data.recent_transactions.length ? (
            data.recent_transactions.map((transaction) => {
              const debit = amount(transaction.debit);
              const credit = amount(transaction.credit);
              return (
                <View key={transaction.id} style={styles.transactionCard}>
                  <View style={styles.transactionTop}>
                    <View style={styles.flex}>
                      <Text numberOfLines={1} style={styles.voucherNumber}>
                        {transaction.voucher_number || 'Voucher'}
                      </Text>
                      <Text numberOfLines={1} style={styles.transactionMeta}>
                        {transaction.voucher_type || 'Posted transaction'} ·{' '}
                        {toCalendarDate(transaction.date || transaction.created_at) ||
                          'No date'}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.transactionAmount,
                        debit > 0 ? styles.debitAmount : styles.creditAmount,
                      ]}
                    >
                      {money(debit || credit)} {debit > 0 ? 'DR' : 'CR'}
                    </Text>
                  </View>
                  {transaction.description ? (
                    <Text numberOfLines={2} style={styles.transactionDescription}>
                      {transaction.description}
                    </Text>
                  ) : null}
                </View>
              );
            })
          ) : (
            <View style={styles.emptyTransactions}>
              <BookOpen size={28} color={colors.inkMuted} />
              <Text style={styles.emptyTitle}>No posted transactions</Text>
              <Text style={styles.emptyText}>
                Transactions posted to this account will appear here.
              </Text>
            </View>
          )}
        </>
      ) : null}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    loading: { alignItems: 'center', paddingVertical: 90 },
    loadingText: { color: colors.inkMuted, fontSize: 12, marginTop: 12 },
    errorCard: {
      alignItems: 'center',
      padding: 28,
      marginTop: 30,
      borderRadius: radius.lg,
      backgroundColor: colors.dangerSoft,
    },
    errorTitle: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 10 },
    errorText: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
      marginTop: 5,
    },
    retry: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 16,
      paddingVertical: 11,
      marginTop: 16,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    retryText: { color: colors.white, fontSize: 11, fontWeight: '900' },
    hero: {
      minHeight: 128,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 13,
      padding: 16,
      marginTop: 8,
      borderRadius: radius.lg,
    },
    heroIcon: {
      width: 54,
      height: 54,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 18,
    },
    heroInitial: { fontSize: 17, fontWeight: '900' },
    heroLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '700' },
    heroAmount: { color: colors.ink, fontSize: 23, fontWeight: '900', marginTop: 4 },
    balanceSide: { fontSize: 9, fontWeight: '900', marginTop: 4 },
    statusBadge: {
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.secondarySoft,
    },
    statusText: { color: colors.secondary, fontSize: 7, fontWeight: '900' },
    inactiveBadge: { backgroundColor: colors.dangerSoft },
    inactiveText: { color: colors.danger },
    actionRow: { flexDirection: 'row', gap: 10, marginTop: 13 },
    actionButton: { flex: 1, minHeight: 50, paddingHorizontal: 10 },
    sectionTitle: {
      color: colors.ink,
      fontSize: 14,
      fontWeight: '900',
      marginTop: 21,
      marginBottom: 9,
    },
    sectionHeading: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
    },
    sectionCount: { color: colors.inkMuted, fontSize: 9, fontWeight: '700', marginBottom: 10 },
    infoCard: {
      paddingHorizontal: 15,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    infoRow: {
      minHeight: 51,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 20,
      paddingVertical: 11,
    },
    infoLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '700' },
    infoValue: {
      flex: 1,
      color: colors.ink,
      fontSize: 11,
      fontWeight: '800',
      textAlign: 'right',
      textTransform: 'capitalize',
    },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    linkedAccount: {
      minHeight: 72,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      padding: 13,
      marginBottom: 9,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    linkedIcon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    linkedName: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    linkedMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
    pressed: { opacity: 0.82 },
    descriptionCard: { padding: 15, borderRadius: radius.lg, backgroundColor: colors.surface },
    description: { color: colors.ink, fontSize: 12, lineHeight: 19 },
    transactionCard: {
      padding: 14,
      marginBottom: 9,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    transactionTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    voucherNumber: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    transactionMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
    transactionAmount: { fontSize: 11, fontWeight: '900' },
    debitAmount: { color: colors.primary },
    creditAmount: { color: colors.secondary },
    transactionDescription: {
      color: colors.inkMuted,
      fontSize: 10,
      lineHeight: 15,
      paddingTop: 9,
      marginTop: 9,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    emptyTransactions: {
      alignItems: 'center',
      padding: 28,
      marginBottom: 18,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    emptyTitle: { color: colors.ink, fontSize: 14, fontWeight: '900', marginTop: 9 },
    emptyText: {
      color: colors.inkMuted,
      fontSize: 10,
      lineHeight: 15,
      textAlign: 'center',
      marginTop: 4,
    },
  });
