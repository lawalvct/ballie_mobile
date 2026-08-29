import {
  buildThermalReceiptHtml,
  estimateThermalReceiptHeight,
  thermalPaperSpec,
  type ThermalReceiptInput,
} from '@/features/pos/pos-receipt-print';

const receipt = (overrides: Partial<ThermalReceiptInput> = {}): ThermalReceiptInput => ({
  businessName: 'Ballie Stores',
  reference: 'POS-9F2C',
  dateLabel: '12 Aug 2026, 10:15',
  currency: 'NGN ',
  cashierName: 'Ada',
  items: [{ name: 'Rice 5kg', quantity: 2, unitPrice: 7500, discount: 500 }],
  payments: [{ label: 'Cash', amount: 15000 }],
  subtotal: 15000,
  discount: 500,
  tax: 0,
  total: 14500,
  paid: 15000,
  change: 500,
  ...overrides,
});

describe('POS thermal receipt', () => {
  it('sizes the page for the selected roll', () => {
    expect(thermalPaperSpec('58mm').millimetres).toBe(58);
    expect(thermalPaperSpec('80mm').pixels).toBe(227);
    expect(buildThermalReceiptHtml(receipt({ paper: '58mm' }))).toContain('size: 58mm auto');
    expect(buildThermalReceiptHtml(receipt({ paper: '80mm' }))).toContain('size: 80mm auto');
  });

  it('prints the sale lines, totals, and payments', () => {
    const html = buildThermalReceiptHtml(receipt());
    expect(html).toContain('Ballie Stores');
    expect(html).toContain('POS-9F2C');
    expect(html).toContain('Rice 5kg');
    expect(html).toContain('2 x NGN 7,500.00');
    expect(html).toContain('NGN 14,500.00');
    expect(html).toContain('Cash');
    expect(html).toContain('Cashier: Ada');
  });

  it('hides zero discount, tax, and change rows', () => {
    const html = buildThermalReceiptHtml(
      receipt({ discount: 0, tax: 0, change: 0, items: [], payments: [] }),
    );
    expect(html).not.toContain('>Discount<');
    expect(html).not.toContain('>Tax<');
    expect(html).not.toContain('>Change<');
    expect(html).toContain('No items');
  });

  it('escapes product and business names', () => {
    const html = buildThermalReceiptHtml(
      receipt({
        businessName: 'Bee & Sons',
        items: [{ name: '<script>alert(1)</script>', quantity: 1, unitPrice: 100 }],
      }),
    );
    expect(html).toContain('Bee &amp; Sons');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('grows the roll estimate with the receipt length', () => {
    const short = estimateThermalReceiptHeight(receipt());
    const long = estimateThermalReceiptHeight(
      receipt({
        items: Array.from({ length: 20 }, (_, index) => ({
          name: `Item ${index}`,
          quantity: 1,
          unitPrice: 100,
        })),
      }),
    );
    expect(short).toBeGreaterThanOrEqual(320);
    expect(long).toBeGreaterThan(short);
  });
});
