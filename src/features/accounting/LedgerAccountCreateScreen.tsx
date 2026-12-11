import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { AlertCircle, Check, ChevronDown, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getApiErrorMessage } from '@/api/client';
import {
  createLedgerAccount,
  fetchLedgerAccountCreateData,
  type LedgerAccountType,
} from '@/api/ledger-accounts';
import { AmountField } from '@/components/ui/AmountField';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Screen } from '@/components/ui/Screen';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { DateField } from '@/components/ui/DateField';
import { toCalendarDate } from '@/utils/calendar-date';

type PickerKind = 'group' | 'parent' | null;
type PickerItem = { id: number; label: string; meta: string };

const fallbackAccountTypes: { value: LedgerAccountType; label: string; description: string; balance_type: 'debit' | 'credit' }[] = [
  { value: 'asset', label: 'Asset', description: 'Resources owned by the business', balance_type: 'debit' },
  { value: 'liability', label: 'Liability', description: 'Debts and obligations', balance_type: 'credit' },
  { value: 'equity', label: 'Equity', description: "Owner's stake", balance_type: 'credit' },
  { value: 'income', label: 'Income', description: 'Revenue and earnings', balance_type: 'credit' },
  { value: 'expense', label: 'Expense', description: 'Costs and expenditures', balance_type: 'debit' },
];

function suggestedCode(type: LedgerAccountType, codes: string[]): string {
  const prefix: Record<LedgerAccountType, number> = { asset: 1000, liability: 2000, equity: 3000, income: 4000, expense: 5000 };
  const floor = prefix[type];
  const ceiling = floor + 999;
  const highest = codes
    .map((code) => Number(code))
    .filter((code) => Number.isInteger(code) && code >= floor && code <= ceiling)
    .reduce((max, code) => Math.max(max, code), floor - 1);
  return String(highest + 1);
}

export function LedgerAccountCreateScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const sync = useSyncStore((state) => state.sync);
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [codeEdited, setCodeEdited] = useState(false);
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<LedgerAccountType>('asset');
  const [groupId, setGroupId] = useState<number | null>(null);
  const [parentId, setParentId] = useState<number | null>(null);
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingDate, setOpeningDate] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [picker, setPicker] = useState<PickerKind>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const createDataQuery = useQuery({
    queryKey: ['ledger-account-create-data', session?.tenant.slug],
    queryFn: () => fetchLedgerAccountCreateData(session!.tenant.slug),
    enabled: Boolean(session),
    staleTime: 5 * 60 * 1000,
  });
  const createData = createDataQuery.data;
  const accountTypes = createData?.account_types?.length ? createData.account_types : fallbackAccountTypes;
  const allGroups = useMemo(() => (createData?.account_groups ?? []).flatMap((section) => section.groups.map((group) => ({ ...group, nature: group.nature || section.nature }))), [createData?.account_groups]);
  const groupsForType = useMemo(() => {
    const matching = allGroups.filter((group) => group.nature.toLocaleLowerCase() === accountType);
    return matching.length ? matching : allGroups;
  }, [accountType, allGroups]);
  const parentsForType = useMemo(() => (createData?.parent_accounts ?? []).filter((account) => account.account_type === accountType), [accountType, createData?.parent_accounts]);
  const selectedGroup = allGroups.find((group) => group.id === groupId) ?? null;
  const selectedParent = (createData?.parent_accounts ?? []).find((account) => account.id === parentId) ?? null;
  const resolvedCode = code || (!codeEdited && createData ? suggestedCode(accountType, createData.parent_accounts.map((account) => account.code)) : '');
  const resolvedOpeningDate =
    openingDate || toCalendarDate(createData?.defaults.opening_balance_date) || '';

  const selectType = (type: LedgerAccountType) => {
    setAccountType(type);
    setGroupId(null);
    setParentId(null);
    setFormError(null);
  };

  const pickerItems = useMemo<PickerItem[]>(() => picker === 'group'
    ? groupsForType.map((group) => ({ id: group.id, label: group.name, meta: `${group.code} · ${group.nature}` }))
    : parentsForType.map((account) => ({ id: account.id, label: account.name, meta: account.code })), [groupsForType, parentsForType, picker]);

  const choosePickerItem = (item: PickerItem) => {
    if (picker === 'group') setGroupId(item.id);
    if (picker === 'parent') setParentId(item.id);
    setPicker(null);
    setFormError(null);
  };

  const save = async () => {
    if (!session) return;
    if (!resolvedCode.trim()) return setFormError('Enter an account code.');
    if (!name.trim()) return setFormError('Enter an account name.');
    if (!groupId) return setFormError('Choose an account group.');
    if (!resolvedOpeningDate.trim()) return setFormError('Enter an opening balance date.');

    setSaving(true);
    setFormError(null);
    try {
      const result = await createLedgerAccount(session.tenant.slug, {
        code: resolvedCode.trim().toUpperCase(),
        name: name.trim(),
        account_type: accountType,
        account_group_id: groupId,
        parent_id: parentId,
        opening_balance: Number(openingBalance || 0),
        opening_balance_date: resolvedOpeningDate.trim(),
        description: description.trim() || null,
        is_active: isActive,
      });
      await queryClient.invalidateQueries({ queryKey: ['ledger-accounts', session.tenant.slug] });
      await sync();
      await queryClient.invalidateQueries({ queryKey: ['cached-ledger-accounts'] });
      Alert.alert('Account created', result.message, [{
        text: 'View account',
        onPress: () => router.replace(`/accounting/accounts?id=${encodeURIComponent(String(result.ledgerAccount.id))}` as Href),
      }], { cancelable: false });
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  if (createDataQuery.isLoading) {
    return <Screen><AppHeader back title="Create account" subtitle="Add a ledger to the chart of accounts" /><View style={styles.loading}><ActivityIndicator size="large" color={colors.primary} /><Text style={styles.loadingText}>Loading account setup...</Text></View></Screen>;
  }

  if (createDataQuery.isError || !createData) {
    return <Screen><AppHeader back title="Create account" subtitle="Add a ledger to the chart of accounts" /><View style={styles.errorCard}><AlertCircle size={30} color={colors.danger} /><Text style={styles.errorTitle}>Account setup could not be loaded</Text><Text style={styles.errorText}>{getApiErrorMessage(createDataQuery.error)}</Text><Button label="Try again" onPress={() => void createDataQuery.refetch()} style={styles.retryButton} /></View></Screen>;
  }

  return (
    <>
      <Screen contentContainerStyle={styles.content}>
        <AppHeader back title="Create account" subtitle="Add a ledger to the chart of accounts" />

        <Text style={styles.sectionTitle}>Account classification</Text>
        <View style={styles.typeGrid}>
          {accountTypes.map((type) => <Pressable key={type.value} onPress={() => selectType(type.value)} style={[styles.typeCard, accountType === type.value && styles.typeCardSelected]}><View style={styles.typeHeading}><Text style={[styles.typeName, accountType === type.value && styles.typeNameSelected]}>{type.label}</Text>{accountType === type.value ? <Check size={16} color={colors.white} /> : null}</View><Text style={[styles.typeDescription, accountType === type.value && styles.typeDescriptionSelected]}>{type.description}</Text><Text style={[styles.normalBalance, accountType === type.value && styles.typeDescriptionSelected]}>Normal balance: {type.balance_type}</Text></Pressable>)}
        </View>

        <Text style={styles.sectionTitle}>Account information</Text>
        <View style={styles.card}>
          <FormField label="Account name" value={name} onChangeText={(value) => { setName(value); setFormError(null); }} placeholder="e.g. Office Internet Expense" />
          <FormField label="Account code" value={resolvedCode} onChangeText={(value) => { setCodeEdited(true); setCode(value.toUpperCase()); setFormError(null); }} placeholder="e.g. 5001" autoCapitalize="characters" />

          <Text style={styles.fieldLabel}>Account group</Text>
          <Pressable accessibilityRole="button" onPress={() => setPicker('group')} style={styles.selector}><View style={styles.flex}><Text style={[styles.selectorValue, !selectedGroup && styles.selectorPlaceholder]}>{selectedGroup?.name || 'Choose an account group'}</Text>{selectedGroup ? <Text style={styles.selectorMeta}>{selectedGroup.code} · {selectedGroup.nature}</Text> : null}</View><ChevronDown size={18} color={colors.inkMuted} /></Pressable>

          <Text style={styles.fieldLabel}>Parent account (optional)</Text>
          <Pressable accessibilityRole="button" onPress={() => setPicker('parent')} style={styles.selector}><View style={styles.flex}><Text style={[styles.selectorValue, !selectedParent && styles.selectorPlaceholder]}>{selectedParent?.name || 'No parent account'}</Text>{selectedParent ? <Text style={styles.selectorMeta}>{selectedParent.code}</Text> : null}</View><ChevronDown size={18} color={colors.inkMuted} /></Pressable>
        </View>

        <Text style={styles.sectionTitle}>Opening position</Text>
        <View style={styles.card}>
          <AmountField label="Opening balance" value={openingBalance} onChangeText={setOpeningBalance} allowNegative placeholder="0.00" />
          <Text style={styles.helpText}>Use a negative amount only when the opening balance is opposite to this account type’s normal balance.</Text>
          <DateField
            variant="form"
            label="Opening balance date"
            title="Choose opening balance date"
            value={resolvedOpeningDate}
            onChange={setOpeningDate}
            placeholder="Choose a date"
            clearable={false}
          />
        </View>

        <Text style={styles.sectionTitle}>Additional details</Text>
        <View style={styles.card}>
          <FormField label="Description (optional)" value={description} onChangeText={setDescription} placeholder="What this account is used for" multiline numberOfLines={3} />
          <View style={styles.activeRow}><View style={styles.flex}><Text style={styles.activeTitle}>Active account</Text><Text style={styles.activeText}>Active accounts can be selected for new transactions.</Text></View><Switch value={isActive} onValueChange={setIsActive} trackColor={{ false: colors.border, true: colors.primarySoft }} thumbColor={isActive ? colors.primary : colors.inkMuted} /></View>
        </View>

        {formError ? <View style={styles.formError}><AlertCircle size={17} color={colors.danger} /><Text accessibilityRole="alert" style={styles.formErrorText}>{formError}</Text></View> : null}
        <Button label="Create ledger account" loading={saving} onPress={() => void save()} />
      </Screen>

      <Modal visible={picker !== null} animationType="slide" onRequestClose={() => setPicker(null)}>
        <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}><View style={styles.flex}><Text style={styles.modalTitle}>{picker === 'group' ? 'Choose account group' : 'Choose parent account'}</Text><Text style={styles.modalSubtitle}>{picker === 'group' ? `Groups suitable for ${accountType} accounts` : `Optional ${accountType} parent account`}</Text></View><Pressable accessibilityLabel="Close selector" onPress={() => setPicker(null)} style={styles.close}><X size={21} color={colors.ink} /></Pressable></View>
          {picker === 'parent' ? <Pressable onPress={() => { setParentId(null); setPicker(null); }} style={styles.noneRow}><Text style={styles.noneTitle}>No parent account</Text><Text style={styles.noneText}>Create this as a main ledger account</Text></Pressable> : null}
          <FlatList data={pickerItems} keyExtractor={(item) => String(item.id)} contentContainerStyle={styles.pickerList} renderItem={({ item }) => <Pressable onPress={() => choosePickerItem(item)} style={styles.pickerRow}><View style={styles.pickerInitial}><Text style={styles.pickerInitialText}>{item.label.charAt(0).toUpperCase()}</Text></View><View style={styles.flex}><Text style={styles.pickerName}>{item.label}</Text><Text style={styles.pickerMeta}>{item.meta}</Text></View><ChevronDown size={17} color={colors.inkMuted} style={styles.pickerChevron} /></Pressable>} ListEmptyComponent={<View style={styles.emptyPicker}><Text style={styles.emptyPickerTitle}>No options available</Text><Text style={styles.emptyPickerText}>Choose a different account type or create the required account group on the web.</Text></View>} />
        </SafeAreaView>
      </Modal>
    </>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingBottom: 46 },
  loading: { alignItems: 'center', paddingVertical: 90 },
  loadingText: { color: colors.inkMuted, fontSize: 12, marginTop: 12 },
  errorCard: { alignItems: 'center', padding: 28, marginTop: 30, borderRadius: radius.lg, backgroundColor: colors.dangerSoft },
  errorTitle: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 10 },
  errorText: { color: colors.inkMuted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 5 },
  retryButton: { alignSelf: 'stretch', marginTop: 16 },
  sectionTitle: { color: colors.ink, fontSize: 14, fontWeight: '900', marginTop: 20, marginBottom: 9 },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  typeCard: { width: '48%', minHeight: 105, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  typeCardSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  typeHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  typeName: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  typeNameSelected: { color: colors.white },
  typeDescription: { color: colors.inkMuted, fontSize: 9, lineHeight: 13, marginTop: 5 },
  typeDescriptionSelected: { color: 'rgba(255,255,255,0.78)' },
  normalBalance: { color: colors.primary, fontSize: 8, fontWeight: '800', marginTop: 7, textTransform: 'capitalize' },
  card: { padding: 15, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card },
  fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 7 },
  selector: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, marginBottom: 16, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.canvas },
  selectorValue: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  selectorPlaceholder: { color: colors.inkMuted, fontWeight: '500' },
  selectorMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 4, textTransform: 'capitalize' },
  helpText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: -9, marginBottom: 14 },
  activeRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12 },
  activeTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  activeText: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 3 },
  formError: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, marginVertical: 13, borderRadius: radius.md, backgroundColor: colors.dangerSoft },
  formErrorText: { flex: 1, color: colors.danger, fontSize: 11, lineHeight: 16, fontWeight: '700' },
  modal: { flex: 1, backgroundColor: colors.canvas },
  modalHeader: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, backgroundColor: colors.surface },
  modalTitle: { color: colors.ink, fontSize: 19, fontWeight: '900' },
  modalSubtitle: { color: colors.inkMuted, fontSize: 10, marginTop: 3, textTransform: 'capitalize' },
  close: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.canvas },
  noneRow: { padding: 15, marginHorizontal: 15, marginTop: 15, borderWidth: 1, borderColor: colors.primary, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  noneTitle: { color: colors.primary, fontSize: 12, fontWeight: '900' },
  noneText: { color: colors.inkMuted, fontSize: 9, marginTop: 3 },
  pickerList: { padding: 15, paddingBottom: 30, gap: 9 },
  pickerRow: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12, borderRadius: radius.md, backgroundColor: colors.surface },
  pickerInitial: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.primarySoft },
  pickerInitialText: { color: colors.primary, fontSize: 15, fontWeight: '900' },
  pickerName: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  pickerMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 4, textTransform: 'capitalize' },
  pickerChevron: { transform: [{ rotate: '-90deg' }] },
  emptyPicker: { alignItems: 'center', paddingVertical: 70, paddingHorizontal: 28 },
  emptyPickerTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
  emptyPickerText: { color: colors.inkMuted, fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 5 },
});
