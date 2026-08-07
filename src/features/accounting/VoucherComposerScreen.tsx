import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { Check, ChevronDown, Plus, Search, Trash2, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';

import { createVoucher, fetchVoucherCreateData, type VoucherCreateData, type VoucherLedgerAccount } from '@/api/vouchers';
import { getApiErrorMessage } from '@/api/client';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Screen } from '@/components/ui/Screen';
import { validateVoucherDraft, voucherDraftTotals, type VoucherDraftEntry } from '@/features/accounting/voucher-draft';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

const today = () => new Date().toISOString().slice(0, 10);
const emptyEntry = (): VoucherDraftEntry => ({
  id: Crypto.randomUUID(),
  ledgerAccountId: null,
  debit: '',
  credit: '',
  particulars: '',
});

const accountName = (account: VoucherLedgerAccount) => account.display_name || account.name;

export function VoucherComposerScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const sync = useSyncStore((state) => state.sync);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';
  const [voucherTypeId, setVoucherTypeId] = useState<number | null>(null);
  const [date, setDate] = useState('');
  const [reference, setReference] = useState('');
  const [narration, setNarration] = useState('');
  const [entries, setEntries] = useState<VoucherDraftEntry[]>(() => [emptyEntry(), emptyEntry()]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null);
  const [accountSearch, setAccountSearch] = useState('');

  const voucherQuery = useQuery<VoucherCreateData>({
    queryKey: ['voucher-create-data', session?.tenant.slug],
    queryFn: () => fetchVoucherCreateData(session!.tenant.slug),
    enabled: Boolean(session),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const formData = voucherQuery.data ?? null;
  const resolvedVoucherTypeId = voucherTypeId ?? formData?.selected_type?.id ?? formData?.voucher_types[0]?.id ?? null;
  const resolvedDate = date || formData?.defaults?.voucher_date || today();

  const accountsById = useMemo(
    () => new Map((formData?.ledger_accounts ?? []).map((account) => [account.id, account])),
    [formData?.ledger_accounts],
  );
  const filteredAccounts = useMemo(() => {
    const needle = accountSearch.trim().toLocaleLowerCase();
    if (!needle) return formData?.ledger_accounts ?? [];
    return (formData?.ledger_accounts ?? []).filter((account) =>
      [account.name, account.display_name, account.code, account.account_group_name]
        .filter(Boolean)
        .some((value) => String(value).toLocaleLowerCase().includes(needle)),
    );
  }, [accountSearch, formData?.ledger_accounts]);
  const totals = useMemo(() => voucherDraftTotals(entries), [entries]);
  const balanced = totals.debit > 0 && totals.difference <= 0.01;

  const changeEntry = (id: string, key: 'debit' | 'credit' | 'particulars', value: string) => {
    setEntries((current) => current.map((entry) => {
      if (entry.id !== id) return entry;
      if (key === 'debit' && Number(value) > 0) return { ...entry, debit: value, credit: '' };
      if (key === 'credit' && Number(value) > 0) return { ...entry, credit: value, debit: '' };
      return { ...entry, [key]: value };
    }));
    setFormError(null);
  };

  const selectAccount = (account: VoucherLedgerAccount) => {
    if (!activeEntryId) return;
    setEntries((current) => current.map((entry) => entry.id === activeEntryId
      ? { ...entry, ledgerAccountId: account.id }
      : entry));
    setActiveEntryId(null);
    setAccountSearch('');
    setFormError(null);
  };

  const save = async () => {
    if (!session) return;
    const validationError = validateVoucherDraft({ voucherTypeId: resolvedVoucherTypeId, date: resolvedDate, entries });
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const result = await createVoucher(session.tenant.slug, {
        voucher_type_id: resolvedVoucherTypeId!,
        voucher_date: resolvedDate,
        reference_number: reference.trim() || null,
        narration: narration.trim() || null,
        entries: entries.map((entry) => ({
          ledger_account_id: entry.ledgerAccountId!,
          debit_amount: Number(entry.debit || 0),
          credit_amount: Number(entry.credit || 0),
          particulars: entry.particulars.trim() || null,
        })),
      });
      void sync();
      Alert.alert('Voucher created', result.message, [{ text: 'Done', onPress: () => router.back() }]);
    } catch (error) {
      Alert.alert('Voucher not created', getApiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Screen contentContainerStyle={styles.content}>
        <AppHeader back title="New voucher" subtitle="Create a balanced accounting voucher online" />

        {voucherQuery.isLoading ? (
          <View style={styles.loading}><ActivityIndicator size="large" color={colors.primary} /><Text style={styles.loadingText}>Loading voucher accounts…</Text></View>
        ) : voucherQuery.error ? (
          <View style={styles.errorCard}><Text style={styles.errorTitle}>Voucher form unavailable</Text><Text style={styles.errorText}>{getApiErrorMessage(voucherQuery.error)}</Text><Button label="Try again" variant="secondary" onPress={() => void voucherQuery.refetch()} style={styles.retry} /></View>
        ) : (
          <>
            <View style={styles.onlineNotice}><Text style={styles.onlineTitle}>Online creation</Text><Text style={styles.onlineText}>The server validates and saves this voucher immediately. Debits and credits must balance.</Text></View>

            <Text style={styles.section}>Voucher type</Text>
            <View style={styles.typeGrid}>
              {(formData?.voucher_types ?? []).map((type) => {
                const selected = type.id === resolvedVoucherTypeId;
                return <Pressable key={type.id} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => { setVoucherTypeId(type.id); setFormError(null); }} style={[styles.typeChoice, selected && styles.typeSelected]}><View style={[styles.typeCheck, selected && styles.typeCheckSelected]}>{selected ? <Check size={14} color={colors.white} /> : null}</View><View style={styles.typeCopy}><Text style={[styles.typeName, selected && styles.typeNameSelected]}>{type.name}</Text><Text numberOfLines={1} style={styles.typeCode}>{type.code}</Text></View></Pressable>;
              })}
            </View>

            <Text style={styles.section}>Voucher details</Text>
            <View style={styles.card}>
              <FormField label="Voucher date" value={resolvedDate} onChangeText={(value) => { setDate(value); setFormError(null); }} placeholder="YYYY-MM-DD" />
              <FormField label="Reference (optional)" value={reference} onChangeText={setReference} />
              <FormField label="Narration (optional)" value={narration} onChangeText={setNarration} multiline />
            </View>

            <View style={styles.sectionRow}><Text style={styles.section}>Entries</Text><Pressable accessibilityRole="button" onPress={() => setEntries((current) => [...current, emptyEntry()])} style={styles.addEntry}><Plus size={17} color={colors.primary} /><Text style={styles.addEntryText}>Add entry</Text></Pressable></View>
            {entries.map((entry, index) => {
              const selectedAccount = entry.ledgerAccountId ? accountsById.get(entry.ledgerAccountId) : null;
              return <View key={entry.id} style={styles.entryCard}>
                <View style={styles.entryHeader}><Text style={styles.entryTitle}>Entry {index + 1}</Text>{entries.length > 2 ? <Pressable accessibilityLabel={`Remove entry ${index + 1}`} hitSlop={10} onPress={() => setEntries((current) => current.filter((item) => item.id !== entry.id))}><Trash2 size={19} color={colors.danger} /></Pressable> : null}</View>
                <Text style={styles.fieldLabel}>Ledger account</Text>
                <Pressable accessibilityRole="button" onPress={() => setActiveEntryId(entry.id)} style={styles.accountSelect}><View style={styles.accountCopy}><Text numberOfLines={1} style={[styles.accountName, !selectedAccount && styles.accountPlaceholder]}>{selectedAccount ? accountName(selectedAccount) : 'Choose an account'}</Text>{selectedAccount?.code ? <Text style={styles.accountMeta}>{selectedAccount.code}{selectedAccount.account_group_name ? ` · ${selectedAccount.account_group_name}` : ''}</Text> : null}</View><ChevronDown size={19} color={colors.inkMuted} /></Pressable>
                <View style={styles.amountRow}><View style={styles.amountField}><FormField label={`Debit (${currency})`} value={entry.debit} onChangeText={(value) => changeEntry(entry.id, 'debit', value)} keyboardType="decimal-pad" placeholder="0.00" /></View><View style={styles.amountField}><FormField label={`Credit (${currency})`} value={entry.credit} onChangeText={(value) => changeEntry(entry.id, 'credit', value)} keyboardType="decimal-pad" placeholder="0.00" /></View></View>
                <FormField label="Particulars (optional)" value={entry.particulars} onChangeText={(value) => changeEntry(entry.id, 'particulars', value)} />
              </View>;
            })}

            <View style={[styles.totalsCard, balanced && styles.totalsBalanced]}><View style={styles.totalItem}><Text style={styles.totalLabel}>Debits</Text><Text style={styles.totalValue}>{currency}{totals.debit.toLocaleString(undefined, { minimumFractionDigits: 2 })}</Text></View><View style={styles.totalItem}><Text style={styles.totalLabel}>Credits</Text><Text style={styles.totalValue}>{currency}{totals.credit.toLocaleString(undefined, { minimumFractionDigits: 2 })}</Text></View><View style={styles.balanceState}>{balanced ? <Check size={18} color={colors.secondary} /> : null}<Text style={[styles.balanceText, balanced && styles.balanceTextReady]}>{balanced ? 'Balanced' : `${currency}${totals.difference.toLocaleString(undefined, { minimumFractionDigits: 2 })} difference`}</Text></View></View>
            {formError ? <Text accessibilityRole="alert" style={styles.formError}>{formError}</Text> : null}
            <Button label="Create voucher" loading={saving} onPress={() => void save()} />
          </>
        )}
      </Screen>

      <Modal visible={activeEntryId !== null} animationType="slide" onRequestClose={() => setActiveEntryId(null)}>
        <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}><View><Text style={styles.modalTitle}>Select account</Text><Text style={styles.modalSubtitle}>{filteredAccounts.length} available accounts</Text></View><Pressable accessibilityLabel="Close account selector" onPress={() => setActiveEntryId(null)} style={styles.close}><X size={21} color={colors.ink} /></Pressable></View>
          <View style={styles.search}><Search size={18} color={colors.inkMuted} /><TextInput autoFocus value={accountSearch} onChangeText={setAccountSearch} placeholder="Search name, code or group" placeholderTextColor={colors.inkMuted} style={styles.searchInput} /></View>
          <FlatList data={filteredAccounts} keyExtractor={(account) => String(account.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.accountList} renderItem={({ item }) => <Pressable onPress={() => selectAccount(item)} style={styles.accountRow}><View style={styles.accountRowIcon}><Text style={styles.accountRowInitial}>{accountName(item).charAt(0).toUpperCase()}</Text></View><View style={styles.accountRowCopy}><Text numberOfLines={1} style={styles.accountRowName}>{accountName(item)}</Text><Text numberOfLines={1} style={styles.accountRowMeta}>{[item.code, item.account_group_name, item.account_type].filter(Boolean).join(' · ')}</Text></View></Pressable>} ListEmptyComponent={<View style={styles.emptyAccounts}><Text style={styles.errorTitle}>No matching account</Text><Text style={styles.errorText}>Try a different account name or code.</Text></View>} />
        </SafeAreaView>
      </Modal>
    </>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  content: { paddingBottom: 54 }, loading: { alignItems: 'center', paddingVertical: 80 }, loadingText: { color: colors.inkMuted, fontSize: 12, marginTop: 12 },
  errorCard: { alignItems: 'center', padding: 22, marginTop: 20, borderRadius: radius.lg, backgroundColor: colors.surface }, errorTitle: { color: colors.ink, fontSize: 16, fontWeight: '800', textAlign: 'center' }, errorText: { color: colors.inkMuted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 }, retry: { alignSelf: 'stretch', marginTop: 16 },
  onlineNotice: { padding: 14, marginTop: 8, borderRadius: radius.md, backgroundColor: colors.primarySoft }, onlineTitle: { color: colors.primary, fontSize: 13, fontWeight: '800' }, onlineText: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 4 },
  section: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 22, marginBottom: 10 }, sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, addEntry: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 8, marginTop: 14, borderRadius: radius.pill, backgroundColor: colors.primarySoft }, addEntryText: { color: colors.primary, fontSize: 11, fontWeight: '800' },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 }, typeChoice: { width: '48%', minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 9, padding: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface }, typeSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft }, typeCheck: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.border, borderRadius: 8 }, typeCheckSelected: { borderColor: colors.primary, backgroundColor: colors.primary }, typeCopy: { flex: 1 }, typeName: { color: colors.ink, fontSize: 12, fontWeight: '800' }, typeNameSelected: { color: colors.primary }, typeCode: { color: colors.inkMuted, fontSize: 9, marginTop: 2 },
  card: { padding: 15, paddingBottom: 1, borderRadius: radius.lg, backgroundColor: colors.surface }, entryCard: { padding: 15, marginBottom: 11, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card }, entryHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 13 }, entryTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' }, fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 7 },
  accountSelect: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 13, marginBottom: 15, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.canvas }, accountCopy: { flex: 1 }, accountName: { color: colors.ink, fontSize: 13, fontWeight: '700' }, accountPlaceholder: { color: colors.inkMuted, fontWeight: '500' }, accountMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 3 }, amountRow: { flexDirection: 'row', gap: 10 }, amountField: { flex: 1 },
  totalsCard: { padding: 15, marginVertical: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface, flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, totalsBalanced: { borderColor: colors.secondary, backgroundColor: colors.secondarySoft }, totalItem: { flex: 1, minWidth: 100 }, totalLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '700' }, totalValue: { color: colors.ink, fontSize: 16, fontWeight: '900', marginTop: 4 }, balanceState: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }, balanceText: { color: colors.warningInk, fontSize: 11, fontWeight: '800' }, balanceTextReady: { color: colors.secondary }, formError: { color: colors.danger, fontSize: 12, lineHeight: 18, marginBottom: 12, textAlign: 'center' },
  modal: { flex: 1, backgroundColor: colors.canvas }, modalHeader: { minHeight: 76, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, backgroundColor: colors.surface }, modalTitle: { color: colors.ink, fontSize: 20, fontWeight: '900' }, modalSubtitle: { color: colors.inkMuted, fontSize: 10, marginTop: 3 }, close: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.canvas },
  search: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 9, margin: 15, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface }, searchInput: { flex: 1, color: colors.ink, fontSize: 14 }, accountList: { paddingHorizontal: 15, paddingBottom: 30, gap: 8 }, accountRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12, borderRadius: radius.md, backgroundColor: colors.surface }, accountRowIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.primarySoft }, accountRowInitial: { color: colors.primary, fontSize: 15, fontWeight: '900' }, accountRowCopy: { flex: 1 }, accountRowName: { color: colors.ink, fontSize: 13, fontWeight: '800' }, accountRowMeta: { color: colors.inkMuted, fontSize: 10, marginTop: 4 }, emptyAccounts: { alignItems: 'center', paddingVertical: 80 },
});
