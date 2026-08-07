export function searchTextFor(record: Record<string, unknown>): string {
  return Object.values(record)
    .filter((value) => typeof value === 'string' || typeof value === 'number')
    .join(' ')
    .toLocaleLowerCase();
}

export function invoiceMetadata(record: Record<string, unknown>): Record<string, unknown> | null {
  const metadata = record.meta_data;
  return metadata && typeof metadata === 'object' && !Array.isArray(metadata)
    ? metadata as Record<string, unknown>
    : null;
}

/**
 * Voucher pulls intentionally contain an authoritative header snapshot. Keep
 * the locally captured party and lines beside that header so an acknowledged
 * invoice does not become an empty, read-only document after the next pull.
 */
export function mergePulledRecord(
  table: string,
  incoming: Record<string, unknown>,
  existing: Record<string, unknown> | null,
): Record<string, unknown> {
  if (table !== 'vouchers') return incoming;

  const merged = { ...(existing ?? {}), ...incoming };
  const metadata = invoiceMetadata(incoming);
  if (!Array.isArray(merged.items) && Array.isArray(metadata?.inventory_items)) {
    merged.items = metadata.inventory_items;
  }
  const party = metadata?.mobile_party;
  if (party && typeof party === 'object' && !Array.isArray(party)) {
    const snapshot = party as Record<string, unknown>;
    if (typeof snapshot.type === 'string') merged.party_type = snapshot.type;
    if (typeof snapshot.sync_uuid === 'string') {
      const key = snapshot.type === 'vendor' ? 'vendor_sync_uuid' : 'customer_sync_uuid';
      if (typeof merged[key] !== 'string') merged[key] = snapshot.sync_uuid;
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
  };
  const officialField = officialFields[table];
  const officialNumber = officialField ? response[officialField] : undefined;
  const numberFields: Record<string, string> = {
    vouchers: 'voucher_number',
    quotations: 'quotation_number',
    sales: 'sale_number',
    stock_journal_entries: 'journal_number',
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
    ? Object.values(result.errors).flatMap((value) => Array.isArray(value) ? value : [value]).filter(Boolean)
    : [];
  return [result.error_message ?? result.error_code, ...details].filter(Boolean).join(' | ') || null;
}
