import { router, useLocalSearchParams } from 'expo-router';
import { Minus, PackagePlus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SyncStatusBadge } from '@/components/sync/SyncStatusBadge';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Screen } from '@/components/ui/Screen';
import { getRecord, listRecords, saveOfflineCreateOnlyRecord, type LocalRecord } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { entityName } from '@/features/entities/entity-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type CountLine = { productSyncUuid: string; name: string; observedBookQuantity: number; physicalQuantity: string; remarks: string };

export function PhysicalStockComposerScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { syncUuid } = useLocalSearchParams<{ syncUuid?: string }>();
  const auth = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const scopeKey = auth ? sessionScopeKey(auth) : null;
  const [record, setRecord] = useState<LocalRecord | null>(null);
  const [products, setProducts] = useState<LocalRecord[]>([]);
  const [locations, setLocations] = useState<LocalRecord[]>([]);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [remarks, setRemarks] = useState('');
  const [locationUuid, setLocationUuid] = useState('');
  const [lines, setLines] = useState<CountLine[]>([]);
  const [saving, setSaving] = useState(false);
  const canPush = bootstrap?.sync.pushable_tables.includes('physical_stock_vouchers') === true;
  const canEdit = canPush && record?.syncStatus !== 'synced';

  useEffect(() => {
    if (!scopeKey) return;
    void Promise.all([listRecords(scopeKey, 'products', '', 5000), listRecords(scopeKey, 'stock_locations', '', 200)]).then(([productRows, locationRows]) => {
      setProducts(productRows);
      setLocations(locationRows);
    });
    if (!syncUuid) return;
    void getRecord(scopeKey, 'physical_stock_vouchers', syncUuid).then((found) => {
      setRecord(found);
      if (!found) return;
      setDate(String(found.data.voucher_date ?? new Date().toISOString().slice(0, 10)).slice(0, 10));
      setReference(String(found.data.reference_number ?? ''));
      setRemarks(String(found.data.remarks ?? ''));
      setLocationUuid(String(found.data.stock_location_sync_uuid ?? ''));
      const items = Array.isArray(found.data.items) ? found.data.items as Record<string, unknown>[] : [];
      setLines(items.map((item) => ({ productSyncUuid: String(item.product_sync_uuid ?? ''), name: String(item.name ?? 'Product'), observedBookQuantity: Number(item.observed_book_quantity ?? 0), physicalQuantity: String(item.physical_quantity ?? 0), remarks: String(item.remarks ?? '') })));
    });
  }, [scopeKey, syncUuid]);

  const addProduct = (product: LocalRecord) => setLines((current) => current.some((line) => line.productSyncUuid === product.syncUuid) ? current : [...current, { productSyncUuid: product.syncUuid, name: entityName('products', product.data), observedBookQuantity: Number(product.data.current_stock ?? product.data.quantity ?? 0), physicalQuantity: String(product.data.current_stock ?? product.data.quantity ?? 0), remarks: '' }]);
  const save = async () => {
    if (!scopeKey || !canEdit) return;
    if (!lines.length) { Alert.alert('Add products', 'A physical count needs at least one product.'); return; }
    if (lines.some((line) => line.physicalQuantity.trim() === '' || Number(line.physicalQuantity) < 0)) { Alert.alert('Check quantities', 'Every physical quantity must be zero or greater.'); return; }
    const payload = { voucher_date: date, reference_number: reference || null, remarks: remarks || null, stock_location_sync_uuid: locationUuid || null, client_count_number: record?.data.client_count_number ?? `COUNT-${Date.now().toString(36).toUpperCase()}`, items: lines.map((line) => ({ product_sync_uuid: line.productSyncUuid, name: line.name, observed_book_quantity: line.observedBookQuantity, physical_quantity: Number(line.physicalQuantity), remarks: line.remarks || null })) };
    setSaving(true);
    try {
      await saveOfflineCreateOnlyRecord({ scopeKey, table: 'physical_stock_vouchers', data: payload, syncUuid: record?.syncUuid });
      router.back();
      void sync();
    } catch (error) {
      Alert.alert('Could not save count', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return <Screen>
    <AppHeader back title={record ? 'Review physical count' : 'New physical count'} subtitle="Actual quantities are saved offline; web approval changes stock" action={record ? <SyncStatusBadge status={record.syncStatus} /> : undefined} />
    {!canEdit ? <View style={styles.notice}><Text style={styles.noticeText}>This count has synced and is read-only on mobile. Review and approve it on the web before stock changes.</Text></View> : null}
    <View style={styles.card}><FormField label="Count date (YYYY-MM-DD)" value={date} onChangeText={setDate} editable={canEdit} /><FormField label="Reference" value={reference} onChangeText={setReference} editable={canEdit} /><FormField label="Count notes" value={remarks} onChangeText={setRemarks} multiline editable={canEdit} /></View>
    <Text style={styles.section}>Location (optional)</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}><Pressable disabled={!canEdit} onPress={() => setLocationUuid('')} style={[styles.chip, !locationUuid && styles.chipSelected]}><Text style={styles.chipText}>All stock</Text></Pressable>{locations.map((location) => <Pressable key={location.syncUuid} disabled={!canEdit} onPress={() => setLocationUuid(location.syncUuid)} style={[styles.chip, locationUuid === location.syncUuid && styles.chipSelected]}><Text style={styles.chipText}>{String(location.data.name ?? 'Location')}</Text></Pressable>)}</ScrollView>
    <Text style={styles.section}>Counted products</Text>{lines.map((line, index) => <View key={line.productSyncUuid} style={styles.line}><View style={styles.lineHeader}><View style={styles.lineCopy}><Text style={styles.lineTitle}>{line.name}</Text><Text style={styles.book}>Book quantity when captured: {line.observedBookQuantity.toLocaleString()}</Text></View>{canEdit ? <Pressable onPress={() => setLines((current) => current.filter((_, position) => position !== index))}><Minus size={18} color={colors.danger} /></Pressable> : null}</View><FormField label="Physical quantity" value={line.physicalQuantity} onChangeText={(value) => setLines((current) => current.map((item, position) => position === index ? { ...item, physicalQuantity: value } : item))} keyboardType="decimal-pad" editable={canEdit} /><FormField label="Line note" value={line.remarks} onChangeText={(value) => setLines((current) => current.map((item, position) => position === index ? { ...item, remarks: value } : item))} editable={canEdit} /></View>)}
    {canEdit ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.products}>{products.map((product) => <Pressable key={product.syncUuid} onPress={() => addProduct(product)} style={styles.product}><PackagePlus size={18} color={colors.primary} /><View style={styles.productCopy}><Text numberOfLines={1} style={styles.productText}>{entityName('products', product.data)}</Text><Text style={styles.productStock}>Book: {Number(product.data.current_stock ?? product.data.quantity ?? 0).toLocaleString()}</Text></View></Pressable>)}</ScrollView> : null}
    {canEdit ? <Button label="Save physical count" loading={saving} disabled={!lines.length} style={styles.button} onPress={() => void save()} /> : null}
  </Screen>;
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({ notice: { padding: 12, marginVertical: 8, borderRadius: radius.md, backgroundColor: colors.warningSoft }, noticeText: { color: colors.warningInk, fontSize: 12, lineHeight: 18 }, card: { marginTop: 12, padding: 16, paddingBottom: 2, borderRadius: radius.lg, backgroundColor: colors.surface }, section: { color: colors.ink, fontSize: 15, fontWeight: '800', marginTop: 20, marginBottom: 9 }, chips: { flexDirection: 'row', gap: 8, paddingBottom: 4 }, chip: { paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, backgroundColor: colors.surface }, chipSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft }, chipText: { color: colors.ink, fontSize: 12, fontWeight: '700' }, line: { padding: 15, paddingBottom: 2, marginBottom: 10, borderRadius: radius.md, backgroundColor: colors.surface }, lineHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }, lineCopy: { flex: 1 }, lineTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' }, book: { color: colors.inkMuted, fontSize: 11, marginTop: 3 }, products: { gap: 8, paddingBottom: 5 }, product: { width: 190, minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 9, padding: 11, borderRadius: radius.md, backgroundColor: colors.surface }, productCopy: { flex: 1 }, productText: { color: colors.ink, fontSize: 12, fontWeight: '700' }, productStock: { color: colors.inkMuted, fontSize: 10, marginTop: 3 }, button: { marginTop: 20 } });
