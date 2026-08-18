import { useLocalSearchParams } from 'expo-router';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Printer,
  Share2,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { getRecord, listRecords, type LocalRecord } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import {
  buildOfflineInvoiceDocument,
  renderOfflineInvoiceHtml,
  safeInvoicePdfFilename,
  type InvoiceOfflineDocument,
  type InvoiceOfflineDraftPayload,
  type InvoiceOfflineRecord,
} from '@/features/documents/invoice-offline-document';
import {
  cleanupOfflineInvoicePdfCacheUri,
  generateOfflineInvoicePdf,
  printOfflineInvoice,
  saveOfflineInvoicePdf,
  shareOfflineInvoicePdf,
} from '@/features/documents/offline-invoice-pdf';
import { getInvoiceDraft } from '@/features/documents/invoice-draft-repository';
import { entityName } from '@/features/entities/entity-config';
import { loadCachedCompanyLogoDataUri } from '@/storage/company-logo-cache';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type PreviewBusyAction = 'print' | 'save' | 'share' | null;

type PreviewReferences = {
  voucherTypes: LocalRecord[];
  customers: LocalRecord[];
  vendors: LocalRecord[];
  products: LocalRecord[];
  ledgerAccounts: LocalRecord[];
};

const PAPER = {
  ink: '#172033',
  muted: '#697386',
  border: '#E2E6ED',
  primary: '#6D3BF5',
  primarySoft: '#F2EDFF',
  warning: '#B45309',
  warningSoft: '#FFF7ED',
  danger: '#B42318',
  dangerSoft: '#FFF1F0',
  success: '#067A58',
  successSoft: '#E9F9F3',
  white: '#FFFFFF',
} as const;

function routeValue(value: string | string[] | undefined): string | null {
  const selected = Array.isArray(value) ? value[0] : value;
  return selected?.trim() || null;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function referenceByIdentity(
  records: readonly LocalRecord[],
  syncUuid: unknown,
  serverId: unknown,
): LocalRecord | null {
  const uuid = String(syncUuid ?? '').trim();
  const id = String(serverId ?? '').trim();
  return (
    records.find(
      (record) =>
        (uuid && record.syncUuid === uuid) ||
        (id && (record.serverId === id || String(record.data.id ?? '') === id)),
    ) ?? null
  );
}

function partyAddress(data: Record<string, unknown>): string {
  const complete = String(data.full_address ?? data.address ?? '').trim();
  if (complete) return complete;
  return [
    data.address_line1,
    data.address_line2,
    data.city,
    data.state,
    data.postal_code,
    data.country_name ?? data.country,
  ]
    .filter(Boolean)
    .join(', ');
}

function enrichRecordForPreview(
  record: LocalRecord,
  references: PreviewReferences,
): InvoiceOfflineRecord {
  const data = { ...record.data };
  const metadata = { ...(asObject(data.meta_data) ?? {}) };
  const mobileParty = asObject(metadata.mobile_party);

  if (!String(data.voucher_type_name ?? '').trim()) {
    const voucherType = referenceByIdentity(
      references.voucherTypes,
      data.voucher_type_sync_uuid,
      data.voucher_type_id,
    );
    if (voucherType) {
      data.voucher_type_name = String(
        voucherType.data.name ??
          voucherType.data.display_name ??
          voucherType.data.code ??
          'Invoice',
      );
    }
  }

  const vendor = referenceByIdentity(
    references.vendors,
    data.vendor_sync_uuid ?? mobileParty?.sync_uuid,
    data.vendor_id ?? mobileParty?.id,
  );
  const customer = referenceByIdentity(
    references.customers,
    data.customer_sync_uuid ?? mobileParty?.sync_uuid,
    data.customer_id ?? mobileParty?.id,
  );
  const partyType = String(data.party_type ?? mobileParty?.type ?? '').toLowerCase();
  const party =
    partyType === 'vendor' ? vendor : partyType === 'customer' ? customer : (vendor ?? customer);
  if (party) {
    const kind = party === vendor ? 'vendors' : 'customers';
    if (!String(data.party_name ?? '').trim()) {
      data.party_name = entityName(kind, party.data);
    }
    if (!String(data.party_email ?? '').trim()) {
      data.party_email = String(party.data.email ?? '');
    }
    if (!String(data.party_phone ?? '').trim()) {
      data.party_phone = String(party.data.phone ?? party.data.mobile ?? '');
    }
    if (!String(data.party_address ?? '').trim()) {
      data.party_address = partyAddress(party.data);
    }
  }

  const sourceItems = Array.isArray(data.items)
    ? data.items
    : Array.isArray(metadata.inventory_items)
      ? metadata.inventory_items
      : [];
  const items = sourceItems.map((value) => {
    const item = asObject(value) ?? {};
    if (String(item.name ?? item.product_name ?? item.description ?? '').trim()) return item;
    const product = referenceByIdentity(
      references.products,
      item.product_sync_uuid,
      item.product_id,
    );
    return product ? { ...item, name: entityName('products', product.data) } : item;
  });

  const sourceAdjustments = Array.isArray(data.additional_ledger_accounts)
    ? data.additional_ledger_accounts
    : Array.isArray(metadata.additional_ledger_accounts)
      ? metadata.additional_ledger_accounts
      : [];
  const adjustments = sourceAdjustments.map((value) => {
    const adjustment = asObject(value) ?? {};
    if (String(adjustment.account_name ?? adjustment.ledger_account_name ?? '').trim()) {
      return adjustment;
    }
    const account = referenceByIdentity(
      references.ledgerAccounts,
      adjustment.ledger_account_sync_uuid,
      adjustment.ledger_account_id,
    );
    return account
      ? { ...adjustment, account_name: String(account.data.name ?? 'Ledger adjustment') }
      : adjustment;
  });

  if (Array.isArray(data.items)) data.items = items;
  else metadata.inventory_items = items;
  if (Array.isArray(data.additional_ledger_accounts)) {
    data.additional_ledger_accounts = adjustments;
  } else {
    metadata.additional_ledger_accounts = adjustments;
  }
  data.meta_data = metadata;

  return { ...record, data };
}

function displayNumber(value: number | null, maximumFractionDigits = 2): string {
  if (value === null || !Number.isFinite(value)) return '-';
  return value.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits,
  });
}

function displayMoney(document: InvoiceOfflineDocument, value: number | null): string {
  return value === null || !Number.isFinite(value)
    ? '-'
    : `${document.currencySymbol}${displayNumber(value)}`;
}

function previewStatus(document: InvoiceOfflineDocument) {
  if (document.sourceKind === 'draft') {
    return {
      title: 'Unfinished draft',
      detail: 'Not submitted. This A4 copy is based only on the draft saved on this device.',
      tone: 'warning' as const,
    };
  }
  if (document.syncStatus === 'failed' || document.syncStatus === 'conflict') {
    return {
      title: 'Sync needs attention',
      detail:
        'This is a provisional copy. Confirm the final number after the sync issue is resolved.',
      tone: 'danger' as const,
    };
  }
  if (document.syncStatus !== 'synced') {
    return {
      title: 'Pending sync',
      detail:
        'This is a provisional copy. The server still needs to confirm its number and posting.',
      tone: 'warning' as const,
    };
  }
  return {
    title: 'Local A4 copy',
    detail: 'This invoice is synchronized and can be printed again while the device is offline.',
    tone: 'success' as const,
  };
}

export function InvoicePreviewScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{
    syncUuid?: string | string[];
    draftUuid?: string | string[];
  }>();
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const lastSyncedAt = useSyncStore((state) => state.lastSyncedAt);
  const scopeKey = session ? sessionScopeKey(session) : null;
  const syncUuid = routeValue(params.syncUuid);
  const draftUuid = routeValue(params.draftUuid);
  const companyName = bootstrap?.tenant.name ?? session?.tenant.name ?? 'Your business';
  const currency =
    bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? '\u20A6';

  const [document, setDocument] = useState<InvoiceOfflineDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<PreviewBusyAction>(null);

  useEffect(() => {
    let active = true;

    void (async () => {
      setLoading(true);
      setLoadError(null);
      if (!scopeKey) throw new Error('Sign in again to open this local invoice.');
      if ((!syncUuid && !draftUuid) || (syncUuid && draftUuid)) {
        throw new Error('Choose one saved invoice or one unfinished draft to preview.');
      }

      const logoDataUri = await loadCachedCompanyLogoDataUri(scopeKey);
      let source:
        | { kind: 'record'; record: InvoiceOfflineRecord }
        | {
            kind: 'draft';
            draft: InvoiceOfflineDraftPayload;
            draftUuid: string;
            updatedAt: string;
          };

      if (syncUuid) {
        const record = await getRecord(scopeKey, 'vouchers', syncUuid);
        if (!record) throw new Error('This invoice is not available in local storage.');
        const snapshot = asObject(record.data.invoice_snapshot);
        const hasCompleteSnapshot = snapshot?.version === 1 && Array.isArray(snapshot.items);
        if (hasCompleteSnapshot) {
          source = { kind: 'record', record };
        } else {
          const [voucherTypes, customers, vendors, products, ledgerAccounts] = await Promise.all([
            listRecords(scopeKey, 'voucher_types', '', 500),
            listRecords(scopeKey, 'customers', '', 5000),
            listRecords(scopeKey, 'vendors', '', 5000),
            listRecords(scopeKey, 'products', '', 5000),
            listRecords(scopeKey, 'ledger_accounts', '', 3000),
          ]);
          source = {
            kind: 'record',
            record: enrichRecordForPreview(record, {
              voucherTypes,
              customers,
              vendors,
              products,
              ledgerAccounts,
            }),
          };
        }
      } else {
        const draft = await getInvoiceDraft<InvoiceOfflineDraftPayload>(scopeKey, draftUuid!);
        if (!draft) throw new Error('This unfinished invoice is not available in local storage.');
        source = {
          kind: 'draft',
          draft: draft.payload,
          draftUuid: draft.draftUuid,
          updatedAt: draft.updatedAt,
        };
      }

      const next = buildOfflineInvoiceDocument(source, {
        companyName,
        currencySymbol: currency,
        companyLogoDataUri: logoDataUri,
      });
      if (active) setDocument(next);
    })()
      .catch((error: unknown) => {
        if (!active) return;
        setDocument(null);
        setLoadError(
          error instanceof Error ? error.message : 'The local invoice could not be opened.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [companyName, currency, draftUuid, lastSyncedAt, scopeKey, syncUuid]);

  const html = useMemo(
    () =>
      document && document.lines.length > 0 && document.totals.valid && !document.hasTotalMismatch
        ? renderOfflineInvoiceHtml(document)
        : null,
    [document],
  );
  const fileName = useMemo(
    () => (document ? safeInvoicePdfFilename(document) : 'ballie-invoice.pdf'),
    [document],
  );
  const status = document ? previewStatus(document) : null;
  const printReady = Boolean(
    document?.lines.length && document.totals.valid && !document.hasTotalMismatch,
  );

  const runAction = async (
    action: Exclude<PreviewBusyAction, null>,
    operation: () => Promise<void>,
  ) => {
    if (!html || busy) return;
    setBusy(action);
    try {
      await operation();
    } catch (error) {
      Alert.alert(
        action === 'print' ? 'Could not open print' : 'Could not create invoice PDF',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setBusy(null);
    }
  };

  const printDocument = () =>
    runAction('print', async () => {
      await printOfflineInvoice({ html: html! });
    });

  const saveDocument = () =>
    runAction('save', async () => {
      const pdf = await generateOfflineInvoicePdf({ html: html!, fileName });
      try {
        const result = await saveOfflineInvoicePdf(pdf);
        if (result.status === 'saved') {
          Alert.alert('Invoice PDF saved', `${pdf.fileName} was saved in the folder you selected.`);
        } else if (result.status === 'cancelled') {
          Alert.alert('Save cancelled', 'No invoice file was written.');
        } else {
          Alert.alert('Save sheet opened', 'Choose where you want to keep the invoice PDF.');
        }
      } finally {
        await cleanupOfflineInvoicePdfCacheUri(pdf.uri).catch(() => false);
      }
    });

  const shareDocument = () =>
    runAction('share', async () => {
      const pdf = await generateOfflineInvoicePdf({ html: html!, fileName });
      try {
        await shareOfflineInvoicePdf(pdf);
      } finally {
        await cleanupOfflineInvoicePdfCacheUri(pdf.uri).catch(() => false);
      }
    });

  if (loading) {
    return (
      <Screen>
        <AppHeader back title="Invoice preview" subtitle="Preparing the offline A4 copy" />
        <View style={styles.stateCard}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.stateTitle}>Building your local invoice</Text>
          <Text style={styles.stateText}>No server connection is required.</Text>
        </View>
      </Screen>
    );
  }

  if (!document || loadError) {
    return (
      <Screen>
        <AppHeader back title="Invoice unavailable" subtitle="Local A4 preview" />
        <View style={styles.stateCard}>
          <AlertTriangle size={34} color={colors.danger} />
          <Text style={styles.stateTitle}>The invoice could not be opened</Text>
          <Text style={styles.stateText}>
            {loadError ?? 'Return to the invoice list and try again.'}
          </Text>
        </View>
      </Screen>
    );
  }

  const statusIconColor =
    status?.tone === 'danger'
      ? PAPER.danger
      : status?.tone === 'success'
        ? PAPER.success
        : PAPER.warning;

  return (
    <Screen contentContainerStyle={styles.content}>
      <AppHeader back title="Invoice preview" subtitle="A4 - available offline" />

      <View style={styles.offlineNote}>
        <CheckCircle2 size={18} color={colors.secondary} />
        <View style={styles.flex}>
          <Text style={styles.offlineTitle}>Generated from this device</Text>
          <Text style={styles.offlineText}>
            Preview, PDF creation and printing do not request the invoice from the server.
          </Text>
        </View>
      </View>

      {!printReady ? (
        <View style={styles.dataWarning}>
          <AlertTriangle size={18} color={colors.danger} />
          <View style={styles.flex}>
            <Text style={styles.dataWarningTitle}>
              {document.hasTotalMismatch
                ? 'Invoice total needs a fresh sync'
                : 'Print data is incomplete'}
            </Text>
            <Text style={styles.dataWarningText}>
              {document.hasTotalMismatch
                ? 'The cached lines do not match the server total. Connect once and sync before creating or printing the PDF; an incorrect invoice will not be exported.'
                : 'This device does not have complete invoice lines yet. Connect once and sync before creating or printing the PDF; an empty or incorrect invoice will not be exported.'}
            </Text>
          </View>
        </View>
      ) : null}

      <View style={styles.paper}>
        <View style={styles.paperHeader}>
          <View style={styles.companyBlock}>
            {document.companyLogoDataUri ? (
              <Image
                accessibilityLabel={`${document.companyName} logo`}
                resizeMode="contain"
                source={{ uri: document.companyLogoDataUri }}
                style={styles.logo}
              />
            ) : (
              <View style={styles.logoFallback}>
                <Text style={styles.logoFallbackText}>
                  {document.companyName.charAt(0).toUpperCase() || 'B'}
                </Text>
              </View>
            )}
            <View style={styles.companyCopy}>
              <Text style={styles.companyName}>{document.companyName}</Text>
              <Text style={styles.paperMuted}>Ballie Mobile A4 document</Text>
            </View>
          </View>
          <View style={styles.documentHeading}>
            <Text style={styles.documentType}>{document.invoiceTypeName}</Text>
            <Text style={styles.documentNumber}>{document.number}</Text>
          </View>
        </View>

        <View
          style={[
            styles.statusBanner,
            status?.tone === 'danger' && styles.statusDanger,
            status?.tone === 'success' && styles.statusSuccess,
          ]}
        >
          {status?.tone === 'success' ? (
            <CheckCircle2 size={17} color={statusIconColor} />
          ) : (
            <AlertTriangle size={17} color={statusIconColor} />
          )}
          <View style={styles.flex}>
            <Text
              style={[
                styles.statusTitle,
                status?.tone === 'danger' && styles.statusTitleDanger,
                status?.tone === 'success' && styles.statusTitleSuccess,
              ]}
            >
              {status?.title}
            </Text>
            <Text style={styles.statusDetail}>{status?.detail}</Text>
          </View>
        </View>

        <View style={styles.paperDetails}>
          <View style={styles.billTo}>
            <Text style={styles.paperLabel}>{document.partyLabel}</Text>
            <Text style={styles.partyName}>{document.partyName}</Text>
            {document.partyEmail ? (
              <Text style={styles.partyContact}>{document.partyEmail}</Text>
            ) : null}
            {document.partyPhone ? (
              <Text style={styles.partyContact}>{document.partyPhone}</Text>
            ) : null}
            {document.partyAddress ? (
              <Text style={styles.partyContact}>{document.partyAddress}</Text>
            ) : null}
          </View>
          <View style={styles.dateDetails}>
            <Text style={styles.paperLabel}>Invoice date</Text>
            <Text style={styles.paperValue}>{document.invoiceDate || '-'}</Text>
            {document.dueDate ? (
              <>
                <Text style={styles.paperLabel}>Due date</Text>
                <Text style={styles.paperValue}>{document.dueDate}</Text>
              </>
            ) : null}
            {document.referenceNumber ? (
              <>
                <Text style={styles.paperLabel}>Reference</Text>
                <Text style={styles.paperValue}>{document.referenceNumber}</Text>
              </>
            ) : null}
          </View>
        </View>

        <View style={styles.lineHeader}>
          <Text style={[styles.lineHeaderText, styles.flex]}>Item</Text>
          <Text style={styles.lineHeaderAmount}>Amount</Text>
        </View>
        {document.lines.length ? (
          document.lines.map((line, index) => (
            <View key={`${index}-${line.name}`} style={styles.lineRow}>
              <View style={styles.flex}>
                <Text style={styles.lineName}>
                  {index + 1}. {line.name}
                </Text>
                {line.description && line.description !== line.name ? (
                  <Text style={styles.lineDescription}>{line.description}</Text>
                ) : null}
                <Text style={styles.lineMeta}>
                  {displayNumber(line.quantity, 4)} x {displayMoney(document, line.rate)}
                  {Number(line.discount ?? 0)
                    ? ` - discount ${displayMoney(document, line.discount)}`
                    : ''}
                  {Number(line.vatRate ?? 0) ? ` + VAT ${displayNumber(line.vatRate)}%` : ''}
                </Text>
              </View>
              <Text style={styles.lineAmount}>{displayMoney(document, line.total)}</Text>
            </View>
          ))
        ) : (
          <View style={styles.emptyLines}>
            <FileText size={20} color={PAPER.muted} />
            <Text style={styles.emptyLinesText}>No invoice lines are saved on this device.</Text>
          </View>
        )}

        {document.adjustments.length ? (
          <View style={styles.adjustments}>
            <Text style={styles.sectionTitle}>Charges and adjustments</Text>
            {document.adjustments.map((adjustment, index) => (
              <View key={`${index}-${adjustment.name}`} style={styles.adjustmentRow}>
                <View style={styles.flex}>
                  <Text style={styles.adjustmentName}>{adjustment.name}</Text>
                  {adjustment.narration ? (
                    <Text style={styles.lineDescription}>{adjustment.narration}</Text>
                  ) : null}
                </View>
                <Text style={styles.adjustmentAmount}>
                  {displayMoney(document, adjustment.amount)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.summary}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Subtotal</Text>
            <Text style={styles.summaryValue}>
              {displayMoney(document, document.totals.subtotal)}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Line discounts</Text>
            <Text style={styles.summaryValue}>
              -{displayMoney(document, document.totals.discountTotal)}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>VAT</Text>
            <Text style={styles.summaryValue}>
              {displayMoney(document, document.totals.vatTotal)}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Charges / discounts</Text>
            <Text style={styles.summaryValue}>
              {displayMoney(document, document.totals.adjustmentsTotal)}
            </Text>
          </View>
          <View style={[styles.summaryRow, styles.grandTotal]}>
            <Text style={styles.grandTotalLabel}>Invoice total</Text>
            <Text style={styles.grandTotalValue}>
              {displayMoney(document, document.totals.grandTotal)}
            </Text>
          </View>
        </View>

        {document.narration ? (
          <View style={styles.copyBlock}>
            <Text style={styles.sectionTitle}>Narration</Text>
            <Text style={styles.copyText}>{document.narration}</Text>
          </View>
        ) : null}
        {document.termsAndConditions ? (
          <View style={styles.copyBlock}>
            <Text style={styles.sectionTitle}>{document.termsLabel}</Text>
            <Text style={styles.copyText}>{document.termsAndConditions}</Text>
          </View>
        ) : null}
        {document.notes ? (
          <View style={styles.copyBlock}>
            <Text style={styles.sectionTitle}>{document.notesLabel}</Text>
            <Text style={styles.copyText}>{document.notes}</Text>
          </View>
        ) : null}

        <Text style={styles.paperFooter}>
          Generated from data stored on this device. Paper size: A4.
        </Text>
      </View>

      <View style={styles.actionsCard}>
        <Text style={styles.actionsTitle}>A4 document actions</Text>
        <Text style={styles.actionsText}>
          {Platform.OS === 'android'
            ? 'Printing uses the Android print service installed for your Wi-Fi or supported Bluetooth printer.'
            : 'Printing and PDF saving use the native services available on this device.'}
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={Boolean(busy) || !printReady}
          onPress={() => void printDocument()}
          style={({ pressed }) => [
            styles.printAction,
            pressed && styles.actionPressed,
            (busy || !printReady) && styles.actionDisabled,
          ]}
        >
          {busy === 'print' ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Printer size={20} color={colors.white} />
          )}
          <Text style={styles.printActionText}>Print A4 invoice</Text>
        </Pressable>
        <View style={styles.secondaryActions}>
          <Pressable
            accessibilityRole="button"
            disabled={Boolean(busy) || !printReady}
            onPress={() => void saveDocument()}
            style={({ pressed }) => [
              styles.secondaryAction,
              pressed && styles.actionPressed,
              (busy || !printReady) && styles.actionDisabled,
            ]}
          >
            {busy === 'save' ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <Download size={19} color={colors.primary} />
            )}
            <Text style={styles.secondaryActionText}>Save PDF</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={Boolean(busy) || !printReady}
            onPress={() => void shareDocument()}
            style={({ pressed }) => [
              styles.secondaryAction,
              pressed && styles.actionPressed,
              (busy || !printReady) && styles.actionDisabled,
            ]}
          >
            {busy === 'share' ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <Share2 size={19} color={colors.primary} />
            )}
            <Text style={styles.secondaryActionText}>Share PDF</Text>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingBottom: 48 },
    flex: { flex: 1 },
    stateCard: {
      minHeight: 260,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 28,
      marginTop: 24,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    stateTitle: {
      marginTop: 14,
      color: colors.ink,
      fontSize: 18,
      fontWeight: '900',
      textAlign: 'center',
    },
    stateText: {
      marginTop: 7,
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
    },
    offlineNote: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      padding: 13,
      marginTop: 6,
      marginBottom: 16,
      borderRadius: radius.md,
      backgroundColor: colors.secondarySoft,
    },
    offlineTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    offlineText: { marginTop: 3, color: colors.inkMuted, fontSize: 10, lineHeight: 15 },
    dataWarning: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      padding: 13,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: radius.md,
      backgroundColor: colors.dangerSoft,
    },
    dataWarningTitle: { color: colors.danger, fontSize: 12, fontWeight: '900' },
    dataWarningText: { marginTop: 3, color: colors.inkMuted, fontSize: 10, lineHeight: 15 },
    paper: {
      padding: 18,
      borderRadius: 5,
      backgroundColor: PAPER.white,
      shadowColor: '#111827',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.13,
      shadowRadius: 22,
      elevation: 6,
    },
    paperHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 12,
      paddingBottom: 16,
      borderBottomWidth: 2,
      borderBottomColor: PAPER.primary,
    },
    companyBlock: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 },
    companyCopy: { flex: 1, minWidth: 0 },
    logo: { width: 42, height: 42, borderRadius: 9 },
    logoFallback: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 9,
      backgroundColor: PAPER.primarySoft,
    },
    logoFallbackText: { color: PAPER.primary, fontSize: 20, fontWeight: '900' },
    companyName: { color: PAPER.ink, fontSize: 14, lineHeight: 18, fontWeight: '900' },
    paperMuted: { marginTop: 3, color: PAPER.muted, fontSize: 8 },
    documentHeading: { maxWidth: '43%', alignItems: 'flex-end' },
    documentType: {
      color: PAPER.primary,
      fontSize: 13,
      lineHeight: 16,
      fontWeight: '900',
      textAlign: 'right',
      textTransform: 'uppercase',
    },
    documentNumber: {
      marginTop: 5,
      color: PAPER.ink,
      fontSize: 10,
      lineHeight: 14,
      fontWeight: '800',
      textAlign: 'right',
    },
    statusBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      padding: 10,
      marginTop: 14,
      borderWidth: 1,
      borderColor: '#F3C58D',
      borderRadius: 4,
      backgroundColor: PAPER.warningSoft,
    },
    statusDanger: { borderColor: '#F5B4AF', backgroundColor: PAPER.dangerSoft },
    statusSuccess: { borderColor: '#9EDAC7', backgroundColor: PAPER.successSoft },
    statusTitle: {
      color: PAPER.warning,
      fontSize: 9,
      fontWeight: '900',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    statusTitleDanger: { color: PAPER.danger },
    statusTitleSuccess: { color: PAPER.success },
    statusDetail: { marginTop: 2, color: PAPER.muted, fontSize: 8, lineHeight: 12 },
    paperDetails: { flexDirection: 'row', gap: 12, paddingVertical: 18 },
    billTo: {
      flex: 1,
      minWidth: 0,
      padding: 11,
      borderWidth: 1,
      borderColor: PAPER.border,
      borderRadius: 5,
    },
    dateDetails: {
      width: '43%',
      padding: 11,
      borderWidth: 1,
      borderColor: PAPER.border,
      borderRadius: 5,
    },
    paperLabel: {
      marginBottom: 3,
      color: PAPER.muted,
      fontSize: 7,
      fontWeight: '800',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    paperValue: { marginBottom: 8, color: PAPER.ink, fontSize: 9, fontWeight: '700' },
    partyName: { color: PAPER.ink, fontSize: 13, lineHeight: 17, fontWeight: '900' },
    partyContact: { marginTop: 4, color: PAPER.muted, fontSize: 8, lineHeight: 12 },
    lineHeader: {
      flexDirection: 'row',
      paddingHorizontal: 9,
      paddingVertical: 8,
      backgroundColor: PAPER.primary,
    },
    lineHeaderText: {
      color: PAPER.white,
      fontSize: 8,
      fontWeight: '900',
      textTransform: 'uppercase',
    },
    lineHeaderAmount: {
      width: 92,
      color: PAPER.white,
      fontSize: 8,
      fontWeight: '900',
      textAlign: 'right',
      textTransform: 'uppercase',
    },
    lineRow: {
      flexDirection: 'row',
      gap: 10,
      paddingHorizontal: 9,
      paddingVertical: 11,
      borderBottomWidth: 1,
      borderBottomColor: PAPER.border,
    },
    lineName: { color: PAPER.ink, fontSize: 9, lineHeight: 13, fontWeight: '800' },
    lineDescription: { marginTop: 2, color: PAPER.muted, fontSize: 8, lineHeight: 11 },
    lineMeta: { marginTop: 4, color: PAPER.muted, fontSize: 7, lineHeight: 11 },
    lineAmount: { width: 92, color: PAPER.ink, fontSize: 9, fontWeight: '900', textAlign: 'right' },
    emptyLines: { alignItems: 'center', gap: 7, paddingVertical: 22 },
    emptyLinesText: { color: PAPER.muted, fontSize: 9, textAlign: 'center' },
    adjustments: { marginTop: 16 },
    sectionTitle: {
      color: PAPER.primary,
      fontSize: 8,
      fontWeight: '900',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    adjustmentRow: {
      flexDirection: 'row',
      gap: 10,
      paddingVertical: 7,
      borderBottomWidth: 1,
      borderBottomColor: PAPER.border,
    },
    adjustmentName: { color: PAPER.ink, fontSize: 8, fontWeight: '700' },
    adjustmentAmount: { color: PAPER.ink, fontSize: 8, fontWeight: '800' },
    summary: { alignSelf: 'flex-end', width: '76%', marginTop: 18 },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 15,
      paddingVertical: 4,
    },
    summaryLabel: { color: PAPER.muted, fontSize: 8 },
    summaryValue: { color: PAPER.ink, fontSize: 8, fontWeight: '800' },
    grandTotal: { marginTop: 5, paddingTop: 9, borderTopWidth: 2, borderTopColor: PAPER.primary },
    grandTotalLabel: { color: PAPER.primary, fontSize: 11, fontWeight: '900' },
    grandTotalValue: { color: PAPER.primary, fontSize: 11, fontWeight: '900' },
    copyBlock: {
      padding: 10,
      marginTop: 14,
      borderWidth: 1,
      borderColor: PAPER.border,
      borderRadius: 5,
    },
    copyText: { marginTop: 6, color: PAPER.ink, fontSize: 8, lineHeight: 13 },
    paperFooter: {
      marginTop: 20,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: PAPER.border,
      color: PAPER.muted,
      fontSize: 7,
      textAlign: 'center',
    },
    actionsCard: {
      padding: 16,
      marginTop: 18,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    actionsTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
    actionsText: { marginTop: 5, color: colors.inkMuted, fontSize: 10, lineHeight: 15 },
    printAction: {
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      paddingHorizontal: 16,
      marginTop: 14,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
    },
    printActionText: { color: colors.white, fontSize: 14, fontWeight: '900' },
    secondaryActions: { flexDirection: 'row', gap: 10, marginTop: 10 },
    secondaryAction: {
      minHeight: 50,
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: colors.primary,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
    },
    secondaryActionText: { color: colors.primary, fontSize: 12, fontWeight: '900' },
    actionPressed: { opacity: 0.84, transform: [{ scale: 0.99 }] },
    actionDisabled: { opacity: 0.55 },
  });
