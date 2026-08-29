import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Database, Search } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { listRecords, type LocalRecord } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { useAuthStore } from '@/stores/auth-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

const titles: Record<string, string> = {
  ledger_accounts: 'Accounts',
  voucher_types: 'Voucher types',
  stock_locations: 'Stock locations',
  cash_registers: 'Cash registers',
  cash_register_sessions: 'Register sessions',
  payment_methods: 'Payment methods',
  sale_items: 'Sale items',
  quotation_items: 'Quotation items',
  voucher_entries: 'Voucher entries',
};
function label(data: Record<string, unknown>): string {
  return String(
    data.name ??
      data.code ??
      data.number ??
      data.sale_number ??
      data.reference_number ??
      data.sync_uuid ??
      'Record',
  );
}

export function RecordsListScreen({ tableOverride }: { tableOverride?: string } = {}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const { table: routeTable = '' } = useLocalSearchParams<{ table: string }>();
  const table = tableOverride ?? routeTable;
  const session = useAuthStore((state) => state.session);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const [search, setSearch] = useState('');
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const load = useCallback(async () => {
    if (scopeKey && table) setRecords(await listRecords(scopeKey, table, search, 500));
  }, [scopeKey, search, table]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  return (
    <Screen scroll={false}>
      <AppHeader
        back
        title={titles[table] ?? table.replaceAll('_', ' ')}
        subtitle={`${records.length} cached records`}
      />
      <View style={styles.search}>
        <Search size={18} color={colors.inkMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search cached records"
          placeholderTextColor={colors.inkMuted}
          style={styles.input}
        />
      </View>
      <FlatList
        data={records}
        keyExtractor={(item) => item.syncUuid}
        contentContainerStyle={records.length ? styles.list : styles.emptyList}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <View style={styles.icon}>
              <Database size={19} color={colors.primary} />
            </View>
            <View style={styles.copy}>
              <Text numberOfLines={1} style={styles.title}>
                {label(item.data)}
              </Text>
              <Text numberOfLines={1} style={styles.meta}>
                {String(
                  item.data.code ?? item.data.description ?? item.data.status ?? 'Reference data',
                )}
              </Text>
            </View>
            <View style={styles.syncCorner}>
              <SyncStatusBadge status={item.syncStatus} />
            </View>
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No cached records</Text>
            <Text style={styles.emptyText}>
              Connect and sync to make this reference available offline.
            </Text>
          </View>
        }
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    search: {
      minHeight: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 14,
      marginVertical: 10,
    },
    input: { flex: 1, color: colors.ink },
    list: { gap: 9, paddingBottom: 40 },
    emptyList: { flexGrow: 1, justifyContent: 'center', paddingBottom: 70 },
    row: {
      minHeight: 78,
      position: 'relative',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      padding: 14,
      paddingRight: 38,
    },
    syncCorner: { position: 'absolute', top: 8, right: 8, zIndex: 1 },
    icon: {
      width: 40,
      height: 40,
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    copy: { flex: 1, gap: 3 },
    title: { color: colors.ink, fontSize: 14, fontWeight: '800' },
    meta: { color: colors.inkMuted, fontSize: 11 },
    empty: { alignItems: 'center' },
    emptyTitle: { color: colors.ink, fontSize: 17, fontWeight: '800' },
    emptyText: { color: colors.inkMuted, textAlign: 'center', fontSize: 12, marginTop: 6 },
  });
