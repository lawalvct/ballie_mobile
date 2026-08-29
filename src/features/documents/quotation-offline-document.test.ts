import type { LocalRecord, LocalSyncStatus } from '@/database/repository';
import {
  buildOfflineQuotationDocument,
  renderOfflineQuotationHtml,
  safeQuotationPdfFilename,
} from '@/features/documents/quotation-offline-document';

function record(
  syncStatus: LocalSyncStatus = 'pending',
  data: Record<string, unknown> = {},
): LocalRecord {
  return {
    syncUuid: '35328585-a1a8-4c7f-8a42-2a6c0d166a7c',
    serverId: syncStatus === 'synced' ? '42' : null,
    serverVersion: syncStatus === 'synced' ? 3 : null,
    syncStatus,
    updatedAt: '2026-08-29T08:00:00.000Z',
    data: {
      client_quotation_number: 'MOB-QT-001',
      quotation_date: '2026-08-29',
      expiry_date: '2026-09-28',
      document_title: 'Quotation',
      customer_name: 'ABC Stores',
      customer_sync_uuid: '14220c0d-c6c8-4374-b141-b1428b7b4f2c',
      subject: 'Packaging supply',
      vat_enabled: true,
      items: [
        {
          product_sync_uuid: '10bbfbca-c1b2-4464-bf57-387ee0ea91a3',
          product_name: 'Carton',
          description: 'Heavy-duty carton',
          quantity: 2,
          rate: 1000,
        },
      ],
      subtotal: 2000,
      tax_amount: 150,
      total_amount: 2150,
      ...data,
    },
  };
}

const options = {
  companyName: 'Sure Packaging Industries Limited',
  currencySymbol: '\u20A6',
};

describe('offline quotation document', () => {
  it('builds and marks a queued quotation as provisional', () => {
    const document = buildOfflineQuotationDocument({ record: record(), ...options });

    expect(document).toMatchObject({
      number: 'MOB-QT-001',
      documentTitle: 'Quotation',
      partyName: 'ABC Stores',
      subtotal: 2000,
      vatAmount: 150,
      total: 2150,
      valid: true,
      hasTotalMismatch: false,
    });
    expect(safeQuotationPdfFilename(document)).toBe('ballie-Quotation-MOB-QT-001-provisional.pdf');
    expect(renderOfflineQuotationHtml(document)).toContain('PROVISIONAL DRAFT');
  });

  it('formats a synced server number and hydrates a vendor party', () => {
    const vendor: LocalRecord = {
      syncUuid: 'd1279baa-13af-44d2-b447-7770de9f4d82',
      serverId: '8',
      serverVersion: 1,
      syncStatus: 'synced',
      updatedAt: null,
      data: {
        id: 8,
        company_name: 'Supply Partners Ltd',
        email: 'vendor@example.test',
        phone: '08010000000',
      },
    };
    const document = buildOfflineQuotationDocument({
      record: record('synced', {
        quotation_number: 42,
        client_quotation_number: null,
        customer_name: null,
        customer_sync_uuid: null,
        vendor_id: 8,
        vendor_name: null,
        party_type: 'vendor',
      }),
      vendors: [vendor],
      ...options,
    });

    expect(document).toMatchObject({
      number: 'QT-0042',
      partyLabel: 'Prepared for vendor',
      partyName: 'Supply Partners Ltd',
      partyEmail: 'vendor@example.test',
    });
    expect(renderOfflineQuotationHtml(document)).not.toContain('PROVISIONAL DRAFT');
  });

  it('loads separate quotation items and hydrates product names', () => {
    const quotation = record('synced', { items: undefined });
    const item: LocalRecord = {
      syncUuid: '1bea32ab-46ea-438c-908b-414a77b3f929',
      serverId: '91',
      serverVersion: 1,
      syncStatus: 'synced',
      updatedAt: null,
      data: {
        quotation_id: 42,
        product_id: 12,
        quantity: 2,
        rate: 1000,
        sort_order: 0,
      },
    };
    const product: LocalRecord = {
      syncUuid: '4b961d43-c9b4-49ee-a68d-43e298d727c6',
      serverId: '12',
      serverVersion: 1,
      syncStatus: 'synced',
      updatedAt: null,
      data: { id: 12, name: 'Hydrated carton' },
    };

    const document = buildOfflineQuotationDocument({
      record: quotation,
      quotationItems: [item],
      products: [product],
      ...options,
    });

    expect(document.lines).toEqual([
      {
        name: 'Hydrated carton',
        description: '',
        quantity: 2,
        rate: 1000,
        total: 2000,
      },
    ]);
    expect(document.valid).toBe(true);
  });

  it('blocks export when cached items and the saved total disagree', () => {
    const document = buildOfflineQuotationDocument({
      record: record('synced', { total_amount: 9999 }),
      ...options,
    });

    expect(document.hasTotalMismatch).toBe(true);
    expect(document.valid).toBe(false);
    expect(() => renderOfflineQuotationHtml(document)).toThrow(
      'cached quotation total does not match',
    );
  });

  it('escapes user content and rejects unsafe logo URLs', () => {
    const document = buildOfflineQuotationDocument({
      record: record('pending', {
        customer_name: '<script>alert(1)</script>',
        notes: '<img src=x onerror=alert(1)>',
      }),
      companyLogoDataUri: 'https://evil.example/logo.svg',
      ...options,
    });
    const html = renderOfflineQuotationHtml(document);

    expect(document.companyLogoDataUri).toBeNull();
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});
