import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ChevronRight, FileText, Plus } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { listRecords, type LocalRecord } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { documentConfigs, isDocumentKind, lineTotal, type DocumentKind, type DraftLine } from '@/features/documents/document-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

function total(record: LocalRecord): number {
  const direct = Number(record.data.total_amount ?? 0);
  if (direct) return direct;
  return Array.isArray(record.data.items) ? (record.data.items as DraftLine[]).reduce((sum, line) => sum + lineTotal({
    productSyncUuid: String((line as Record<string, unknown>).product_sync_uuid ?? line.productSyncUuid ?? ''),
    name: line.name ?? '', quantity: String(line.quantity ?? 0), rate: String(line.rate ?? 0), discount: String(line.discount ?? 0),
  }), 0) : 0;
}

export function DocumentListScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ kind: string }>();
  const kind: DocumentKind = isDocumentKind(params.kind ?? '') ? params.kind as DocumentKind : 'invoices';
  const config = documentConfigs[kind];
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const canCreate = bootstrap?.sync.pushable_tables.includes(config.table) === true;
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';
  const load = useCallback(async () => { if (scopeKey) setRecords(await listRecords(scopeKey, config.table, '', 500)); }, [config.table, scopeKey]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <Screen scroll={false}>
      <AppHeader back title={config.title} subtitle={`${records.length} saved on this device`} action={canCreate ? <Pressable onPress={() => router.push({ pathname: '/documents/[kind]/edit', params: { kind } })} style={styles.add}><Plus size={22} color={colors.white} /></Pressable> : undefined} />
      <FlatList data={records} keyExtractor={(item) => item.syncUuid} contentContainerStyle={records.length ? styles.list : styles.emptyList}
        renderItem={({ item }) => {
          const number = item.data.voucher_number ?? item.data.quotation_number ?? item.data.client_voucher_number ?? item.data.client_quotation_number ?? `MOBILE-${item.syncUuid.slice(0, 8).toUpperCase()}`;
          const date = item.data.voucher_date ?? item.data.quotation_date ?? item.updatedAt;
          return <Pressable onPress={() => router.push({ pathname: '/documents/[kind]/edit', params: { kind, syncUuid: item.syncUuid } })} style={styles.row}>
            <View style={styles.icon}><FileText size={21} color={colors.primary} /></View><View style={styles.copy}><Text style={styles.number}>{String(number)}</Text><Text style={styles.meta}>{date ? new Date(String(date)).toLocaleDateString() : 'No date'} · {currency}{total(item).toLocaleString()}</Text><SyncStatusBadge status={item.syncStatus} /></View><ChevronRight size={18} color={colors.inkMuted} />
          </Pressable>;
        }}
        ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyTitle}>No {config.title.toLowerCase()} yet</Text><Text style={styles.emptyText}>{canCreate ? `Create a ${config.singular} online or offline. It will receive an official number after sync.` : 'Your current role has no document access.'}</Text></View>}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  add: { width: 44, height: 44, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }, list: { gap: 10, paddingTop: 12, paddingBottom: 40 }, emptyList: { flexGrow: 1, justifyContent: 'center', paddingBottom: 70 },
  row: { minHeight: 88, borderRadius: radius.md, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, ...shadow.card }, icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }, copy: { flex: 1, gap: 4 }, number: { color: colors.ink, fontSize: 15, fontWeight: '800' }, meta: { color: colors.inkMuted, fontSize: 12 },
  empty: { alignItems: 'center', paddingHorizontal: 30 }, emptyTitle: { color: colors.ink, fontSize: 18, fontWeight: '800' }, emptyText: { color: colors.inkMuted, textAlign: 'center', fontSize: 13, lineHeight: 20, marginTop: 7 },
});
