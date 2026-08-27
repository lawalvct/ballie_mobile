import type { LedgerStatementData } from '@/api/ledger-accounts';

import { ledgerStatementPdfFileName, renderLedgerStatementHtml } from './ledger-statement-document';

const statement: LedgerStatementData = {
  ledger_account: {
    id: 17,
    code: '1100/CASH',
    name: 'Cash & <Bank>',
    account_type: 'asset',
    account_type_label: 'Asset',
    account_group_id: 1,
    opening_balance: 1000,
    current_balance: 2750,
    is_active: true,
  },
  filters: {
    from_date: '2026-08-01',
    to_date: '2026-08-31',
  },
  transactions: [
    {
      id: 9,
      voucher_id: 41,
      voucher_number: 'RV-002',
      voucher_type: 'Receipt & Deposit',
      voucher_date: '2026-08-12',
      particulars: 'Client <deposit>',
      debit_amount: 2000000,
      credit_amount: 0,
      running_balance: 2001000,
    },
  ],
  summary: {
    period_opening: 1000,
    total_debits: 2000000,
    total_credits: 0,
    net_movement: 2000000,
    closing_balance: 2001000,
    current_balance: 2001000,
    transaction_count: 1,
  },
};

describe('ledger statement PDF document', () => {
  it('renders a safe statement with formatted amounts and running balances', () => {
    const html = renderLedgerStatementHtml({
      statement,
      tenantName: 'Ballie & Co',
      currency: '₦',
    });

    expect(html).toContain('Ballie &amp; Co');
    expect(html).toContain('Cash &amp; &lt;Bank&gt;');
    expect(html).toContain('Client &lt;deposit&gt;');
    expect(html).not.toContain('Client <deposit>');
    expect(html).toContain('₦2,000,000.00');
    expect(html).toContain('₦2,001,000.00 DR');
    expect(html).toContain('2026-08-01 to 2026-08-31');
  });

  it('creates a filesystem-safe and period-specific PDF name', () => {
    expect(ledgerStatementPdfFileName(statement)).toBe(
      'ledger-statement-1100-CASH-2026-08-01-to-2026-08-31.pdf',
    );
  });
});
