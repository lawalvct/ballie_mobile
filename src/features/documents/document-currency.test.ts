import { roundCurrency, savedDocumentCurrency } from './document-currency';
import { calculateInvoiceTotals } from './invoice-draft';
import { buildOfflineInvoiceDocument } from './invoice-offline-document';

test('whole-yen invoice lines round after quantity multiplication', () => {
  const total = calculateInvoiceTotals(
    [
      {
        productSyncUuid: 'p',
        name: 'Goods',
        description: 'Goods',
        quantity: '2',
        rate: '100.555',
        discount: '0',
        vatRate: '0',
      },
    ],
    [],
    { enabled: false, appliesTo: 'items_only', currencyCode: 'JPY' },
  );
  expect(total.grandTotal).toBe(201);
  expect(total.lines[0].rate).toBe(100.555);
  expect(roundCurrency(-123.5, 'JPY')).toBe(-124);
});

test('saved document currency takes precedence over a changed company setting', () => {
  expect(
    savedDocumentCurrency({ currency_snapshot: { transaction_currency_code: 'USD' } }, 'NGN'),
  ).toBe('USD');
  const document = buildOfflineInvoiceDocument(
    {
      kind: 'record',
      record: {
        syncUuid: 'd',
        syncStatus: 'synced',
        updatedAt: '2026-10-08',
        data: {
          transaction_currency_code: 'USD',
          transaction_total_amount: 100,
          total_amount: 150000,
          source_invoice_snapshot: {
            version: 1,
            items: [
              {
                name: 'Goods',
                description: 'Goods',
                quantity: 1,
                rate: 100,
                amount: 100,
                gross_amount: 100,
                total: 100,
              },
            ],
            totals: {
              gross_items: 100,
              discount: 0,
              items_subtotal: 100,
              vat: 0,
              additional_ledger: 0,
              grand_total: 100,
            },
            party: { name: 'Customer' },
          },
          invoice_snapshot: { version: 1, items: [], totals: { grand_total: 150000 } },
          status: 'posted',
        },
      },
    },
    { companyName: 'Ballie', currencySymbol: '₦' },
  );
  expect(document.currencySymbol).toBe('USD ');
  expect(document.totals.grandTotal).toBe(100);
});
