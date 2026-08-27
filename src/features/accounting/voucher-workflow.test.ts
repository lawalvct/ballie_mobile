import {
  VOUCHER_WORKFLOWS,
  classifyVoucherWorkflow,
  groupVoucherTypes,
  preferredVoucherType,
} from '@/features/accounting/voucher-workflow';

describe('voucher workflows', () => {
  it.each([
    ['JV', 'Journal', 'journal'],
    ['PV-SUP', 'Supplier payment', 'payment'],
    ['RV', 'Receipt', 'receipt'],
    ['CV', 'Contra', 'contra'],
    ['CN-RETURN', 'Sales return credit note', 'credit-note'],
    ['DN', 'Debit Note', 'debit-note'],
    ['EXP', 'Expense', 'payment'],
  ] as const)('classifies %s as %s workflow', (code, name, expected) => {
    expect(classifyVoucherWorkflow({ code, name })).toBe(expected);
  });

  it('keeps unknown tenant voucher types available under Other', () => {
    expect(classifyVoucherWorkflow({ code: 'ADJ', name: 'Year-end adjustment' })).toBe('other');
  });

  it('groups child types below six primary workflows and puts the parent first', () => {
    const groups = groupVoucherTypes([
      { id: 3, code: 'PV-SUP', name: 'Supplier payment' },
      { id: 4, code: 'CUSTOM', name: 'Custom voucher' },
      { id: 2, code: 'PV', name: 'Payment' },
      { id: 1, code: 'JV', name: 'Journal' },
    ]);

    expect(groups.map((group) => group.key)).toEqual(['journal', 'payment', 'other']);
    expect(groups[1].types.map((type) => type.code)).toEqual(['PV', 'PV-SUP']);
    expect(preferredVoucherType(groups[1])?.code).toBe('PV');
  });

  it('keeps the web debit and credit directions in the specialized forms', () => {
    expect(VOUCHER_WORKFLOWS.payment.layout).toMatchObject({ kind: 'directed', counterSide: 'credit', lineSide: 'debit' });
    expect(VOUCHER_WORKFLOWS.receipt.layout).toMatchObject({ kind: 'directed', counterSide: 'debit', lineSide: 'credit' });
    expect(VOUCHER_WORKFLOWS['credit-note'].layout).toMatchObject({ kind: 'directed', counterSide: 'credit', lineSide: 'debit' });
    expect(VOUCHER_WORKFLOWS['debit-note'].layout).toMatchObject({ kind: 'directed', counterSide: 'debit', lineSide: 'credit' });
    expect(VOUCHER_WORKFLOWS.contra.layout).toEqual({ kind: 'contra' });
  });
});
