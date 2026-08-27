import type { VoucherTypeOption } from '@/api/vouchers';

export type VoucherAccountFilter = 'all' | 'bank-cash' | 'customer' | 'income-revenue';
export type MainVoucherWorkflowKey = 'journal' | 'payment' | 'receipt' | 'contra' | 'credit-note' | 'debit-note';
export type VoucherWorkflowKey = MainVoucherWorkflowKey | 'other';
export type VoucherEntrySide = 'debit' | 'credit';

type JournalLayout = { kind: 'journal' };
type ContraLayout = { kind: 'contra' };
type DirectedLayout = {
  kind: 'directed';
  counterSide: VoucherEntrySide;
  lineSide: VoucherEntrySide;
  counterTitle: string;
  counterHelp: string;
  counterAccountLabel: string;
  counterAccountPlaceholder: string;
  counterFilter: VoucherAccountFilter;
  linesTitle: string;
  linesHelp: string;
  lineAccountLabel: string;
  lineAccountPlaceholder: string;
  lineFilter: VoucherAccountFilter;
};

export type VoucherWorkflowDefinition = {
  key: VoucherWorkflowKey;
  code: string;
  label: string;
  summary: string;
  editorTitle: string;
  editorHelp: string;
  layout: JournalLayout | ContraLayout | DirectedLayout;
};

export const MAIN_VOUCHER_WORKFLOW_ORDER: MainVoucherWorkflowKey[] = [
  'journal',
  'payment',
  'receipt',
  'contra',
  'credit-note',
  'debit-note',
];

export const VOUCHER_WORKFLOWS: Record<VoucherWorkflowKey, VoucherWorkflowDefinition> = {
  journal: {
    key: 'journal',
    code: 'JV',
    label: 'Journal',
    summary: 'Adjustments, accruals, corrections, and other non-cash entries.',
    editorTitle: 'Journal entries',
    editorHelp: 'Add the debit and credit lines for this journal.',
    layout: { kind: 'journal' },
  },
  payment: {
    key: 'payment',
    code: 'PV',
    label: 'Payment',
    summary: 'Money leaving a bank or cash account.',
    editorTitle: 'Payment details',
    editorHelp: 'Choose where the money was paid from, then add the accounts being paid.',
    layout: {
      kind: 'directed',
      counterSide: 'credit',
      lineSide: 'debit',
      counterTitle: 'Paid from',
      counterHelp: 'This bank or cash account is credited automatically.',
      counterAccountLabel: 'Bank or cash account',
      counterAccountPlaceholder: 'Choose payment account',
      counterFilter: 'bank-cash',
      linesTitle: 'Paid to',
      linesHelp: 'Add expense, supplier, salary, tax, or other accounts being paid.',
      lineAccountLabel: 'Account being paid',
      lineAccountPlaceholder: 'Choose debit account',
      lineFilter: 'all',
    },
  },
  receipt: {
    key: 'receipt',
    code: 'RV',
    label: 'Receipt',
    summary: 'Money received into a bank or cash account.',
    editorTitle: 'Receipt details',
    editorHelp: 'Add where the money came from, then choose where it was received.',
    layout: {
      kind: 'directed',
      counterSide: 'debit',
      lineSide: 'credit',
      counterTitle: 'Received into',
      counterHelp: 'This bank or cash account is debited automatically.',
      counterAccountLabel: 'Bank or cash account',
      counterAccountPlaceholder: 'Choose receiving account',
      counterFilter: 'bank-cash',
      linesTitle: 'Received from',
      linesHelp: 'Add customer, income, loan, capital, or other source accounts.',
      lineAccountLabel: 'Source account',
      lineAccountPlaceholder: 'Choose credit account',
      lineFilter: 'all',
    },
  },
  contra: {
    key: 'contra',
    code: 'CV',
    label: 'Contra',
    summary: 'Move money between bank and cash accounts.',
    editorTitle: 'Transfer details',
    editorHelp: 'Choose two different bank or cash accounts and enter one transfer amount.',
    layout: { kind: 'contra' },
  },
  'credit-note': {
    key: 'credit-note',
    code: 'CN',
    label: 'Credit note',
    summary: "Reduce a customer's outstanding balance.",
    editorTitle: 'Credit note details',
    editorHelp: 'Credit the customer account and add the sales or revenue accounts to debit.',
    layout: {
      kind: 'directed',
      counterSide: 'credit',
      lineSide: 'debit',
      counterTitle: 'Customer account',
      counterHelp: 'The total is credited to reduce the receivable.',
      counterAccountLabel: 'Customer account',
      counterAccountPlaceholder: 'Choose customer account',
      counterFilter: 'customer',
      linesTitle: 'Reduction accounts',
      linesHelp: 'Add the sales or revenue accounts affected by this credit note.',
      lineAccountLabel: 'Sales or revenue account',
      lineAccountPlaceholder: 'Choose debit account',
      lineFilter: 'income-revenue',
    },
  },
  'debit-note': {
    key: 'debit-note',
    code: 'DN',
    label: 'Debit note',
    summary: "Increase a customer's outstanding balance.",
    editorTitle: 'Debit note details',
    editorHelp: 'Debit the customer account and add the income accounts to credit.',
    layout: {
      kind: 'directed',
      counterSide: 'debit',
      lineSide: 'credit',
      counterTitle: 'Customer account',
      counterHelp: 'The total is debited to increase the receivable.',
      counterAccountLabel: 'Customer account',
      counterAccountPlaceholder: 'Choose customer account',
      counterFilter: 'customer',
      linesTitle: 'Charge accounts',
      linesHelp: 'Add the income or revenue accounts for the additional charge.',
      lineAccountLabel: 'Income or revenue account',
      lineAccountPlaceholder: 'Choose credit account',
      lineFilter: 'income-revenue',
    },
  },
  other: {
    key: 'other',
    code: 'OTHER',
    label: 'Other voucher',
    summary: 'Use a custom voucher type with balanced journal entries.',
    editorTitle: 'Voucher entries',
    editorHelp: 'Add the debit and credit lines for this custom voucher.',
    layout: { kind: 'journal' },
  },
};

const LEGACY_PAYMENT_CODES = new Set(['PC', 'EXP', 'PRE', 'BC', 'LN', 'SAL', 'OT', 'ADV', 'REIM']);
const WORKFLOW_BY_CODE: Record<string, MainVoucherWorkflowKey> = {
  JV: 'journal',
  PV: 'payment',
  RV: 'receipt',
  CV: 'contra',
  CN: 'credit-note',
  DN: 'debit-note',
};

const normalizeCode = (code?: string | null) => String(code ?? '').trim().toUpperCase();

export function classifyVoucherWorkflow(type: Pick<VoucherTypeOption, 'code' | 'name'>): VoucherWorkflowKey {
  const code = normalizeCode(type.code);
  const baseCode = code.split('-', 1)[0];
  if (WORKFLOW_BY_CODE[code]) return WORKFLOW_BY_CODE[code];
  if (WORKFLOW_BY_CODE[baseCode]) return WORKFLOW_BY_CODE[baseCode];
  if (LEGACY_PAYMENT_CODES.has(code)) return 'payment';

  const name = type.name.trim().toLowerCase();
  if (name.includes('credit note')) return 'credit-note';
  if (name.includes('debit note')) return 'debit-note';
  if (name.includes('payment')) return 'payment';
  if (name.includes('receipt')) return 'receipt';
  if (name.includes('contra')) return 'contra';
  if (name.includes('journal')) return 'journal';
  return 'other';
}

export type VoucherWorkflowGroup = {
  key: VoucherWorkflowKey;
  types: VoucherTypeOption[];
};

export function groupVoucherTypes(types: VoucherTypeOption[]): VoucherWorkflowGroup[] {
  const grouped = new Map<VoucherWorkflowKey, VoucherTypeOption[]>();
  for (const type of types) {
    const key = classifyVoucherWorkflow(type);
    grouped.set(key, [...(grouped.get(key) ?? []), type]);
  }

  const keys: VoucherWorkflowKey[] = [...MAIN_VOUCHER_WORKFLOW_ORDER, 'other'];
  return keys.flatMap((key) => {
    const matches = grouped.get(key) ?? [];
    if (matches.length === 0) return [];
    const canonicalCode = VOUCHER_WORKFLOWS[key].code;
    return [{
      key,
      types: [...matches].sort((first, second) => {
        const firstCanonical = normalizeCode(first.code) === canonicalCode ? 0 : 1;
        const secondCanonical = normalizeCode(second.code) === canonicalCode ? 0 : 1;
        return firstCanonical - secondCanonical || first.name.localeCompare(second.name);
      }),
    }];
  });
}

export function preferredVoucherType(group?: VoucherWorkflowGroup | null): VoucherTypeOption | null {
  if (!group || group.types.length === 0) return null;
  const canonicalCode = VOUCHER_WORKFLOWS[group.key].code;
  return group.types.find((type) => normalizeCode(type.code) === canonicalCode) ?? group.types[0];
}
