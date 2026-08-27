import {
  buildCachedLedgerAccountDetailData,
  buildCachedLedgerAccountsData,
  buildCachedLedgerStatementData,
  type CachedLedgerEntrySnapshot,
} from './ledger-account-offline';

const groups = [
  { id: 1, name: 'Current Assets', code: 'CA', nature: 'asset' },
  { id: 2, name: 'Expenses', code: 'EXP', nature: 'expense' },
];

const accounts = [
  {
    id: 10,
    code: '1100',
    name: 'Cash',
    account_type: 'asset',
    account_group_id: 1,
    opening_balance: 500,
    current_balance: 550,
    is_active: 1,
  },
  {
    id: 11,
    code: '1110',
    name: 'Petty cash',
    account_type: 'asset',
    account_group_id: 1,
    parent_id: 10,
    opening_balance: 0,
    current_balance: 25,
    is_active: true,
  },
  {
    id: 20,
    code: '5100',
    name: 'Internet expense',
    account_type: 'expense',
    account_group_id: 2,
    opening_balance: 999,
    opening_balance_voucher_id: 90,
    current_balance: 1200,
    is_active: true,
  },
];

function snapshot(input: {
  id: number;
  voucherId: number;
  date: string;
  status?: string;
  debit?: number;
  credit?: number;
  number?: string;
  type?: string;
  particulars?: string;
}): CachedLedgerEntrySnapshot {
  return {
    entry: {
      id: input.id,
      voucher_id: input.voucherId,
      debit_amount: input.debit ?? 0,
      credit_amount: input.credit ?? 0,
      particulars: input.particulars,
      created_at: `${input.date}T10:00:00Z`,
    },
    voucher: {
      id: input.voucherId,
      voucher_number: input.number ?? `JV-${input.voucherId}`,
      voucher_date: input.date,
      voucher_type_id: 1,
      status: input.status ?? 'posted',
      narration: 'Voucher narration',
    },
    voucherType: { id: 1, name: input.type ?? 'Journal', code: 'JV' },
  };
}

describe('offline ledger data', () => {
  const accountsData = buildCachedLedgerAccountsData(accounts, groups);

  it('builds account groups, hierarchy, status and statistics from synced rows', () => {
    expect(accountsData.ledger_accounts.map((account) => account.code)).toEqual([
      '1100',
      '1110',
      '5100',
    ]);
    expect(accountsData.ledger_accounts[0]).toMatchObject({
      account_group: { name: 'Current Assets' },
      children_count: 1,
      is_active: true,
    });
    expect(accountsData.ledger_accounts[1].parent).toEqual({
      id: 10,
      code: '1100',
      name: 'Cash',
    });
    expect(accountsData.statistics).toMatchObject({
      total_accounts: 3,
      active_accounts: 3,
      by_type: { assets: 2, expenses: 1 },
    });
  });

  it('matches server statement rules for posted entries, period opening and running balance', () => {
    const snapshots = [
      snapshot({ id: 1, voucherId: 1, date: '2026-07-20', debit: 100 }),
      snapshot({ id: 2, voucherId: 2, date: '2026-08-05', credit: 50, particulars: 'Cash spent' }),
      snapshot({ id: 3, voucherId: 3, date: '2026-08-06', status: 'draft', debit: 999 }),
      snapshot({ id: 4, voucherId: 4, date: '2026-09-01', debit: 20 }),
    ];

    const statement = buildCachedLedgerStatementData(accountsData, snapshots, 10, {
      fromDate: '2026-08-01',
      toDate: '2026-08-31',
    });

    expect(statement?.summary).toEqual({
      period_opening: 600,
      total_debits: 0,
      total_credits: 50,
      net_movement: -50,
      closing_balance: 550,
      current_balance: 550,
      transaction_count: 1,
    });
    expect(statement?.transactions[0]).toMatchObject({
      particulars: 'Cash spent',
      running_balance: 550,
      voucher_type: 'Journal',
    });
  });

  it('does not double-count a modern opening balance represented by a voucher', () => {
    const statement = buildCachedLedgerStatementData(
      accountsData,
      [
        snapshot({
          id: 8,
          voucherId: 90,
          date: '2026-01-01',
          debit: 1200,
          type: 'Opening Balance',
        }),
      ],
      20,
    );

    expect(statement?.summary.period_opening).toBe(0);
    expect(statement?.summary.closing_balance).toBe(1200);
  });

  it('builds offline account detail with only recent posted activity', () => {
    const detail = buildCachedLedgerAccountDetailData(
      accountsData,
      [
        snapshot({ id: 1, voucherId: 1, date: '2026-08-01', debit: 100 }),
        snapshot({ id: 2, voucherId: 2, date: '2026-08-02', status: 'draft', credit: 20 }),
      ],
      10,
    );

    expect(detail?.children).toHaveLength(1);
    expect(detail?.recent_transactions).toHaveLength(1);
    expect(detail?.statistics).toMatchObject({
      total_transactions: 1,
      children_count: 1,
      can_be_deleted: false,
    });
  });
});
