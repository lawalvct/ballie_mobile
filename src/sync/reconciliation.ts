export function searchTextFor(record: Record<string, unknown>): string {
  return Object.values(record)
    .filter((value) => typeof value === 'string' || typeof value === 'number')
    .join(' ')
    .toLocaleLowerCase();
}

export function invoiceMetadata(record: Record<string, unknown>): Record<string, unknown> | null {
  const metadata = record.meta_data;
  return metadata && typeof metadata === 'object' && !Array.isArray(metadata)
    ? (metadata as Record<string, unknown>)
    : null;
}

function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function invoiceSnapshot(record: Record<string, unknown>): Record<string, unknown> | null {
  const snapshot = objectValue(record.invoice_snapshot);
  return snapshot?.version === 1 ? snapshot : null;
}

function copyPresent(
  target: Record<string, unknown>,
  targetKey: string,
  source: Record<string, unknown>,
  sourceKey: string,
): void {
  if (Object.prototype.hasOwnProperty.call(source, sourceKey)) {
    target[targetKey] = source[sourceKey];
  }
}

function applyInvoiceSnapshot(
  merged: Record<string, unknown>,
  snapshot: Record<string, unknown>,
): void {
  const officialNumber = objectValue(snapshot.official_number);
  if (officialNumber) {
    const display = officialNumber.display ?? officialNumber.raw;
    if (typeof display === 'string' || typeof display === 'number') {
      merged.voucher_number = display;
      merged.official_voucher_number = display;
    }
    copyPresent(merged, 'voucher_type_prefix', officialNumber, 'prefix');
  }

  const voucherType = objectValue(snapshot.voucher_type);
  if (voucherType) {
    copyPresent(merged, 'voucher_type_id', voucherType, 'id');
    copyPresent(merged, 'voucher_type_sync_uuid', voucherType, 'sync_uuid');
    copyPresent(merged, 'voucher_type_name', voucherType, 'name');
    copyPresent(merged, 'voucher_type_code', voucherType, 'code');
    copyPresent(merged, 'voucher_type_prefix', voucherType, 'prefix');
  }

  if (Array.isArray(snapshot.items)) merged.items = snapshot.items;
  if (Array.isArray(snapshot.additional_ledger_adjustments)) {
    merged.additional_ledger_accounts = snapshot.additional_ledger_adjustments.map((value) => {
      const adjustment = objectValue(value);
      if (!adjustment || Object.prototype.hasOwnProperty.call(adjustment, 'account_name'))
        return value;
      return { ...adjustment, account_name: adjustment.name ?? null };
    });
  }

  const totals = objectValue(snapshot.totals);
  if (totals) {
    copyPresent(merged, 'subtotal_amount', totals, 'items_subtotal');
    copyPresent(merged, 'discount_amount', totals, 'discount');
    copyPresent(merged, 'vat_amount', totals, 'vat');
    copyPresent(merged, 'additional_ledger_amount', totals, 'additional_ledger');
    copyPresent(merged, 'total_amount', totals, 'grand_total');
  }

  for (const key of ['terms_label', 'terms_and_conditions', 'notes_label', 'notes']) {
    copyPresent(merged, key, snapshot, key);
  }

  // A present v1 snapshot is authoritative, including a deliberately absent
  // party or blank contact field. Clear every legacy flat projection first so
  // a previous party's private details cannot leak into the current invoice.
  for (const key of [
    'party_type',
    'party_id',
    'party_sync_uuid',
    'party_ledger_account_id',
    'party_name',
    'party_email',
    'party_phone',
    'party_address',
    'customer_id',
    'customer_sync_uuid',
    'vendor_id',
    'vendor_sync_uuid',
    'email',
    'phone',
    'address',
  ])
    delete merged[key];
  const party = objectValue(snapshot.party);
  if (party) {
    copyPresent(merged, 'party_type', party, 'type');
    copyPresent(merged, 'party_id', party, 'id');
    copyPresent(merged, 'party_sync_uuid', party, 'sync_uuid');
    copyPresent(merged, 'party_ledger_account_id', party, 'ledger_account_id');
    copyPresent(merged, 'party_name', party, 'display_name');
    copyPresent(merged, 'party_email', party, 'email');
    copyPresent(merged, 'party_phone', party, 'phone');
    copyPresent(merged, 'party_address', party, 'address');
    const type = party.type;
    if (type === 'customer' || type === 'vendor') {
      copyPresent(merged, type === 'vendor' ? 'vendor_id' : 'customer_id', party, 'id');
      copyPresent(
        merged,
        type === 'vendor' ? 'vendor_sync_uuid' : 'customer_sync_uuid',
        party,
        'sync_uuid',
      );
    }
  }
}

/**
 * Voucher pulls contain an authoritative header and may also contain a full
 * invoice snapshot inside meta_data. Prefer those server details when present,
 * while retaining locally captured details across deliberately sparse pulls.
 */
export function mergePulledRecord(
  table: string,
  incoming: Record<string, unknown>,
  existing: Record<string, unknown> | null,
): Record<string, unknown> {
  if (table !== 'vouchers') return incoming;

  const merged = { ...(existing ?? {}), ...incoming };
  const snapshot = invoiceSnapshot(incoming);
  if (snapshot) {
    applyInvoiceSnapshot(merged, snapshot);
    return merged;
  }

  const metadata = invoiceMetadata(incoming);
  if (Array.isArray(metadata?.inventory_items)) {
    merged.items = metadata.inventory_items;
  }
  if (Array.isArray(metadata?.additional_ledger_accounts)) {
    merged.additional_ledger_accounts = metadata.additional_ledger_accounts;
  }
  const party = metadata?.mobile_party;
  if (party && typeof party === 'object' && !Array.isArray(party)) {
    const snapshot = party as Record<string, unknown>;
    if (typeof snapshot.type === 'string') merged.party_type = snapshot.type;
    if (typeof snapshot.sync_uuid === 'string') {
      const key = snapshot.type === 'vendor' ? 'vendor_sync_uuid' : 'customer_sync_uuid';
      merged[key] = snapshot.sync_uuid;
    }
    const partyName = snapshot.display_name ?? snapshot.name;
    if (typeof partyName === 'string') merged.party_name = partyName;
  }
  return merged;
}

export function mergePushAcknowledgement(
  table: string,
  payload: Record<string, unknown>,
  response: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!response) return payload;
  const merged = { ...payload, ...response };
  const officialFields: Record<string, string> = {
    vouchers: 'official_voucher_number',
    quotations: 'official_quotation_number',
    sales: 'official_sale_number',
    stock_journal_entries: 'official_journal_number',
    physical_stock_vouchers: 'official_voucher_number',
  };
  const officialField = officialFields[table];
  const officialNumber = officialField ? response[officialField] : undefined;
  const numberFields: Record<string, string> = {
    vouchers: 'voucher_number',
    quotations: 'quotation_number',
    sales: 'sale_number',
    stock_journal_entries: 'journal_number',
    physical_stock_vouchers: 'voucher_number',
  };
  if (typeof officialNumber === 'string' || typeof officialNumber === 'number') {
    merged[numberFields[table]] = officialNumber;
  }
  return merged;
}

export function pushError(result: {
  error_message?: string;
  error_code?: string;
  errors?: Record<string, string[] | string>;
}): string | null {
  const details = result.errors
    ? Object.values(result.errors)
        .flatMap((value) => (Array.isArray(value) ? value : [value]))
        .filter(Boolean)
    : [];
  return (
    [result.error_message ?? result.error_code, ...details].filter(Boolean).join(' | ') || null
  );
}
