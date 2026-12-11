import type { LocalRecord } from '@/database/repository';
import { lineTotal, type DraftLine } from '@/features/documents/document-config';
import { toCalendarDate } from '@/utils/calendar-date';

export type PartyPosition = {
  total: number;
  active: number;
  outstanding: number;
  outstandingCount: number;
};

export type QuotationStatus =
  'draft' | 'sent' | 'accepted' | 'rejected' | 'expired' | 'converted' | 'other';

export type QuotationPosition = {
  total: number;
  totalValue: number;
  openCount: number;
  openValue: number;
  awaitingResponse: number;
  expired: number;
  statuses: Record<QuotationStatus, number>;
};

export type OutstandingCustomer = {
  syncUuid: string;
  name: string;
  amount: number;
};

export type CrmReportSnapshot = {
  customers: PartyPosition;
  vendors: PartyPosition;
  netPosition: number;
  quotations: QuotationPosition;
  topOutstandingCustomers: OutstandingCustomer[];
  topCustomersBySpend: OutstandingCustomer[];
  recordsUpdatedAt: string | null;
};

function numberValue(value: unknown): number {
  if (value == null || String(value).trim() === '') return 0;
  const parsed = Number(typeof value === 'string' ? value.replaceAll(',', '') : value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function positiveBalance(record: LocalRecord): number {
  return Math.max(numberValue(record.data.outstanding_balance), 0);
}

function recordIsActive(record: LocalRecord): boolean {
  const rawActive = record.data.is_active;
  if (rawActive === false || rawActive === 0 || rawActive === '0') return false;
  return !['inactive', 'disabled'].includes(
    String(record.data.status ?? 'active').toLocaleLowerCase(),
  );
}

function partyPosition(records: LocalRecord[]): PartyPosition {
  return records.reduce<PartyPosition>(
    (summary, record) => {
      const balance = positiveBalance(record);
      summary.total += 1;
      if (recordIsActive(record)) summary.active += 1;
      summary.outstanding += balance;
      if (balance > 0) summary.outstandingCount += 1;
      return summary;
    },
    { total: 0, active: 0, outstanding: 0, outstandingCount: 0 },
  );
}

function localCalendarDate(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function calendarDate(value: unknown): string | null {
  const text = toCalendarDate(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

export function quotationStatus(record: LocalRecord, today = localCalendarDate()): QuotationStatus {
  const raw = String(record.data.status ?? 'draft').toLocaleLowerCase();
  const closed = ['accepted', 'rejected', 'converted'].includes(raw);
  const expiryDate = calendarDate(record.data.expiry_date);
  const explicitlyExpired =
    record.data.is_expired === true ||
    record.data.is_expired === 1 ||
    record.data.is_expired === '1';

  if (!closed && (explicitlyExpired || (expiryDate !== null && expiryDate < today))) {
    return 'expired';
  }
  if (['draft', 'sent', 'accepted', 'rejected', 'expired', 'converted'].includes(raw)) {
    return raw as QuotationStatus;
  }
  return 'other';
}

function quotationValue(record: LocalRecord): number {
  if (record.data.total_amount != null && String(record.data.total_amount).trim() !== '') {
    return Math.max(numberValue(record.data.total_amount), 0);
  }
  if (!Array.isArray(record.data.items)) return 0;
  return (record.data.items as Record<string, unknown>[]).reduce((sum, item) => {
    const line = item as Partial<DraftLine> & Record<string, unknown>;
    return (
      sum +
      lineTotal({
        productSyncUuid: String(line.product_sync_uuid ?? line.productSyncUuid ?? ''),
        name: String(line.name ?? line.product_name ?? line.description ?? ''),
        quantity: String(line.quantity ?? 0),
        rate: String(line.rate ?? 0),
        discount: String(line.discount ?? 0),
      })
    );
  }, 0);
}

function quotationPosition(records: LocalRecord[], today?: string): QuotationPosition {
  const position: QuotationPosition = {
    total: 0,
    totalValue: 0,
    openCount: 0,
    openValue: 0,
    awaitingResponse: 0,
    expired: 0,
    statuses: {
      draft: 0,
      sent: 0,
      accepted: 0,
      rejected: 0,
      expired: 0,
      converted: 0,
      other: 0,
    },
  };

  records.forEach((record) => {
    const status = quotationStatus(record, today);
    const value = quotationValue(record);
    position.total += 1;
    position.totalValue += value;
    position.statuses[status] += 1;
    if (status === 'draft' || status === 'sent') {
      position.openCount += 1;
      position.openValue += value;
    }
    if (status === 'sent') position.awaitingResponse += 1;
    if (status === 'expired') position.expired += 1;
  });

  return position;
}

function customerName(record: LocalRecord): string {
  const person = [record.data.first_name, record.data.last_name].filter(Boolean).join(' ');
  const company = String(record.data.company_name ?? '').trim();
  const customerType = String(record.data.customer_type ?? '').toLocaleLowerCase();

  if (customerType === 'individual') {
    return String(person || company || record.data.email || 'Unnamed customer');
  }
  if (customerType === 'business') {
    return String(company || person || record.data.email || 'Unnamed customer');
  }
  return String(company || person || record.data.email || 'Unnamed customer');
}

function rankedCustomers(
  records: LocalRecord[],
  amountFor: (record: LocalRecord) => number,
): OutstandingCustomer[] {
  return records
    .map((record) => ({
      syncUuid: record.syncUuid,
      name: customerName(record),
      amount: Math.max(amountFor(record), 0),
    }))
    .filter((customer) => customer.amount > 0)
    .sort((left, right) => right.amount - left.amount)
    .slice(0, 10);
}

function latestUpdatedAt(groups: LocalRecord[][]): string | null {
  const timestamps = groups
    .flatMap((records) => records.map((record) => record.updatedAt))
    .filter((value): value is string => Boolean(value))
    .sort((left, right) => right.localeCompare(left));
  return timestamps[0] ?? null;
}

export function buildCrmReportSnapshot(input: {
  customers: LocalRecord[];
  vendors: LocalRecord[];
  quotations: LocalRecord[];
  today?: string;
}): CrmReportSnapshot {
  const customers = partyPosition(input.customers);
  const vendors = partyPosition(input.vendors);
  return {
    customers,
    vendors,
    netPosition: customers.outstanding - vendors.outstanding,
    quotations: quotationPosition(input.quotations, input.today),
    topOutstandingCustomers: rankedCustomers(input.customers, positiveBalance),
    topCustomersBySpend: rankedCustomers(input.customers, (record) =>
      numberValue(record.data.total_spent),
    ),
    recordsUpdatedAt: latestUpdatedAt([input.customers, input.vendors, input.quotations]),
  };
}
