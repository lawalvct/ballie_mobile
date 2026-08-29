import {
  canCreateMobileParty,
  canCreateMobileInvoice,
  canCreateMobileQuotation,
  canManageMobileInvoicePayments,
  canPostMobileInvoice,
  hasOwnerRole,
} from '@/features/documents/invoice-permissions';

describe('mobile invoice access', () => {
  it.each(['owner', 'Owner', ' OWNER '])('normalizes the %s owner role', (role) => {
    expect(hasOwnerRole({ sessionRole: role })).toBe(true);
  });

  it('uses the login role while bootstrap is missing or stale', () => {
    expect(
      canCreateMobileInvoice({
        sessionRole: 'Owner',
        bootstrapRole: undefined,
        permissions: [],
        pushableTables: [],
      }),
    ).toBe(true);
  });

  it('uses the bootstrap owner role when the login payload has no role', () => {
    expect(canCreateMobileInvoice({ bootstrapRole: 'OWNER' })).toBe(true);
  });

  it('allows the explicit sync capability or invoice-write permission', () => {
    expect(canCreateMobileInvoice({ pushableTables: ['customers', 'vouchers'] })).toBe(true);
    expect(canCreateMobileInvoice({ permissions: [' MOBILE.SYNC.WRITE.INVOICES '] })).toBe(true);
  });

  it('allows quotation drafts only through quotation or invoice-write access', () => {
    expect(canCreateMobileQuotation({ pushableTables: ['quotations'] })).toBe(true);
    expect(canCreateMobileQuotation({ permissions: ['mobile.sync.write.invoices'] })).toBe(true);
    expect(canCreateMobileQuotation({ pushableTables: ['vouchers'] })).toBe(false);
  });

  it('does not treat an unrelated role or permission as invoice-create access', () => {
    expect(
      canCreateMobileInvoice({
        sessionRole: 'accountant',
        permissions: ['accounting.view'],
        pushableTables: ['customers'],
      }),
    ).toBe(false);
  });

  it('allows an owner to create customers and vendors without a bootstrap table list', () => {
    const access = { sessionRole: ' OWNER ', pushableTables: [] };
    expect(canCreateMobileParty(access, 'customers')).toBe(true);
    expect(canCreateMobileParty(access, 'vendors')).toBe(true);
  });

  it('allows party creation for the matching normalized pushable table', () => {
    const access = { sessionRole: 'accountant', pushableTables: [' CUSTOMERS '] };
    expect(canCreateMobileParty(access, 'customers')).toBe(true);
    expect(canCreateMobileParty(access, 'vendors')).toBe(false);
  });

  it('allows customer and vendor creation with the CRM sync permission', () => {
    const access = {
      sessionRole: 'accountant',
      permissions: [' MOBILE.SYNC.WRITE.CRM '],
      pushableTables: [],
    };
    expect(canCreateMobileParty(access, 'customers')).toBe(true);
    expect(canCreateMobileParty(access, 'vendors')).toBe(true);
  });

  it('rejects party creation without owner, matching table, or CRM permission', () => {
    expect(
      canCreateMobileParty(
        {
          sessionRole: 'accountant',
          permissions: ['accounting.view'],
          pushableTables: ['vouchers'],
        },
        'customers',
      ),
    ).toBe(false);
  });

  it('gives a normalized owner post and payment access', () => {
    const access = { sessionRole: ' OWNER ' };
    expect(canPostMobileInvoice(access)).toBe(true);
    expect(canManageMobileInvoicePayments(access)).toBe(true);
  });

  it('honours explicit post and payment permissions for non-owners', () => {
    const access = {
      sessionRole: 'accountant',
      permissions: ['accounting.invoices.post', 'accounting.payments.manage'],
    };
    expect(canPostMobileInvoice(access)).toBe(true);
    expect(canManageMobileInvoicePayments(access)).toBe(true);
  });
});
