import type { LocalRecord } from '@/database/repository';
import {
  stockJournalMatches,
  stockJournalStats,
  stockJournalTypeLabel,
} from '@/features/inventory/stock-journal-list';

const journal = (overrides: Partial<LocalRecord['data']> = {}): LocalRecord => ({
  syncUuid: 'journal-1',
  serverId: '41',
  serverVersion: 1,
  syncStatus: 'synced',
  updatedAt: '2026-08-29T10:00:00Z',
  data: {
    journal_number: 'SJ202608290001',
    journal_date: '2026-08-29',
    entry_type: 'production',
    status: 'posted',
    reference_number: 'WO-1007',
    narration: 'August production run',
    ...overrides,
  },
});

const context = {
  itemCount: 2,
  itemNames: ['Plastic Resin', 'Shopping Bags'],
  itemSearchText: 'plastic resin RES-001 raw batch-a shopping bags BAG-200 finished',
  fromLocation: 'Production floor',
  toLocation: 'Finished goods store',
};

const filters = {
  search: '',
  type: 'all' as const,
  status: 'all' as const,
  dateFrom: '',
  dateTo: '',
};

describe('stock journal list', () => {
  it('searches journal headers and the products contained in an entry', () => {
    expect(stockJournalMatches(journal(), context, { ...filters, search: 'RES-001' })).toBe(true);
    expect(stockJournalMatches(journal(), context, { ...filters, search: 'batch-a' })).toBe(true);
    expect(stockJournalMatches(journal(), context, { ...filters, search: 'WO-1007' })).toBe(true);
    expect(stockJournalMatches(journal(), context, { ...filters, search: 'not present' })).toBe(
      false,
    );
  });

  it('filters by type, status and journal date', () => {
    expect(
      stockJournalMatches(journal(), context, {
        ...filters,
        type: 'production',
        status: 'posted',
        dateFrom: '2026-08-01',
        dateTo: '2026-08-31',
      }),
    ).toBe(true);
    expect(stockJournalMatches(journal(), context, { ...filters, type: 'transfer' })).toBe(false);
    expect(stockJournalMatches(journal(), context, { ...filters, dateTo: '2026-08-01' })).toBe(
      false,
    );
  });

  it('builds the documented summary counts', () => {
    expect(
      stockJournalStats(
        [journal(), journal({ status: 'draft' }), journal({ journal_date: '2026-07-31' })],
        new Date(2026, 7, 29),
      ),
    ).toEqual({ total: 3, draft: 1, posted: 2, thisMonth: 2 });
    expect(stockJournalTypeLabel('consumption')).toBe('Material consumption');
  });
});
