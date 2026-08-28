import { canCreateMobileInvoice, hasOwnerRole } from '@/features/documents/invoice-permissions';

export type HomeAccessSnapshot = {
  sessionRole?: string | null;
  bootstrapRole?: string | null;
  permissions?: readonly string[] | null;
  pushableTables?: readonly string[] | null;
};

export type HomeQuickActionKey = 'sale' | 'receipt' | 'payment';

type ProductRecord = {
  data: Record<string, unknown>;
};

export type HomeInvoiceDraftDetails = {
  partyName: string;
  voucherTypeName: string;
  savedLabel: string;
};

function normalizedSet(values: readonly string[] | null | undefined): Set<string> {
  return new Set(values?.map((value) => value.trim().toLocaleLowerCase()) ?? []);
}

export function homeQuickActionKeys(access: HomeAccessSnapshot): HomeQuickActionKey[] {
  const actions: HomeQuickActionKey[] = [];
  const permissions = normalizedSet(access.permissions);
  const canManageVouchers =
    hasOwnerRole(access) ||
    permissions.has('accounting.vouchers.manage') ||
    permissions.has('accounting.payments.manage');

  if (canCreateMobileInvoice(access)) actions.push('sale');
  if (canManageVouchers) actions.push('receipt', 'payment');

  return actions;
}

export function countLowStockProducts(records: readonly ProductRecord[]): number {
  return records.filter((record) => {
    if (record.data.maintain_stock === false) return false;

    const currentStock = Number(record.data.current_stock);
    const threshold = Number(record.data.reorder_level ?? record.data.minimum_stock_level);

    return Number.isFinite(currentStock) && Number.isFinite(threshold) && currentStock <= threshold;
  }).length;
}

function savedLabel(updatedAt: string, now: Date): string {
  const updated = new Date(updatedAt);
  const elapsedMs = now.getTime() - updated.getTime();

  if (Number.isNaN(updated.getTime()) || elapsedMs < 0) return 'Saved locally';

  const elapsedMinutes = Math.floor(elapsedMs / 60_000);
  if (elapsedMinutes < 1) return 'Saved just now';
  if (elapsedMinutes < 60) return `Saved ${elapsedMinutes}m ago`;

  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `Saved ${elapsedHours}h ago`;

  return `Saved ${updated.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(updated.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' as const }),
  })}`;
}

export function homeInvoiceDraftDetails(
  payload: Record<string, unknown>,
  updatedAt: string,
  now = new Date(),
): HomeInvoiceDraftDetails {
  return {
    partyName: String(payload.partyName ?? '').trim() || 'Untitled invoice',
    voucherTypeName: String(payload.voucherTypeName ?? '').trim() || 'Invoice',
    savedLabel: savedLabel(updatedAt, now),
  };
}
