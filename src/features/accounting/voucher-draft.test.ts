import {
  validateVoucherDraft,
  voucherApiActionForIntent,
  voucherDraftTotals,
  type VoucherDraftEntry,
} from '@/features/accounting/voucher-draft';

const entries: VoucherDraftEntry[] = [
  { id: '1', ledgerAccountId: 10, debit: '250', credit: '', particulars: '' },
  { id: '2', ledgerAccountId: 20, debit: '', credit: '250', particulars: '' },
];

describe('voucher draft', () => {
  it('accepts balanced debit and credit entries', () => {
    expect(validateVoucherDraft({ voucherTypeId: 1, date: '2026-08-07', entries })).toBeNull();
    expect(voucherDraftTotals(entries)).toEqual({ debit: 250, credit: 250, difference: 0 });
  });

  it('rejects an unbalanced voucher', () => {
    expect(validateVoucherDraft({
      voucherTypeId: 1,
      date: '2026-08-07',
      entries: [{ ...entries[0], debit: '300' }, entries[1]],
    })).toBe('Total debits and credits must be equal.');
  });

  it('maps mobile save choices to the voucher API actions', () => {
    expect(voucherApiActionForIntent('draft')).toBe('save');
    expect(voucherApiActionForIntent('post')).toBe('save_and_post');
    expect(voucherApiActionForIntent('post-new')).toBe('save_and_post');
  });
});
