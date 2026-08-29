import { router, useFocusEffect } from 'expo-router';
import { ChevronRight, ClipboardCheck, Plus } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { listRecords, type LocalRecord } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export function PhysicalStockScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const canCreate = bootstrap?.sync.pushable_tables.includes('physical_stock_vouchers') === true;
  const load = useCallback(async () => {
    if (scopeKey) setRecords(await listRecords(scopeKey, 'physical_stock_vouchers', '', 500));
  }, [scopeKey]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <Screen scroll={false}>
      <AppHeader
        back
        title="Physical stock"
        subtitle="Offline counts, reviewed before stock changes"
        action={
          canCreate ? (
            <Pressable
              onPress={() => router.push('/inventory/physical-stock/edit')}
              style={styles.add}
            >
              <Plus size={22} color={colors.white} />
            </Pressable>
          ) : undefined
        }
      />
      <FlatList
        data={records}
        keyExtractor={(item) => item.syncUuid}
        contentContainerStyle={records.length ? styles.list : styles.emptyList}
        renderItem={({ item }) => (
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/inventory/physical-stock/edit',
                params: { syncUuid: item.syncUuid },
              })
            }
            style={styles.row}
          >
            <View style={styles.icon}>
              <ClipboardCheck size={20} color={colors.primary} />
            </View>
            <View style={styles.copy}>
              <Text style={styles.title}>
                {String(
                  item.data.voucher_number ??
                    item.data.client_count_number ??
                    `COUNT-${item.syncUuid.slice(0, 8).toUpperCase()}`,
                )}
              </Text>
              <Text style={styles.meta}>
                {String(item.data.voucher_date ?? '').slice(0, 10)} ·{' '}
                {Array.isArray(item.data.items)
                  ? item.data.items.length
                  : Number(item.data.total_items ?? 0)}{' '}
                items
              </Text>
            </View>
            <ChevronRight size={18} color={colors.inkMuted} />
            <View style={styles.syncCorner}>
              <SyncStatusBadge status={item.syncStatus} />
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No physical counts</Text>
            <Text style={styles.emptyText}>
              Start a count, enter actual quantities offline, and sync it for review on the web.
            </Text>
          </View>
        }
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    add: {
      width: 44,
      height: 44,
      borderRadius: 15,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    list: { gap: 9, paddingTop: 10, paddingBottom: 40 },
    emptyList: { flexGrow: 1, justifyContent: 'center', paddingBottom: 70 },
    row: {
      minHeight: 86,
      position: 'relative',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 14,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    syncCorner: { position: 'absolute', top: 8, right: 8, zIndex: 1 },
    icon: {
      width: 42,
      height: 42,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    copy: { flex: 1, gap: 3 },
    title: { color: colors.ink, fontSize: 14, fontWeight: '800' },
    meta: { color: colors.inkMuted, fontSize: 11 },
    empty: { alignItems: 'center', paddingHorizontal: 30 },
    emptyTitle: { color: colors.ink, fontSize: 17, fontWeight: '800' },
    emptyText: {
      color: colors.inkMuted,
      textAlign: 'center',
      fontSize: 12,
      lineHeight: 18,
      marginTop: 6,
    },
  });
