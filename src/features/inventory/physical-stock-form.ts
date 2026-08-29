import { formatStockQuantity } from '@/features/inventory/product-stock-display';

export type PhysicalStockLine = {
  productSyncUuid: string;
  name: string;
  bookQuantity: number;
  physicalQuantity: string;
  batchNumber: string;
  expiryDate: string;
  remarks: string;
};

export type PhysicalStockPayload = {
  voucher_date: string;
  reference_number: string | null;
  remarks: string | null;
  stock_location_sync_uuid: string | null;
  client_count_number: string;
  status: 'draft' | 'pending';
  submit_for_approval: boolean;
  items: {
    product_sync_uuid: string;
    name: string;
    observed_book_quantity?: number;
    physical_quantity: number;
    batch_number: string | null;
    expiry_date: string | null;
    remarks: string | null;
  }[];
};

function booleanValue(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const normalized = value.trim().toLocaleLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  }
  return fallback;
}

export function quantityFromInput(value: string): number | null {
  if (!value.trim()) return null;
  const number = Number(value.replaceAll(',', ''));
  return Number.isFinite(number) ? number : null;
}

export function isCountableProduct(data: Record<string, unknown>): boolean {
  const type = String(data.type ?? 'item')
    .trim()
    .toLocaleLowerCase();
  const active = booleanValue(data.is_active, true);
  return type !== 'service' && active && booleanValue(data.maintain_stock, true);
}

export function physicalStockDifference(line: PhysicalStockLine): number | null {
  const physical = quantityFromInput(line.physicalQuantity);
  return physical == null ? null : physical - line.bookQuantity;
}

export function physicalStockDifferenceLabel(line: PhysicalStockLine): string {
  const difference = physicalStockDifference(line);
  if (difference == null) return 'Enter counted quantity';
  if (Math.abs(difference) < 0.0001) return 'Matches book quantity';
  const quantity = formatStockQuantity(Math.abs(difference));
  return difference > 0 ? `+${quantity} surplus` : `-${quantity} shortage`;
}

export function validatePhysicalStockForm(input: {
  date: string;
  lines: PhysicalStockLine[];
}): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return 'Choose a valid count date.';
  if (!input.lines.length) return 'Add at least one product to this count.';

  const seen = new Set<string>();
  for (const line of input.lines) {
    if (!line.productSyncUuid || seen.has(line.productSyncUuid)) {
      return 'Each product can appear only once in a physical count.';
    }
    seen.add(line.productSyncUuid);
    const physical = quantityFromInput(line.physicalQuantity);
    if (physical == null || physical < 0) {
      return `Enter a physical quantity of zero or more for ${line.name}.`;
    }
    if (line.expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(line.expiryDate)) {
      return `Choose a valid expiry date for ${line.name}.`;
    }
  }
  return null;
}

export function buildPhysicalStockPayload(input: {
  date: string;
  reference: string;
  remarks: string;
  locationSyncUuid: string;
  clientCountNumber?: unknown;
  submitForApproval?: boolean;
  lines: PhysicalStockLine[];
}): PhysicalStockPayload {
  return {
    voucher_date: input.date,
    reference_number: input.reference.trim() || null,
    remarks: input.remarks.trim() || null,
    stock_location_sync_uuid: input.locationSyncUuid || null,
    client_count_number: String(
      input.clientCountNumber ?? `COUNT-${Date.now().toString(36).toLocaleUpperCase()}`,
    ),
    status: input.submitForApproval ? 'pending' : 'draft',
    submit_for_approval: input.submitForApproval === true,
    items: input.lines.map((line) => ({
      product_sync_uuid: line.productSyncUuid,
      name: line.name,
      ...(line.bookQuantity >= 0 ? { observed_book_quantity: line.bookQuantity } : {}),
      physical_quantity: quantityFromInput(line.physicalQuantity) ?? 0,
      batch_number: line.batchNumber.trim() || null,
      expiry_date: line.expiryDate || null,
      remarks: line.remarks.trim() || null,
    })),
  };
}
