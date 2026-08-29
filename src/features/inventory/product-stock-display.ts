export type ProductStockTone = 'positive' | 'warning' | 'danger' | 'muted' | 'service';

export type ProductStockDisplay = {
  label: string;
  tone: ProductStockTone;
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

function numberValue(value: unknown): number | null {
  if (value == null || String(value).trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatStockQuantity(value: number): string {
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
}

export function productStockDisplay(data: Record<string, unknown>): ProductStockDisplay {
  if (String(data.type ?? 'item').trim().toLocaleLowerCase() === 'service') {
    return { label: 'Service', tone: 'service' };
  }

  if (!booleanValue(data.maintain_stock, true)) {
    return { label: 'Stock not tracked', tone: 'muted' };
  }

  const quantity = numberValue(data.current_stock ?? data.stock_quantity ?? data.quantity) ?? 0;
  const reorderLevel = numberValue(data.reorder_level ?? data.minimum_stock_level);
  const label = `${formatStockQuantity(quantity)} in stock`;

  if (quantity <= 0) return { label, tone: 'danger' };
  if (reorderLevel != null && quantity <= reorderLevel) {
    return { label, tone: 'warning' };
  }
  return { label, tone: 'positive' };
}
