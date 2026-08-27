export type VoucherDraftEntry = {
  id: string;
  ledgerAccountId: number | null;
  debit: string;
  credit: string;
  particulars: string;
};

export type VoucherSaveIntent = 'draft' | 'post' | 'post-new';

export function voucherApiActionForIntent(intent: VoucherSaveIntent): 'save' | 'save_and_post' {
  return intent === 'draft' ? 'save' : 'save_and_post';
}

export function voucherDraftTotals(entries: VoucherDraftEntry[]) {
  const debit = entries.reduce((sum, entry) => sum + Number(entry.debit || 0), 0);
  const credit = entries.reduce((sum, entry) => sum + Number(entry.credit || 0), 0);
  return { debit, credit, difference: Math.abs(debit - credit) };
}

export function validateVoucherDraft(input: {
  voucherTypeId: number | null;
  date: string;
  entries: VoucherDraftEntry[];
}): string | null {
  if (!input.voucherTypeId) return 'Choose a voucher type.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return 'Enter the voucher date as YYYY-MM-DD.';
  if (input.entries.length < 2) return 'A voucher needs at least two entries.';

  for (const entry of input.entries) {
    if (!entry.ledgerAccountId) return 'Choose a ledger account for every entry.';
    const debit = Number(entry.debit || 0);
    const credit = Number(entry.credit || 0);
    if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0) {
      return 'Debit and credit amounts must be valid positive numbers.';
    }
    if ((debit > 0 && credit > 0) || (debit === 0 && credit === 0)) {
      return 'Each entry must contain either a debit or a credit amount.';
    }
  }

  const totals = voucherDraftTotals(input.entries);
  if (totals.debit === 0) return 'Enter an amount for the voucher.';
  if (totals.difference > 0.01) return 'Total debits and credits must be equal.';
  return null;
}
