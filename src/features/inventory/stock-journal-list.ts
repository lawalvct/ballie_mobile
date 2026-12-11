import type { LocalRecord } from '@/database/repository';
import { toCalendarDate } from '@/utils/calendar-date';

export type StockJournalEntryType = 'adjustment' | 'transfer' | 'consumption' | 'production';
export type StockJournalTypeFilter = 'all' | StockJournalEntryType;
export type StockJournalStatusFilter = 'all' | 'draft' | 'posted';

export type StockJournalListContext = {
  itemCount: number;
  itemNames: string[];
  itemSearchText: string;
  fromLocation?: string;
  toLocation?: string;
};

export type StockJournalFilters = {
  search: string;
  type: StockJournalTypeFilter;
  status: StockJournalStatusFilter;
  dateFrom: string;
  dateTo: string;
};

export function stockJournalEntryType(record: LocalRecord): StockJournalEntryType {
  const value = String(record.data.entry_type ?? '').toLocaleLowerCase();
  return ['transfer', 'consumption', 'production'].includes(value)
    ? (value as StockJournalEntryType)
    : 'adjustment';
}

export function stockJournalTypeLabel(type: StockJournalEntryType): string {
  return {
    adjustment: 'Stock adjustment',
    transfer: 'Stock transfer',
    consumption: 'Material consumption',
    production: 'Production receipt',
  }[type];
}

export function stockJournalStatus(record: LocalRecord): string {
  const value = String(record.data.status ?? '')
    .trim()
    .toLocaleLowerCase();
  return value || 'draft';
}

export function stockJournalDate(record: LocalRecord): string {
  return toCalendarDate(record.data.journal_date ?? record.updatedAt);
}

export function stockJournalNumber(record: LocalRecord): string {
  return String(
    record.data.journal_number ??
      record.data.official_journal_number ??
      record.data.client_journal_number ??
      `MOBILE-${record.syncUuid.slice(0, 8).toLocaleUpperCase()}`,
  );
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

export function stockJournalMatches(
  record: LocalRecord,
  context: StockJournalListContext,
  filters: StockJournalFilters,
): boolean {
  const type = stockJournalEntryType(record);
  const status = stockJournalStatus(record);
  const date = stockJournalDate(record);
  if (filters.type !== 'all' && type !== filters.type) return false;
  if (filters.status !== 'all' && status !== filters.status) return false;
  if (isCalendarDate(filters.dateFrom) && date < filters.dateFrom) return false;
  if (isCalendarDate(filters.dateTo) && date > filters.dateTo) return false;

  const needle = filters.search.trim().toLocaleLowerCase();
  if (!needle) return true;

  return [
    stockJournalNumber(record),
    stockJournalTypeLabel(type),
    type,
    status,
    date,
    record.data.reference_number,
    record.data.narration,
    record.data.production_batch_number,
    record.data.work_order_number,
    record.data.production_shift,
    record.data.machine_name,
    context.fromLocation,
    context.toLocation,
    context.itemSearchText,
  ]
    .filter((value) => value != null && String(value).trim() !== '')
    .join(' ')
    .toLocaleLowerCase()
    .includes(needle);
}

export function stockJournalStats(records: LocalRecord[], now = new Date()) {
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return {
    total: records.length,
    draft: records.filter((record) => stockJournalStatus(record) === 'draft').length,
    posted: records.filter((record) => stockJournalStatus(record) === 'posted').length,
    thisMonth: records.filter((record) => stockJournalDate(record).startsWith(month)).length,
  };
}
