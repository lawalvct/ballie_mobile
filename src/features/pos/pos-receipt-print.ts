import * as Print from 'expo-print';

/**
 * Thermal receipts are printed through the OS print service (Android print
 * framework / AirPrint), which is where Bluetooth and Wi-Fi thermal printers
 * expose their driver. The HTML below is sized for a paper roll rather than a
 * page so the driver does not scale an A4 layout down to 58/80mm.
 */
export type ThermalPaper = '58mm' | '80mm';

export type ThermalReceiptItem = {
  name: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
};

export type ThermalReceiptPayment = {
  label: string;
  amount: number;
};

export type ThermalReceiptInput = {
  businessName: string;
  reference: string;
  dateLabel: string;
  currency: string;
  items: ThermalReceiptItem[];
  payments: ThermalReceiptPayment[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paid: number;
  change: number;
  cashierName?: string | null;
  customerName?: string | null;
  note?: string | null;
  footer?: string | null;
  paper?: ThermalPaper;
};

type PaperSpec = {
  /** Roll width in millimetres, used for the CSS @page size. */
  millimetres: number;
  /** Page width in pixels at 72 PPI, which is the unit expo-print expects. */
  pixels: number;
  /** Roughly how many monospace characters fit on one line. */
  columns: number;
};

const PAPER: Record<ThermalPaper, PaperSpec> = {
  '58mm': { millimetres: 58, pixels: 164, columns: 32 },
  '80mm': { millimetres: 80, pixels: 227, columns: 42 },
};

export const DEFAULT_THERMAL_PAPER: ThermalPaper = '80mm';

export function thermalPaperSpec(paper: ThermalPaper = DEFAULT_THERMAL_PAPER): PaperSpec {
  return PAPER[paper] ?? PAPER[DEFAULT_THERMAL_PAPER];
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function numericAmount(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function money(value: unknown, currency: string): string {
  return `${currency}${numericAmount(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function lineTotal(item: ThermalReceiptItem): number {
  return Math.max(
    0,
    numericAmount(item.quantity) * numericAmount(item.unitPrice) - numericAmount(item.discount),
  );
}

/**
 * A roll has no fixed page length, but expo-print still needs a height.
 * Over-reporting only leaves blank paper, so the estimate errs on the long side.
 */
export function estimateThermalReceiptHeight(input: ThermalReceiptInput): number {
  const items = input.items?.length ?? 0;
  const payments = input.payments?.length ?? 0;
  const extras = [input.cashierName, input.customerName, input.note, input.footer].filter((value) =>
    Boolean(value && String(value).trim()),
  ).length;

  return Math.max(320, 260 + items * 34 + payments * 18 + extras * 16);
}

export function buildThermalReceiptHtml(input: ThermalReceiptInput): string {
  const spec = thermalPaperSpec(input.paper);
  const wide = spec.columns > 36;
  const currency = escapeHtml(input.currency ?? '');
  const items = input.items ?? [];
  const payments = input.payments ?? [];

  const row = (label: string, value: string, emphasis = false) =>
    `<div class="row${emphasis ? ' row--strong' : ''}"><span>${label}</span><span>${value}</span></div>`;

  const itemRows = items.length
    ? items
        .map((item) => {
          const discountRow =
            numericAmount(item.discount) > 0
              ? `<div class="row row--muted"><span>Discount</span><span>-${escapeHtml(money(item.discount, currency))}</span></div>`
              : '';
          return `<div class="item"><div class="item__name">${escapeHtml(item.name || 'Item')}</div><div class="row"><span>${numericAmount(item.quantity)} x ${escapeHtml(money(item.unitPrice, currency))}</span><span>${escapeHtml(money(lineTotal(item), currency))}</span></div>${discountRow}</div>`;
        })
        .join('')
    : '<div class="item"><div class="item__name">No items</div></div>';

  const paymentRows = payments
    .map((payment) =>
      row(escapeHtml(payment.label || 'Payment'), escapeHtml(money(payment.amount, currency))),
    )
    .join('');

  const meta = [
    input.cashierName ? `Cashier: ${escapeHtml(input.cashierName)}` : '',
    input.customerName ? `Customer: ${escapeHtml(input.customerName)}` : '',
  ]
    .filter(Boolean)
    .map((line) => `<div class="meta">${line}</div>`)
    .join('');

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      @page { size: ${spec.millimetres}mm auto; margin: 0; }
      * { box-sizing: border-box; }
      body {
        width: ${spec.millimetres}mm;
        margin: 0;
        padding: 3mm 2mm;
        color: #000;
        background: #fff;
        font-family: "Courier New", Courier, monospace;
        font-size: ${wide ? 12 : 11}px;
        line-height: 1.35;
        -webkit-print-color-adjust: exact;
      }
      .center { text-align: center; }
      .business { font-size: ${wide ? 15 : 13}px; font-weight: 700; }
      .reference { margin-top: 2px; font-weight: 700; }
      .date, .meta, .footer, .row--muted { font-size: ${wide ? 11 : 10}px; }
      .rule { border-top: 1px dashed #000; margin: 6px 0; }
      .row { display: flex; justify-content: space-between; gap: 6px; }
      .row span:last-child { text-align: right; white-space: nowrap; }
      .row--strong { font-size: ${wide ? 14 : 13}px; font-weight: 700; }
      .item { margin-bottom: 4px; }
      .item__name { font-weight: 700; word-break: break-word; }
      .footer { margin-top: 8px; }
    </style>
  </head>
  <body>
    <div class="center">
      <div class="business">${escapeHtml(input.businessName || 'Sales receipt')}</div>
      <div class="reference">${escapeHtml(input.reference)}</div>
      <div class="date">${escapeHtml(input.dateLabel)}</div>
      ${meta}
    </div>
    <div class="rule"></div>
    ${itemRows}
    <div class="rule"></div>
    ${row('Subtotal', escapeHtml(money(input.subtotal, currency)))}
    ${numericAmount(input.discount) > 0 ? row('Discount', `-${escapeHtml(money(input.discount, currency))}`) : ''}
    ${numericAmount(input.tax) > 0 ? row('Tax', escapeHtml(money(input.tax, currency))) : ''}
    ${row('TOTAL', escapeHtml(money(input.total, currency)), true)}
    <div class="rule"></div>
    ${paymentRows}
    ${row('Paid', escapeHtml(money(input.paid, currency)))}
    ${numericAmount(input.change) > 0 ? row('Change', escapeHtml(money(input.change, currency))) : ''}
    ${input.note ? `<div class="rule"></div><div class="footer">${escapeHtml(input.note)}</div>` : ''}
    <div class="center footer">${escapeHtml(input.footer || 'Thank you for your patronage')}</div>
  </body>
</html>`;
}

export async function printThermalReceipt(input: ThermalReceiptInput): Promise<void> {
  const spec = thermalPaperSpec(input.paper);
  await Print.printAsync({
    html: buildThermalReceiptHtml(input),
    width: spec.pixels,
    height: estimateThermalReceiptHeight(input),
  });
}
