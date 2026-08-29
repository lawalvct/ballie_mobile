type ProductRecord = {
  data: Record<string, unknown>;
};

export type InventoryOverview = {
  totalProducts: number;
  lowStockProducts: number;
  outOfStockProducts: number;
  estimatedStockValue: number;
};

function numberValue(value: unknown): number | null {
  const parsed = Number(typeof value === 'string' ? value.replaceAll(',', '').trim() : value);
  return Number.isFinite(parsed) ? parsed : null;
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;

  const normalized = String(value).trim().toLocaleLowerCase();
  if (['0', 'false', 'no', 'inactive', 'disabled'].includes(normalized)) return false;
  if (['1', 'true', 'yes', 'active', 'enabled'].includes(normalized)) return true;
  return fallback;
}

export function buildInventoryOverview(records: readonly ProductRecord[]): InventoryOverview {
  let lowStockProducts = 0;
  let outOfStockProducts = 0;
  let estimatedStockValue = 0;

  for (const record of records) {
    const data = record.data;
    const active = booleanValue(data.is_active ?? data.status, true);
    const maintainsStock = booleanValue(data.maintain_stock, true);
    if (!maintainsStock) continue;

    const quantity = numberValue(data.current_stock ?? data.stock_quantity ?? data.quantity);
    const reorderLevel = numberValue(data.reorder_level ?? data.minimum_stock_level);
    const purchaseRate =
      numberValue(data.purchase_rate ?? data.cost_price ?? data.average_cost) ?? 0;

    if (quantity != null) {
      estimatedStockValue += Math.max(0, quantity) * Math.max(0, purchaseRate);

      if (active && quantity <= 0) outOfStockProducts += 1;
      else if (active && reorderLevel != null && quantity <= reorderLevel) lowStockProducts += 1;
    }
  }

  return {
    totalProducts: records.length,
    lowStockProducts,
    outOfStockProducts,
    estimatedStockValue,
  };
}
