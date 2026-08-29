import type { ReportRequestParams } from '@/api/reports';

export const INVENTORY_REPORT_KEYS = {
  stockSummary: 'reports.inventory.stock_summary',
  lowStock: 'reports.inventory.low_stock',
  stockValuation: 'reports.inventory.stock_valuation',
  stockMovement: 'reports.inventory.stock_movement',
  binCard: 'reports.inventory.bin_card',
} as const;

export type InventoryReportKey = (typeof INVENTORY_REPORT_KEYS)[keyof typeof INVENTORY_REPORT_KEYS];

export type InventoryReportFilters = {
  asOfDate: string;
  fromDate: string;
  toDate: string;
  search: string;
  categoryId: string;
  productId: string;
  stockStatus: 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';
  alertType: 'all' | 'critical' | 'low' | 'out_of_stock';
  valuationMethod: 'weighted_average' | 'fifo';
  groupBy: 'product' | 'category';
  movementType: 'all' | 'in' | 'out';
};

export type InventoryReportPagination = {
  currentPage: number;
  lastPage: number;
  from: number;
  to: number;
  total: number;
};

export type InventoryReportOption = { id: string; name: string };

export type InventoryReportData = {
  root: Record<string, unknown>;
  summary: Record<string, unknown>;
  records: Record<string, unknown>[];
  topValueProducts: Record<string, unknown>[];
  categories: InventoryReportOption[];
  products: InventoryReportOption[];
  pagination: InventoryReportPagination;
};

function localIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isInventoryReportKey(key: string): key is InventoryReportKey {
  return Object.values(INVENTORY_REPORT_KEYS).includes(key as InventoryReportKey);
}

export function inventoryBinCardHref(productId: string): string {
  return `/inventory/reports/${encodeURIComponent(INVENTORY_REPORT_KEYS.binCard)}?productId=${encodeURIComponent(productId)}`;
}

export function defaultInventoryReportFilters(now = new Date()): InventoryReportFilters {
  return {
    asOfDate: localIsoDate(now),
    fromDate: localIsoDate(new Date(now.getFullYear(), now.getMonth(), 1)),
    toDate: localIsoDate(now),
    search: '',
    categoryId: '',
    productId: '',
    stockStatus: 'all',
    alertType: 'all',
    valuationMethod: 'weighted_average',
    groupBy: 'product',
    movementType: 'all',
  };
}

export function inventoryReportDateMode(key: string): 'as-of' | 'range' {
  return key === INVENTORY_REPORT_KEYS.stockMovement || key === INVENTORY_REPORT_KEYS.binCard
    ? 'range'
    : 'as-of';
}

export function inventoryReportQuery(
  key: string,
  filters: InventoryReportFilters,
  page = 1,
): ReportRequestParams {
  const common = { page, per_page: 20 };
  if (key === INVENTORY_REPORT_KEYS.stockSummary) {
    return {
      ...common,
      as_of_date: filters.asOfDate,
      category_id: filters.categoryId || undefined,
      stock_status: filters.stockStatus,
      search: filters.search.trim() || undefined,
    };
  }
  if (key === INVENTORY_REPORT_KEYS.lowStock) {
    return {
      ...common,
      as_of_date: filters.asOfDate,
      category_id: filters.categoryId || undefined,
      alert_type: filters.alertType,
      search: filters.search.trim() || undefined,
    };
  }
  if (key === INVENTORY_REPORT_KEYS.stockValuation) {
    return {
      ...common,
      as_of_date: filters.asOfDate,
      category_id: filters.categoryId || undefined,
      valuation_method: filters.valuationMethod,
      group_by: filters.groupBy,
      search: filters.search.trim() || undefined,
    };
  }
  if (key === INVENTORY_REPORT_KEYS.stockMovement) {
    return {
      ...common,
      from_date: filters.fromDate,
      to_date: filters.toDate,
      product_id: filters.productId || undefined,
      category_id: filters.categoryId || undefined,
      movement_type: filters.movementType === 'all' ? undefined : filters.movementType,
    };
  }
  return {
    ...common,
    from_date: filters.fromDate,
    to_date: filters.toDate,
    product_id: filters.productId || undefined,
  };
}

export function validateInventoryReportFilters(
  key: string,
  filters: InventoryReportFilters,
): string | null {
  const isoDate = /^\d{4}-\d{2}-\d{2}$/;
  if (inventoryReportDateMode(key) === 'as-of') {
    return isoDate.test(filters.asOfDate) ? null : 'Choose a valid report date.';
  }
  if (!isoDate.test(filters.fromDate) || !isoDate.test(filters.toDate)) {
    return 'Choose a valid start and end date.';
  }
  if (filters.fromDate > filters.toDate) return 'The start date must not be after the end date.';
  return null;
}

export function inventoryReportSnapshotKey(key: string, query: ReportRequestParams): string {
  const fingerprint = Object.entries(query)
    .filter(([, value]) => value !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, value]) => `${name}=${String(value)}`)
    .join('&');
  return `report.${key}.${fingerprint}`;
}

export function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function textValue(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return fallback;
}

export function numberValue(value: unknown): number {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function optionList(value: unknown): InventoryReportOption[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(asObject)
    .map((item) => ({ id: textValue(item.id), name: textValue(item.name, 'Unnamed') }))
    .filter((item) => item.id);
}

export function normalizeInventoryReportData(value: unknown): InventoryReportData {
  const root = asObject(value);
  const recordsContainer = asObject(root.records);
  const recordsSource = Array.isArray(root.records) ? root.records : recordsContainer.data;
  const records = Array.isArray(recordsSource) ? recordsSource.map(asObject) : [];
  const currentPage = Math.max(1, numberValue(recordsContainer.current_page) || 1);
  const total = Math.max(records.length, numberValue(recordsContainer.total));
  const lastPage = Math.max(1, numberValue(recordsContainer.last_page) || 1);
  const from = records.length
    ? numberValue(recordsContainer.from) || (currentPage - 1) * 20 + 1
    : 0;
  const to = records.length ? numberValue(recordsContainer.to) || from + records.length - 1 : 0;

  return {
    root,
    summary: asObject(root.summary),
    records,
    topValueProducts: Array.isArray(root.top_value_products)
      ? root.top_value_products.map(asObject)
      : [],
    categories: optionList(root.categories),
    products: optionList(root.products),
    pagination: { currentPage, lastPage, from, to, total },
  };
}
