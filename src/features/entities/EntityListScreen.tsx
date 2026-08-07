import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ChevronRight, Plus, Search } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { listRecords, type LocalRecord } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { entityConfigs, entityName, isEntityKind, type EntityKind } from '@/features/entities/entity-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export function EntityListScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { kind: rawKind } = useLocalSearchParams<{ kind: string }>();
  const kind: EntityKind = isEntityKind(rawKind ?? '') ? rawKind as EntityKind : 'customers';
  const config = entityConfigs[kind];
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const [search, setSearch] = useState('');
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const canCreate = bootstrap?.sync.pushable_tables.includes(config.table) === true;
  const scopeKey = session ? sessionScopeKey(session) : null;

  const load = useCallback(async () => {
    if (!scopeKey) return;
    setRecords(await listRecords(scopeKey, config.table, search, 500));
  }, [config.table, scopeKey, search]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const subtitle = useMemo(() => `${records.length} available offline`, [records.length]);

  return (
    <Screen scroll={false}>
      <AppHeader
        back title={config.title} subtitle={subtitle}
        action={canCreate ? (
          <Pressable accessibilityLabel={`Add ${config.singular}`} onPress={() => router.push({ pathname: '/entities/[kind]/edit', params: { kind } })} style={styles.add}>
            <Plus size={22} color={colors.white} />
          </Pressable>
        ) : undefined}
      />
      <View style={styles.search}>
        <Search size={19} color={colors.inkMuted} />
        <TextInput
          value={search} onChangeText={setSearch}
          placeholder={`Search ${config.title.toLowerCase()}`} placeholderTextColor="#9AA1B3"
          style={styles.searchInput}
        />
      </View>
      <FlatList
        data={records}
        keyExtractor={(item) => item.syncUuid}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={records.length ? styles.list : styles.emptyList}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/entities/[kind]/edit', params: { kind, syncUuid: item.syncUuid } })}
            style={styles.row}
          >
            <View style={styles.avatar}><Text style={styles.avatarText}>{entityName(kind, item.data).charAt(0).toUpperCase()}</Text></View>
            <View style={styles.rowCopy}>
              <Text numberOfLines={1} style={styles.name}>{entityName(kind, item.data)}</Text>
              <Text numberOfLines={1} style={styles.meta}>{String(item.data.email || item.data.sku || item.data.symbol || item.data.phone || 'No extra details')}</Text>
              <SyncStatusBadge status={item.syncStatus} />
            </View>
            <ChevronRight size={19} color={colors.inkMuted} />
          </Pressable>
        )}
        ListEmptyComponent={(
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{search ? 'No matching records' : `No ${config.title.toLowerCase()} yet`}</Text>
            <Text style={styles.emptyText}>{search ? 'Try another name, phone, SKU or email.' : canCreate ? `Add your first ${config.singular}; it will sync when online.` : 'Connect to sync available records.'}</Text>
          </View>
        )}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  add: { width: 44, height: 44, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  search: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, marginVertical: 10, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, color: colors.ink, fontSize: 15 },
  list: { paddingBottom: 32, gap: 10 }, emptyList: { flexGrow: 1, justifyContent: 'center', paddingBottom: 80 },
  row: { minHeight: 86, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, backgroundColor: colors.surface, ...shadow.card },
  avatar: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  avatarText: { color: colors.primary, fontSize: 18, fontWeight: '800' }, rowCopy: { flex: 1, gap: 3 },
  name: { color: colors.ink, fontSize: 15, fontWeight: '800' }, meta: { color: colors.inkMuted, fontSize: 12, marginBottom: 3 },
  empty: { alignItems: 'center', paddingHorizontal: 28 }, emptyTitle: { color: colors.ink, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: colors.inkMuted, fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 7 },
});
