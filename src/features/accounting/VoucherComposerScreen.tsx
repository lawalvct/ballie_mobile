import * as Crypto from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  FileText,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  WalletCards,
  X,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';

import { getApiErrorMessage } from '@/api/client';
import {
  createVoucher,
  fetchVoucherCreateData,
  type VoucherCreateData,
  type VoucherLedgerAccount,
  type VoucherTypeOption,
} from '@/api/vouchers';
import { AppHeader } from '@/components/ui/AppHeader';
import { AmountField } from '@/components/ui/AmountField';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Screen } from '@/components/ui/Screen';
import {
  validateVoucherDraft,
  voucherApiActionForIntent,
  voucherDraftTotals,
  type VoucherDraftEntry,
  type VoucherSaveIntent,
} from '@/features/accounting/voucher-draft';
import {
  MAIN_VOUCHER_WORKFLOW_ORDER,
  VOUCHER_WORKFLOWS,
  classifyVoucherWorkflow,
  groupVoucherTypes,
  preferredVoucherType,
  type VoucherAccountFilter,
  type VoucherEntrySide,
  type VoucherWorkflowKey,
} from '@/features/accounting/voucher-workflow';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { localDateOf, toCalendarDate } from '@/utils/calendar-date';
import { DateField } from '@/components/ui/DateField';

type AccountPickerState = {
  entryId: string;
  title: string;
  subtitle: string;
  filter: VoucherAccountFilter;
};

const today = () => localDateOf();
const routeValue = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] ?? '' : value ?? '';
const emptyEntry = (): VoucherDraftEntry => ({
  id: Crypto.randomUUID(),
  ledgerAccountId: null,
  debit: '',
  credit: '',
  particulars: '',
});

const accountName = (account: VoucherLedgerAccount) => account.display_name || account.name;
const oppositeSide = (side: VoucherEntrySide): VoucherEntrySide => side === 'debit' ? 'credit' : 'debit';
const amountText = (amount: number) => amount > 0 ? String(Math.round(amount * 100) / 100) : '';
const hasEntryData = (entries: VoucherDraftEntry[]) => entries.some((entry) =>
  entry.ledgerAccountId || entry.debit || entry.credit || entry.particulars.trim(),
);

const matchesAccountFilter = (account: VoucherLedgerAccount, filter: VoucherAccountFilter) => {
  if (filter === 'all') return true;
  const accountType = String(account.account_type ?? '').toLowerCase();
  const searchable = [account.name, account.display_name, account.code, account.account_group_name]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  if (filter === 'bank-cash') {
    const isAsset = accountType.includes('asset') || searchable.includes('asset');
    return isAsset && ['bank', 'cash', 'wallet', 'petty'].some((term) => searchable.includes(term));
  }
  if (filter === 'customer') {
    return searchable.includes('cust-') || searchable.includes('customer') || searchable.includes('receivable');
  }
  return accountType.includes('income') || accountType.includes('revenue');
};

const workflowIcons = {
  journal: FileText,
  payment: ArrowUpRight,
  receipt: ArrowDownLeft,
  contra: RefreshCw,
  'credit-note': Minus,
  'debit-note': Plus,
  other: WalletCards,
} satisfies Record<VoucherWorkflowKey, typeof FileText>;

const workflowTone = (colors: ThemeColors, key: VoucherWorkflowKey) => {
  if (key === 'payment') return { color: colors.danger, soft: colors.dangerSoft };
  if (key === 'receipt') return { color: colors.secondary, soft: colors.secondarySoft };
  if (key === 'credit-note') return { color: colors.orange, soft: colors.orangeSoft };
  if (key === 'debit-note') return { color: colors.pink, soft: colors.pinkSoft };
  return { color: colors.primary, soft: colors.primarySoft };
};

export function VoucherComposerScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{
    accountId?: string | string[];
    workflow?: string | string[];
  }>();
  const session = useAuthStore((state) => state.session);
  const sync = useSyncStore((state) => state.sync);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '₦';
  const requestedWorkflow = routeValue(params.workflow) as VoucherWorkflowKey;
  const initialRequestedWorkflow = ([...MAIN_VOUCHER_WORKFLOW_ORDER, 'other'] as VoucherWorkflowKey[])
    .includes(requestedWorkflow) ? requestedWorkflow : null;
  const [selectedWorkflowKey, setSelectedWorkflowKey] = useState<VoucherWorkflowKey | null>(initialRequestedWorkflow);
  const [voucherTypeId, setVoucherTypeId] = useState<number | null>(null);
  const [date, setDate] = useState('');
  const [reference, setReference] = useState('');
  const [narration, setNarration] = useState('');
  const requestedAccountId = Number(routeValue(params.accountId));
  const [entries, setEntries] = useState<VoucherDraftEntry[]>(() => {
    const initialEntries = [emptyEntry(), emptyEntry()];
    if (Number.isInteger(requestedAccountId) && requestedAccountId > 0) initialEntries[0].ledgerAccountId = requestedAccountId;
    return initialEntries;
  });
  const [savingAction, setSavingAction] = useState<VoucherSaveIntent | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [workflowPickerOpen, setWorkflowPickerOpen] = useState(false);
  const [typePickerOpen, setTypePickerOpen] = useState(false);
  const [accountPicker, setAccountPicker] = useState<AccountPickerState | null>(null);
  const [accountSearch, setAccountSearch] = useState('');

  const voucherQuery = useQuery<VoucherCreateData>({
    queryKey: ['voucher-create-data', session?.tenant.slug],
    queryFn: () => fetchVoucherCreateData(session!.tenant.slug),
    enabled: Boolean(session),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const formData = voucherQuery.data ?? null;
  const workflowGroups = useMemo(() => groupVoucherTypes(formData?.voucher_types ?? []), [formData?.voucher_types]);
  const initialWorkflowKey = formData?.selected_type
    ? classifyVoucherWorkflow(formData.selected_type)
    : workflowGroups[0]?.key;
  const resolvedWorkflowKey = selectedWorkflowKey ?? initialWorkflowKey ?? 'journal';
  const workflow = VOUCHER_WORKFLOWS[resolvedWorkflowKey];
  const workflowGroup = workflowGroups.find((group) => group.key === resolvedWorkflowKey) ?? null;
  const selectedVoucherType = workflowGroup?.types.find((type) => type.id === voucherTypeId)
    ?? (formData?.selected_type && classifyVoucherWorkflow(formData.selected_type) === resolvedWorkflowKey
      ? formData.selected_type
      : null)
    ?? preferredVoucherType(workflowGroup);
  const resolvedVoucherTypeId = selectedVoucherType?.id ?? null;
  const resolvedDate = date || toCalendarDate(formData?.defaults?.voucher_date) || today();
  const tone = workflowTone(colors, resolvedWorkflowKey);
  const WorkflowIcon = workflowIcons[resolvedWorkflowKey];
  const workflowPickerItems: VoucherWorkflowKey[] = [
    ...MAIN_VOUCHER_WORKFLOW_ORDER,
    ...(workflowGroups.some((group) => group.key === 'other') ? ['other' as const] : []),
  ];

  const accountsById = useMemo(
    () => new Map((formData?.ledger_accounts ?? []).map((account) => [account.id, account])),
    [formData?.ledger_accounts],
  );
  const filteredAccounts = useMemo(() => {
    const needle = accountSearch.trim().toLowerCase();
    return (formData?.ledger_accounts ?? []).filter((account) => {
      if (!matchesAccountFilter(account, accountPicker?.filter ?? 'all')) return false;
      if (!needle) return true;
      return [account.name, account.display_name, account.code, account.account_group_name, account.account_type]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [accountPicker?.filter, accountSearch, formData?.ledger_accounts]);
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

  const changeDirectedEntry = (id: string, side: VoucherEntrySide, value: string) => {
    if (workflow.layout.kind !== 'directed') return;
    const counterSide = workflow.layout.counterSide;
    setEntries((current) => {
      const updated = current.map((entry) => entry.id === id
        ? { ...entry, [side]: value, [oppositeSide(side)]: '' }
        : entry);
      const total = updated.slice(1).reduce((sum, entry) => sum + Number(entry[side] || 0), 0);
      return updated.map((entry, index) => index === 0
        ? { ...entry, [counterSide]: amountText(total), [oppositeSide(counterSide)]: '' }
        : entry);
    });
    setFormError(null);
  };

  const removeDirectedEntry = (id: string) => {
    if (workflow.layout.kind !== 'directed') return;
    const { counterSide, lineSide } = workflow.layout;
    setEntries((current) => {
      const updated = current.filter((entry) => entry.id !== id);
      const total = updated.slice(1).reduce((sum, entry) => sum + Number(entry[lineSide] || 0), 0);
      return updated.map((entry, index) => index === 0
        ? { ...entry, [counterSide]: amountText(total), [oppositeSide(counterSide)]: '' }
        : entry);
    });
  };

  const changeContraAmount = (value: string) => {
    setEntries((current) => current.map((entry, index) => index === 0
      ? { ...entry, debit: '', credit: value }
      : { ...entry, debit: value, credit: '' }));
    setFormError(null);
  };

  const changeContraParticulars = (value: string) => {
    setEntries((current) => current.map((entry) => ({ ...entry, particulars: value })));
  };

  const openAccountPicker = (
    entryId: string,
    title: string,
    subtitle: string,
    filter: VoucherAccountFilter,
  ) => {
    setAccountSearch('');
    setAccountPicker({ entryId, title, subtitle, filter });
  };

  const selectAccount = (account: VoucherLedgerAccount) => {
    if (!accountPicker) return;
    setEntries((current) => current.map((entry) => entry.id === accountPicker.entryId
      ? { ...entry, ledgerAccountId: account.id }
      : entry));
    setAccountPicker(null);
    setAccountSearch('');
    setFormError(null);
  };

  const applyWorkflow = (key: VoucherWorkflowKey) => {
    const nextGroup = workflowGroups.find((group) => group.key === key);
    if (!nextGroup) return;
    setSelectedWorkflowKey(key);
    setVoucherTypeId(preferredVoucherType(nextGroup)?.id ?? null);
    setEntries([emptyEntry(), emptyEntry()]);
    setWorkflowPickerOpen(false);
    setTypePickerOpen(false);
    setFormError(null);
  };

  const chooseWorkflow = (key: VoucherWorkflowKey) => {
    if (key === resolvedWorkflowKey) {
      setWorkflowPickerOpen(false);
      return;
    }
    if (!hasEntryData(entries)) {
      applyWorkflow(key);
      return;
    }
    Alert.alert(
      'Change voucher workflow?',
      'The current voucher entries will be cleared because each workflow uses a different accounting layout.',
      [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Change', style: 'destructive', onPress: () => applyWorkflow(key) },
      ],
    );
  };

  const chooseVoucherType = (type: VoucherTypeOption) => {
    setVoucherTypeId(type.id);
    setTypePickerOpen(false);
    setFormError(null);
  };

  const renderAccountField = (
    entry: VoucherDraftEntry,
    label: string,
    placeholder: string,
    filter: VoucherAccountFilter,
    subtitle: string,
  ) => {
    const selectedAccount = entry.ledgerAccountId ? accountsById.get(entry.ledgerAccountId) : null;
    return (
      <>
        <Text style={styles.fieldLabel}>{label}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => openAccountPicker(entry.id, label, subtitle, filter)}
          style={styles.accountSelect}
        >
          <View style={styles.accountCopy}>
            <Text numberOfLines={1} style={[styles.accountName, !selectedAccount && styles.accountPlaceholder]}>
              {selectedAccount ? accountName(selectedAccount) : placeholder}
            </Text>
            {selectedAccount ? (
              <Text numberOfLines={1} style={styles.accountMeta}>
                {[selectedAccount.code, selectedAccount.account_group_name].filter(Boolean).join(' / ')}
              </Text>
            ) : null}
          </View>
          <ChevronDown size={19} color={colors.inkMuted} />
        </Pressable>
      </>
    );
  };

  const save = async (intent: VoucherSaveIntent) => {
    if (!session) return;
    if (
      resolvedWorkflowKey === 'contra'
      && entries[0]?.ledgerAccountId
      && entries[0].ledgerAccountId === entries[1]?.ledgerAccountId
    ) {
      setFormError('Choose different From and To accounts for the transfer.');
      return;
    }
    const validationError = validateVoucherDraft({ voucherTypeId: resolvedVoucherTypeId, date: resolvedDate, entries });
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSavingAction(intent);
    setFormError(null);
    try {
      const result = await createVoucher(session.tenant.slug, {
        voucher_type_id: resolvedVoucherTypeId!,
        voucher_date: resolvedDate,
        reference_number: reference.trim() || null,
        narration: narration.trim() || null,
        action: voucherApiActionForIntent(intent),
        entries: entries.map((entry) => ({
          ledger_account_id: entry.ledgerAccountId!,
          debit_amount: Number(entry.debit || 0),
          credit_amount: Number(entry.credit || 0),
          particulars: entry.particulars.trim() || null,
        })),
      });
      void sync();
      if (intent === 'post-new') {
        setDate('');
        setReference('');
        setNarration('');
        setEntries([emptyEntry(), emptyEntry()]);
        setFormError(null);
        Alert.alert('Voucher posted', 'The voucher was posted successfully. You can enter another voucher now.');
      } else {
        Alert.alert(
          intent === 'draft' ? 'Draft saved' : 'Voucher posted',
          result.message,
          [{ text: 'Done', onPress: () => router.back() }],
        );
      }
    } catch (error) {
      Alert.alert(intent === 'draft' ? 'Draft not saved' : 'Voucher not posted', getApiErrorMessage(error));
    } finally {
      setSavingAction(null);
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

            <Text style={styles.section}>What are you recording?</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Voucher workflow: ${workflow.label}. Change workflow`}
              onPress={() => setWorkflowPickerOpen(true)}
              style={[styles.workflowSelected, { borderColor: tone.color, backgroundColor: tone.soft }]}
            >
              <View style={[styles.workflowIcon, { backgroundColor: tone.color }]}>
                <WorkflowIcon size={22} color={colors.white} />
              </View>
              <View style={styles.workflowCopy}>
                <Text style={[styles.workflowName, { color: tone.color }]}>{workflow.label}</Text>
                <Text numberOfLines={2} style={styles.workflowSummary}>{workflow.summary}</Text>
              </View>
              <View style={styles.changePill}><Text style={[styles.changePillText, { color: tone.color }]}>Change</Text></View>
            </Pressable>

            {workflowGroup && workflowGroup.types.length > 1 ? (
              <Pressable accessibilityRole="button" onPress={() => setTypePickerOpen(true)} style={styles.purposeSelect}>
                <View style={styles.purposeCopy}>
                  <Text style={styles.purposeLabel}>Voucher purpose</Text>
                  <Text numberOfLines={1} style={styles.purposeName}>{selectedVoucherType?.name ?? 'Choose purpose'}</Text>
                  <Text style={styles.purposeHint}>Only {workflow.label.toLowerCase()} types are shown</Text>
                </View>
                <View style={styles.codePill}><Text style={styles.codePillText}>{selectedVoucherType?.code ?? workflow.code}</Text></View>
                <ChevronDown size={19} color={colors.inkMuted} />
              </Pressable>
            ) : null}

            <Text style={styles.section}>Voucher details</Text>
            <View style={styles.card}>
              <DateField
                variant="form"
                label="Voucher date"
                title="Choose voucher date"
                value={resolvedDate}
                onChange={(value) => {
                  setDate(value);
                  setFormError(null);
                }}
                clearable={false}
              />
              <FormField label="Reference (optional)" value={reference} onChangeText={setReference} />
              <FormField label="Narration (optional)" value={narration} onChangeText={setNarration} multiline numberOfLines={2} style={styles.narrationInput} />
            </View>

            <View style={styles.editorIntro}>
              <Text style={styles.editorTitle}>{workflow.editorTitle}</Text>
              <Text style={styles.editorHelp}>{workflow.editorHelp}</Text>
            </View>

            {workflow.layout.kind === 'journal' ? (
              <>
                <View style={styles.sectionRow}>
                  <Text style={styles.section}>Entries</Text>
                  <Pressable accessibilityRole="button" onPress={() => setEntries((current) => [...current, emptyEntry()])} style={styles.addEntry}>
                    <Plus size={17} color={colors.primary} />
                    <Text style={styles.addEntryText}>Add entry</Text>
                  </Pressable>
                </View>
                {entries.map((entry, index) => (
                  <View key={entry.id} style={styles.entryCard}>
                    <View style={styles.entryHeader}>
                      <Text style={styles.entryTitle}>Entry {index + 1}</Text>
                      {entries.length > 2 ? (
                        <Pressable accessibilityLabel={`Remove entry ${index + 1}`} hitSlop={10} onPress={() => setEntries((current) => current.filter((item) => item.id !== entry.id))}>
                          <Trash2 size={19} color={colors.danger} />
                        </Pressable>
                      ) : null}
                    </View>
                    {renderAccountField(entry, 'Ledger account', 'Choose an account', 'all', 'All ledger accounts')}
                    <View style={styles.amountRow}>
                      <View style={styles.amountField}>
                        <AmountField label={`Debit (${currency})`} value={entry.debit} onChangeText={(value) => changeEntry(entry.id, 'debit', value)} placeholder="0.00" />
                      </View>
                      <View style={styles.amountField}>
                        <AmountField label={`Credit (${currency})`} value={entry.credit} onChangeText={(value) => changeEntry(entry.id, 'credit', value)} placeholder="0.00" />
                      </View>
                    </View>
                    <FormField label="Particulars (optional)" value={entry.particulars} onChangeText={(value) => changeEntry(entry.id, 'particulars', value)} />
                  </View>
                ))}
              </>
            ) : null}

            {workflow.layout.kind === 'directed' ? (() => {
              const layout = workflow.layout;
              const counterEntry = entries[0];
              return (
                <>
                  <View style={[styles.counterCard, { borderColor: tone.color }]}>
                    <View style={styles.entryHeader}>
                      <View style={styles.headingCopy}>
                        <Text style={styles.entryTitle}>{layout.counterTitle}</Text>
                        <Text style={styles.entryHelp}>{layout.counterHelp}</Text>
                      </View>
                      <View style={[styles.sideBadge, { backgroundColor: tone.soft }]}>
                        <Text style={[styles.sideBadgeText, { color: tone.color }]}>{layout.counterSide === 'debit' ? 'Dr' : 'Cr'}</Text>
                      </View>
                    </View>
                    {renderAccountField(
                      counterEntry,
                      layout.counterAccountLabel,
                      layout.counterAccountPlaceholder,
                      layout.counterFilter,
                      layout.counterHelp,
                    )}
                    <View style={styles.autoAmount}>
                      <Text style={styles.autoAmountLabel}>Auto {layout.counterSide}</Text>
                      <Text style={[styles.autoAmountValue, { color: tone.color }]}>
                        {currency}{Number(counterEntry[layout.counterSide] || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.sectionRow}>
                    <View style={styles.headingCopy}>
                      <Text style={styles.section}>{layout.linesTitle}</Text>
                      <Text style={styles.sectionHelp}>{layout.linesHelp}</Text>
                    </View>
                    <Pressable accessibilityRole="button" onPress={() => setEntries((current) => [...current, emptyEntry()])} style={styles.addEntry}>
                      <Plus size={17} color={colors.primary} />
                      <Text style={styles.addEntryText}>Add line</Text>
                    </Pressable>
                  </View>
                  {entries.slice(1).map((entry, index) => (
                    <View key={entry.id} style={styles.entryCard}>
                      <View style={styles.entryHeader}>
                        <Text style={styles.entryTitle}>{layout.linesTitle} {index + 1}</Text>
                        <View style={styles.entryHeaderActions}>
                          <View style={styles.sideBadge}>
                            <Text style={styles.sideBadgeText}>{layout.lineSide === 'debit' ? 'Dr' : 'Cr'}</Text>
                          </View>
                          {entries.length > 2 ? (
                            <Pressable accessibilityLabel={`Remove line ${index + 1}`} hitSlop={10} onPress={() => removeDirectedEntry(entry.id)}>
                              <Trash2 size={19} color={colors.danger} />
                            </Pressable>
                          ) : null}
                        </View>
                      </View>
                      {renderAccountField(
                        entry,
                        layout.lineAccountLabel,
                        layout.lineAccountPlaceholder,
                        layout.lineFilter,
                        layout.linesHelp,
                      )}
                      <AmountField
                        label={`Amount (${currency})`}
                        value={entry[layout.lineSide]}
                        onChangeText={(value) => changeDirectedEntry(entry.id, layout.lineSide, value)}
                        placeholder="0.00"
                      />
                      <FormField label="Particulars (optional)" value={entry.particulars} onChangeText={(value) => changeEntry(entry.id, 'particulars', value)} />
                    </View>
                  ))}
                </>
              );
            })() : null}

            {workflow.layout.kind === 'contra' ? (
              <>
                <View style={styles.contraFlow}>
                  <View style={[styles.entryCard, styles.contraCard]}>
                    <View style={styles.entryHeader}>
                      <View style={styles.headingCopy}>
                        <Text style={styles.entryTitle}>From account</Text>
                        <Text style={styles.entryHelp}>Money goes out of this account.</Text>
                      </View>
                      <View style={[styles.sideBadge, { backgroundColor: colors.dangerSoft }]}>
                        <Text style={[styles.sideBadgeText, { color: colors.danger }]}>Cr</Text>
                      </View>
                    </View>
                    {renderAccountField(entries[0], 'Bank or cash account', 'Choose From account', 'bank-cash', 'Bank and cash accounts only')}
                  </View>

                  <View style={styles.transferConnector}>
                    <RefreshCw size={18} color={colors.primary} />
                    <Text style={styles.transferConnectorText}>Transfer to</Text>
                  </View>

                  <View style={[styles.entryCard, styles.contraCard]}>
                    <View style={styles.entryHeader}>
                      <View style={styles.headingCopy}>
                        <Text style={styles.entryTitle}>To account</Text>
                        <Text style={styles.entryHelp}>Money comes into this account.</Text>
                      </View>
                      <View style={[styles.sideBadge, { backgroundColor: colors.secondarySoft }]}>
                        <Text style={[styles.sideBadgeText, { color: colors.secondary }]}>Dr</Text>
                      </View>
                    </View>
                    {renderAccountField(entries[1], 'Bank or cash account', 'Choose To account', 'bank-cash', 'Bank and cash accounts only')}
                  </View>
                </View>
                <View style={styles.card}>
                  <AmountField label={`Transfer amount (${currency})`} value={entries[0]?.credit ?? ''} onChangeText={changeContraAmount} placeholder="0.00" />
                  <FormField label="Particulars (optional)" value={entries[0]?.particulars ?? ''} onChangeText={changeContraParticulars} />
                </View>
              </>
            ) : null}

            <View style={[styles.totalsCard, balanced && styles.totalsBalanced]}><View style={styles.totalItem}><Text style={styles.totalLabel}>Debits</Text><Text style={styles.totalValue}>{currency}{totals.debit.toLocaleString(undefined, { minimumFractionDigits: 2 })}</Text></View><View style={styles.totalItem}><Text style={styles.totalLabel}>Credits</Text><Text style={styles.totalValue}>{currency}{totals.credit.toLocaleString(undefined, { minimumFractionDigits: 2 })}</Text></View><View style={styles.balanceState}>{balanced ? <Check size={18} color={colors.secondary} /> : null}<Text style={[styles.balanceText, balanced && styles.balanceTextReady]}>{balanced ? 'Balanced' : `${currency}${totals.difference.toLocaleString(undefined, { minimumFractionDigits: 2 })} difference`}</Text></View></View>
            {formError ? <Text accessibilityRole="alert" style={styles.formError}>{formError}</Text> : null}
            <View style={styles.saveActions}>
              <Text style={styles.saveTitle}>Finish voucher</Text>
              <Text style={styles.saveHelp}>Save it for review, or post it to the ledgers immediately.</Text>
              <View style={styles.savePrimaryActions}>
                <Button style={styles.saveHalfAction} label="Save as draft" variant="secondary" loading={savingAction === 'draft'} disabled={savingAction !== null} onPress={() => void save('draft')} />
                <Button style={styles.saveHalfAction} label="Save & post" loading={savingAction === 'post'} disabled={savingAction !== null} onPress={() => void save('post')} />
              </View>
              <Button label="Save, post & new" variant="secondary" loading={savingAction === 'post-new'} disabled={savingAction !== null} onPress={() => void save('post-new')} />
            </View>
          </>
        )}
      </Screen>

      <Modal visible={workflowPickerOpen} animationType="slide" onRequestClose={() => setWorkflowPickerOpen(false)}>
        <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}>
            <View style={styles.modalHeadingCopy}>
              <Text style={styles.modalTitle}>Choose voucher workflow</Text>
              <Text style={styles.modalSubtitle}>Six familiar choices, each with its own entry form</Text>
            </View>
            <Pressable accessibilityLabel="Close workflow selector" onPress={() => setWorkflowPickerOpen(false)} style={styles.close}>
              <X size={21} color={colors.ink} />
            </Pressable>
          </View>
          <FlatList
            data={workflowPickerItems}
            keyExtractor={(key) => key}
            contentContainerStyle={styles.workflowList}
            renderItem={({ item }) => {
              const itemWorkflow = VOUCHER_WORKFLOWS[item];
              const itemTone = workflowTone(colors, item);
              const ItemIcon = workflowIcons[item];
              const configuredGroup = workflowGroups.find((group) => group.key === item);
              const configured = Boolean(configuredGroup);
              const selected = item === resolvedWorkflowKey;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected, disabled: !configured }}
                  disabled={!configured}
                  onPress={() => chooseWorkflow(item)}
                  style={[styles.workflowOption, selected && { borderColor: itemTone.color, backgroundColor: itemTone.soft }, !configured && styles.workflowDisabled]}
                >
                  <View style={[styles.workflowOptionIcon, { backgroundColor: itemTone.soft }]}>
                    <ItemIcon size={22} color={itemTone.color} />
                  </View>
                  <View style={styles.workflowCopy}>
                    <View style={styles.workflowOptionHeading}>
                      <Text style={styles.workflowOptionName}>{itemWorkflow.label}</Text>
                      <Text style={styles.workflowOptionCode}>{itemWorkflow.code}</Text>
                    </View>
                    <Text style={styles.workflowOptionSummary}>{itemWorkflow.summary}</Text>
                    <Text style={styles.workflowOptionMeta}>
                      {configuredGroup ? `${configuredGroup.types.length} configured type${configuredGroup.types.length === 1 ? '' : 's'}` : 'Not configured for this company'}
                    </Text>
                  </View>
                  {selected ? <Check size={20} color={itemTone.color} /> : <ChevronDown size={18} color={colors.inkMuted} style={styles.optionChevron} />}
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </Modal>

      <Modal visible={typePickerOpen} animationType="slide" onRequestClose={() => setTypePickerOpen(false)}>
        <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}>
            <View style={styles.modalHeadingCopy}>
              <Text style={styles.modalTitle}>{workflow.label} purpose</Text>
              <Text style={styles.modalSubtitle}>Choose the company-specific voucher type</Text>
            </View>
            <Pressable accessibilityLabel="Close voucher purpose selector" onPress={() => setTypePickerOpen(false)} style={styles.close}>
              <X size={21} color={colors.ink} />
            </Pressable>
          </View>
          <FlatList
            data={workflowGroup?.types ?? []}
            keyExtractor={(type) => String(type.id)}
            contentContainerStyle={styles.typeList}
            renderItem={({ item }) => {
              const selected = item.id === resolvedVoucherTypeId;
              return (
                <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => chooseVoucherType(item)} style={[styles.typeRow, selected && styles.typeRowSelected]}>
                  <View style={styles.typeCodeBadge}><Text style={styles.typeCodeBadgeText}>{item.code}</Text></View>
                  <View style={styles.typeRowCopy}>
                    <Text style={styles.typeRowName}>{item.name}</Text>
                    {item.description ? <Text numberOfLines={2} style={styles.typeRowDescription}>{item.description}</Text> : null}
                  </View>
                  {selected ? <Check size={20} color={colors.primary} /> : null}
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </Modal>

      <Modal visible={accountPicker !== null} animationType="slide" onRequestClose={() => setAccountPicker(null)}>
        <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}><View style={styles.modalHeadingCopy}><Text style={styles.modalTitle}>{accountPicker?.title ?? 'Select account'}</Text><Text style={styles.modalSubtitle}>{accountPicker?.subtitle ?? `${filteredAccounts.length} available accounts`}</Text></View><Pressable accessibilityLabel="Close account selector" onPress={() => setAccountPicker(null)} style={styles.close}><X size={21} color={colors.ink} /></Pressable></View>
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
  workflowSelected: { minHeight: 92, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderWidth: 1.5, borderRadius: radius.lg },
  workflowIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 16 },
  workflowCopy: { flex: 1 },
  workflowName: { fontSize: 16, fontWeight: '900' },
  workflowSummary: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 3 },
  changePill: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.surface },
  changePillText: { fontSize: 10, fontWeight: '900' },
  purposeSelect: { minHeight: 74, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13, marginTop: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  purposeCopy: { flex: 1 },
  purposeLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  purposeName: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: 3 },
  purposeHint: { color: colors.inkMuted, fontSize: 9, marginTop: 3 },
  codePill: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  codePillText: { color: colors.primary, fontSize: 9, fontWeight: '900' },
  section: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 22, marginBottom: 10 }, sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, addEntry: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 8, marginTop: 14, borderRadius: radius.pill, backgroundColor: colors.primarySoft }, addEntryText: { color: colors.primary, fontSize: 11, fontWeight: '800' },
  sectionHelp: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, maxWidth: 250, marginTop: -6, marginBottom: 10 },
  narrationInput: { minHeight: 76 },
  editorIntro: { padding: 14, marginTop: 22, marginBottom: 2, borderRadius: radius.md, backgroundColor: colors.surface },
  editorTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
  editorHelp: { color: colors.inkMuted, fontSize: 11, lineHeight: 17, marginTop: 4 },
  card: { padding: 15, paddingBottom: 1, borderRadius: radius.lg, backgroundColor: colors.surface }, entryCard: { padding: 15, marginBottom: 11, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card }, entryHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 13 }, entryTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' }, fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 7 },
  headingCopy: { flex: 1 },
  entryHelp: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginTop: 3 },
  entryHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  counterCard: { padding: 15, marginTop: 12, marginBottom: 11, borderWidth: 1.5, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card },
  sideBadge: { minWidth: 34, alignItems: 'center', paddingHorizontal: 8, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  sideBadgeText: { color: colors.primary, fontSize: 10, fontWeight: '900' },
  autoAmount: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: radius.md, backgroundColor: colors.canvas },
  autoAmountLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  autoAmountValue: { fontSize: 18, fontWeight: '900' },
  contraFlow: { marginTop: 12 },
  contraCard: { marginBottom: 0 },
  transferConnector: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, marginVertical: 8, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  transferConnectorText: { color: colors.primary, fontSize: 10, fontWeight: '900' },
  accountSelect: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 13, marginBottom: 15, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.canvas }, accountCopy: { flex: 1 }, accountName: { color: colors.ink, fontSize: 13, fontWeight: '700' }, accountPlaceholder: { color: colors.inkMuted, fontWeight: '500' }, accountMeta: { color: colors.inkMuted, fontSize: 9, marginTop: 3 }, amountRow: { flexDirection: 'row', gap: 10 }, amountField: { flex: 1 },
  totalsCard: { padding: 15, marginVertical: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface, flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, totalsBalanced: { borderColor: colors.secondary, backgroundColor: colors.secondarySoft }, totalItem: { flex: 1, minWidth: 100 }, totalLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '700' }, totalValue: { color: colors.ink, fontSize: 16, fontWeight: '900', marginTop: 4 }, balanceState: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }, balanceText: { color: colors.warningInk, fontSize: 11, fontWeight: '800' }, balanceTextReady: { color: colors.secondary }, formError: { color: colors.danger, fontSize: 12, lineHeight: 18, marginBottom: 12, textAlign: 'center' },
  saveActions: { gap: 10, padding: 15, marginTop: 4, borderRadius: radius.lg, backgroundColor: colors.surface },
  savePrimaryActions: { flexDirection: 'row', gap: 10 },
  saveHalfAction: { flex: 1, minWidth: 0 },
  saveTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  saveHelp: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: -4, marginBottom: 2 },
  modal: { flex: 1, backgroundColor: colors.canvas }, modalHeader: { minHeight: 76, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, backgroundColor: colors.surface }, modalHeadingCopy: { flex: 1 }, modalTitle: { color: colors.ink, fontSize: 20, fontWeight: '900' }, modalSubtitle: { color: colors.inkMuted, fontSize: 10, lineHeight: 14, marginTop: 3 }, close: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.canvas },
  workflowList: { padding: 15, paddingBottom: 30, gap: 10 },
  workflowOption: { minHeight: 94, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface },
  workflowDisabled: { opacity: 0.45 },
  workflowOptionIcon: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 15 },
  workflowOptionHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  workflowOptionName: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  workflowOptionCode: { color: colors.inkMuted, fontSize: 9, fontWeight: '800' },
  workflowOptionSummary: { color: colors.inkMuted, fontSize: 10, lineHeight: 15, marginTop: 3 },
  workflowOptionMeta: { color: colors.primary, fontSize: 9, fontWeight: '800', marginTop: 5 },
  optionChevron: { transform: [{ rotate: '-90deg' }] },
  typeList: { padding: 15, paddingBottom: 30, gap: 8 },
  typeRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12, borderWidth: 1, borderColor: 'transparent', borderRadius: radius.md, backgroundColor: colors.surface },
  typeRowSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  typeCodeBadge: { minWidth: 52, alignItems: 'center', paddingHorizontal: 8, paddingVertical: 7, borderRadius: radius.sm, backgroundColor: colors.canvas },
  typeCodeBadgeText: { color: colors.primary, fontSize: 10, fontWeight: '900' },
  typeRowCopy: { flex: 1 },
  typeRowName: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  typeRowDescription: { color: colors.inkMuted, fontSize: 10, lineHeight: 14, marginTop: 3 },
  search: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 9, margin: 15, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface }, searchInput: { flex: 1, color: colors.ink, fontSize: 14 }, accountList: { paddingHorizontal: 15, paddingBottom: 30, gap: 8 }, accountRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12, borderRadius: radius.md, backgroundColor: colors.surface }, accountRowIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.primarySoft }, accountRowInitial: { color: colors.primary, fontSize: 15, fontWeight: '900' }, accountRowCopy: { flex: 1 }, accountRowName: { color: colors.ink, fontSize: 13, fontWeight: '800' }, accountRowMeta: { color: colors.inkMuted, fontSize: 10, marginTop: 4 }, emptyAccounts: { alignItems: 'center', paddingVertical: 80 },
});
