import type { LedgerStatementData } from '@/api/ledger-accounts';

type LedgerStatementDocumentInput = {
  statement: LedgerStatementData;
  tenantName: string;
  currency: string;
};

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function numericAmount(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function money(value: number | string, currency: string): string {
  return `${escapeHtml(currency)}${Math.abs(numericAmount(value)).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function balanceSide(value: number | string): 'DR' | 'CR' {
  return numericAmount(value) >= 0 ? 'DR' : 'CR';
}

function balance(value: number | string, currency: string): string {
  return `${money(value, currency)} ${balanceSide(value)}`;
}

function periodLabel(fromDate?: string | null, toDate?: string | null): string {
  if (fromDate && toDate) return `${fromDate} to ${toDate}`;
  if (fromDate) return `From ${fromDate}`;
  if (toDate) return `Up to ${toDate}`;
  return 'All posted transactions';
}

export function ledgerStatementPdfFileName(statement: LedgerStatementData): string {
  const code = String(statement.ledger_account.code || 'account').replace(/[^A-Za-z0-9_-]+/g, '-');
  const from = statement.filters.from_date || 'start';
  const to = statement.filters.to_date || 'present';
  return `ledger-statement-${code}-${from}-to-${to}.pdf`;
}

export function renderLedgerStatementHtml({
  statement,
  tenantName,
  currency,
}: LedgerStatementDocumentInput): string {
  const account = statement.ledger_account;
  const rows = statement.transactions.length
    ? statement.transactions
        .map(
          (transaction) => `
      <tr>
        <td>${escapeHtml(transaction.voucher_date || '—')}</td>
        <td>
          <strong>${escapeHtml(transaction.voucher_number || 'Voucher')}</strong>
          <span>${escapeHtml(transaction.voucher_type || transaction.voucher_type_code || '')}</span>
        </td>
        <td>${escapeHtml(transaction.particulars || 'Transaction')}</td>
        <td class="number">${numericAmount(transaction.debit_amount) > 0 ? money(transaction.debit_amount, currency) : '—'}</td>
        <td class="number">${numericAmount(transaction.credit_amount) > 0 ? money(transaction.credit_amount, currency) : '—'}</td>
        <td class="number strong">${balance(transaction.running_balance, currency)}</td>
      </tr>`,
        )
        .join('')
    : '<tr><td class="empty" colspan="6">No posted transactions were found for this period.</td></tr>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Ledger statement</title>
  <style>
    @page { size: A4 portrait; margin: 30px; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #172033; font-family: Arial, Helvetica, sans-serif; font-size: 10px; }
    .header { border-bottom: 3px solid #6D3BF5; padding-bottom: 14px; margin-bottom: 18px; }
    .eyebrow { color: #6D3BF5; font-size: 9px; font-weight: 700; letter-spacing: 1.2px; text-transform: uppercase; }
    h1 { font-size: 24px; margin: 5px 0 3px; }
    .tenant { color: #687086; font-size: 11px; }
    .meta { display: table; width: 100%; margin: 14px 0 18px; }
    .meta-cell { display: table-cell; width: 50%; vertical-align: top; }
    .meta-cell:last-child { text-align: right; }
    .meta-label { color: #687086; font-size: 8px; font-weight: 700; text-transform: uppercase; }
    .meta-value { font-size: 11px; font-weight: 700; margin-top: 3px; }
    .summary { display: table; width: 100%; border-spacing: 7px 0; margin: 0 -7px 18px; }
    .summary-card { display: table-cell; width: 25%; padding: 10px; border: 1px solid #E5E7EF; border-radius: 7px; background: #F7F8FC; }
    .summary-label { color: #687086; font-size: 7px; font-weight: 700; text-transform: uppercase; }
    .summary-value { font-size: 11px; font-weight: 700; margin-top: 5px; }
    table.entries { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .entries th { padding: 8px 5px; color: #FFFFFF; background: #172033; font-size: 7px; text-align: left; text-transform: uppercase; }
    .entries td { padding: 8px 5px; border-bottom: 1px solid #E5E7EF; vertical-align: top; line-height: 1.35; }
    .entries thead { display: table-header-group; }
    .entries tr { page-break-inside: avoid; }
    .entries th:nth-child(1) { width: 12%; }
    .entries th:nth-child(2) { width: 16%; }
    .entries th:nth-child(3) { width: 27%; }
    .entries th:nth-child(4), .entries th:nth-child(5), .entries th:nth-child(6) { width: 15%; }
    .entries span { display: block; color: #687086; font-size: 8px; margin-top: 2px; }
    .number { text-align: right; white-space: nowrap; }
    .strong { font-weight: 700; }
    .opening td { background: #F2EDFF; color: #4D24C8; font-weight: 700; }
    .totals td { border-top: 2px solid #172033; border-bottom: 0; font-weight: 700; }
    .empty { color: #687086; padding: 24px !important; text-align: center; }
    .footer { color: #687086; font-size: 8px; margin-top: 18px; text-align: center; }
  </style>
</head>
<body>
  <div class="header">
    <div class="eyebrow">Ledger statement</div>
    <h1>${escapeHtml(account.name)}</h1>
    <div class="tenant">${escapeHtml(tenantName)}</div>
  </div>
  <div class="meta">
    <div class="meta-cell">
      <div class="meta-label">Account</div>
      <div class="meta-value">${escapeHtml(account.code)} · ${escapeHtml(account.account_type_label || account.account_type)}</div>
    </div>
    <div class="meta-cell">
      <div class="meta-label">Statement period</div>
      <div class="meta-value">${escapeHtml(periodLabel(statement.filters.from_date, statement.filters.to_date))}</div>
    </div>
  </div>
  <div class="summary">
    <div class="summary-card"><div class="summary-label">Opening</div><div class="summary-value">${balance(statement.summary.period_opening, currency)}</div></div>
    <div class="summary-card"><div class="summary-label">Debits</div><div class="summary-value">${money(statement.summary.total_debits, currency)}</div></div>
    <div class="summary-card"><div class="summary-label">Credits</div><div class="summary-value">${money(statement.summary.total_credits, currency)}</div></div>
    <div class="summary-card"><div class="summary-label">Closing</div><div class="summary-value">${balance(statement.summary.closing_balance, currency)}</div></div>
  </div>
  <table class="entries">
    <thead><tr><th>Date</th><th>Voucher</th><th>Particulars</th><th class="number">Debit</th><th class="number">Credit</th><th class="number">Balance</th></tr></thead>
    <tbody>
      <tr class="opening"><td colspan="5">Opening balance</td><td class="number">${balance(statement.summary.period_opening, currency)}</td></tr>
      ${rows}
      <tr class="totals"><td colspan="3">Period totals</td><td class="number">${money(statement.summary.total_debits, currency)}</td><td class="number">${money(statement.summary.total_credits, currency)}</td><td class="number">${balance(statement.summary.closing_balance, currency)}</td></tr>
    </tbody>
  </table>
  <div class="footer">Generated by Ballie · ${statement.summary.transaction_count.toLocaleString('en-US')} posted transaction${statement.summary.transaction_count === 1 ? '' : 's'}</div>
</body>
</html>`;
}
