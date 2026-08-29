type InvoiceAccessSnapshot = {
  sessionRole?: string | null;
  bootstrapRole?: string | null;
  permissions?: readonly string[] | null;
  pushableTables?: readonly string[] | null;
};

function normalize(value: string | null | undefined): string {
  return String(value ?? '')
    .trim()
    .toLocaleLowerCase();
}

function includesNormalized(
  values: readonly string[] | null | undefined,
  expected: string,
): boolean {
  const normalizedExpected = normalize(expected);
  return values?.some((value) => normalize(value) === normalizedExpected) === true;
}

/**
 * Role names come from both the login session and the later sync bootstrap.
 * Accept either snapshot because the app must remain usable while bootstrap is
 * missing or stale, especially when an owner is creating an offline draft.
 * The server remains the authority when the queued invoice is pushed.
 */
export function hasOwnerRole(
  access: Pick<InvoiceAccessSnapshot, 'sessionRole' | 'bootstrapRole'>,
): boolean {
  return normalize(access.sessionRole) === 'owner' || normalize(access.bootstrapRole) === 'owner';
}

export function canCreateMobileInvoice(access: InvoiceAccessSnapshot): boolean {
  return (
    hasOwnerRole(access) ||
    includesNormalized(access.pushableTables, 'vouchers') ||
    includesNormalized(access.permissions, 'mobile.sync.write.invoices')
  );
}

export function canCreateMobileQuotation(access: InvoiceAccessSnapshot): boolean {
  return (
    hasOwnerRole(access) ||
    includesNormalized(access.pushableTables, 'quotations') ||
    includesNormalized(access.permissions, 'mobile.sync.write.invoices')
  );
}

export function canCreateMobileParty(
  access: InvoiceAccessSnapshot,
  table: 'customers' | 'vendors',
): boolean {
  return (
    hasOwnerRole(access) ||
    includesNormalized(access.pushableTables, table) ||
    includesNormalized(access.permissions, 'mobile.sync.write.crm')
  );
}

export function canPostMobileInvoice(access: InvoiceAccessSnapshot): boolean {
  return hasOwnerRole(access) || includesNormalized(access.permissions, 'accounting.invoices.post');
}

export function canManageMobileInvoicePayments(access: InvoiceAccessSnapshot): boolean {
  return (
    hasOwnerRole(access) || includesNormalized(access.permissions, 'accounting.payments.manage')
  );
}
