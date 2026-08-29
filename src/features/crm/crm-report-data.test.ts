import type { LocalRecord } from '@/database/repository';
import { buildCrmReportSnapshot, quotationStatus } from '@/features/crm/crm-report-data';

function record(
  syncUuid: string,
  data: Record<string, unknown>,
  updatedAt = '2026-08-20T10:00:00.000Z',
): LocalRecord {
  return {
    syncUuid,
    serverId: null,
    serverVersion: null,
    syncStatus: 'synced',
    data,
    updatedAt,
  };
}

describe('CRM report data', () => {
  it('builds relationship position from positive outstanding balances', () => {
    const snapshot = buildCrmReportSnapshot({
      customers: [
        record('customer-a', { company_name: 'Alpha', outstanding_balance: '2,000' }),
        record('customer-b', { first_name: 'Bola', outstanding_balance: -300 }),
      ],
      vendors: [record('vendor-a', { company_name: 'Supply Co', outstanding_balance: 750 })],
      quotations: [],
    });

    expect(snapshot.customers.outstanding).toBe(2000);
    expect(snapshot.customers.outstandingCount).toBe(1);
    expect(snapshot.vendors.outstanding).toBe(750);
    expect(snapshot.netPosition).toBe(1250);
    expect(snapshot.topOutstandingCustomers).toEqual([
      { syncUuid: 'customer-a', name: 'Alpha', amount: 2000 },
    ]);
  });

  it('treats an overdue open quotation as expired without overriding closed statuses', () => {
    expect(
      quotationStatus(
        record('quote-a', { status: 'sent', expiry_date: '2026-08-01' }),
        '2026-08-28',
      ),
    ).toBe('expired');
    expect(
      quotationStatus(
        record('quote-b', { status: 'accepted', expiry_date: '2026-08-01' }),
        '2026-08-28',
      ),
    ).toBe('accepted');
  });

  it('summarizes cached quotation value and follow-up state', () => {
    const snapshot = buildCrmReportSnapshot({
      customers: [],
      vendors: [],
      today: '2026-08-28',
      quotations: [
        record('quote-a', { status: 'sent', expiry_date: '2026-09-01', total_amount: 1500 }),
        record('quote-b', { status: 'draft', total_amount: 500 }),
        record('quote-c', { status: 'converted', total_amount: 2500 }),
      ],
    });

    expect(snapshot.quotations.totalValue).toBe(4500);
    expect(snapshot.quotations.openValue).toBe(2000);
    expect(snapshot.quotations.openCount).toBe(2);
    expect(snapshot.quotations.awaitingResponse).toBe(1);
    expect(snapshot.quotations.statuses.converted).toBe(1);
  });

  it('builds both documented top-ten rankings with type-aware customer names', () => {
    const customers = Array.from({ length: 12 }, (_, index) =>
      record(`customer-${index}`, {
        customer_type: index === 0 ? 'individual' : 'business',
        first_name: index === 0 ? 'Ada' : '',
        last_name: index === 0 ? 'Lovelace' : '',
        company_name: index === 0 ? 'Stale company value' : `Business ${index}`,
        outstanding_balance: (index + 1) * 100,
        total_spent: (12 - index) * 200,
      }),
    );

    const snapshot = buildCrmReportSnapshot({ customers, vendors: [], quotations: [] });

    expect(snapshot.topOutstandingCustomers).toHaveLength(10);
    expect(snapshot.topOutstandingCustomers[0]).toMatchObject({
      syncUuid: 'customer-11',
      amount: 1200,
    });
    expect(snapshot.topOutstandingCustomers.at(-1)?.syncUuid).toBe('customer-2');

    expect(snapshot.topCustomersBySpend).toHaveLength(10);
    expect(snapshot.topCustomersBySpend[0]).toEqual({
      syncUuid: 'customer-0',
      name: 'Ada Lovelace',
      amount: 2400,
    });
    expect(snapshot.topCustomersBySpend.at(-1)?.syncUuid).toBe('customer-9');
  });
});
