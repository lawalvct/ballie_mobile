export type ProductType = 'item' | 'service';

export type ProductFormValues = {
  type: ProductType;
  name: string;
  sku: string;
  categoryId: string;
  brand: string;
  description: string;
  purchaseRate: string;
  salesRate: string;
  mrp: string;
  primaryUnitId: string;
  hsnCode: string;
  barcode: string;
  taxRate: string;
  taxInclusive: boolean;
  slug: string;
  shortDescription: string;
  longDescription: string;
  isVisibleOnline: boolean;
  isFeatured: boolean;
  isActive: boolean;
  isSaleable: boolean;
  isPurchasable: boolean;
};

export type ProductFormErrors = Partial<Record<keyof ProductFormValues, string>>;

function text(value: unknown): string {
  return value == null ? '' : String(value);
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  if (value == null || value === '') return fallback;
  if (typeof value === 'string') {
    const normalized = value.trim().toLocaleLowerCase();
    if (['0', 'false', 'no', 'inactive', 'disabled'].includes(normalized)) return false;
    if (['1', 'true', 'yes', 'active', 'enabled'].includes(normalized)) return true;
  }
  return Boolean(value);
}

function optionalText(value: string): string | null {
  return value.trim() || null;
}

function optionalId(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function money(value: string): number {
  const parsed = Number(value.replaceAll(',', ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function productFormValuesFromRecord(data: Record<string, unknown> = {}): ProductFormValues {
  return {
    type: String(data.type ?? '').toLocaleLowerCase() === 'service' ? 'service' : 'item',
    name: text(data.name),
    sku: text(data.sku),
    categoryId: text(data.category_id),
    brand: text(data.brand),
    description: text(data.description),
    purchaseRate: text(data.purchase_rate ?? '0'),
    salesRate: text(data.sales_rate ?? data.selling_price ?? '0'),
    mrp: text(data.mrp),
    primaryUnitId: text(data.primary_unit_id),
    hsnCode: text(data.hsn_code),
    barcode: text(data.barcode),
    taxRate: text(data.tax_rate),
    taxInclusive: booleanValue(data.tax_inclusive, false),
    slug: text(data.slug),
    shortDescription: text(data.short_description),
    longDescription: text(data.long_description),
    isVisibleOnline: booleanValue(data.is_visible_online, false),
    isFeatured: booleanValue(data.is_featured, false),
    isActive: booleanValue(data.is_active, true),
    isSaleable: booleanValue(data.is_saleable, true),
    isPurchasable: booleanValue(data.is_purchasable, true),
  };
}

export function validateProductForm(values: ProductFormValues): ProductFormErrors {
  const errors: ProductFormErrors = {};
  if (!values.name.trim()) errors.name = 'Product name is required.';

  const rates: ['purchaseRate' | 'salesRate' | 'mrp', string][] = [
    ['purchaseRate', 'Purchase rate'],
    ['salesRate', values.type === 'service' ? 'Service rate' : 'Sales rate'],
    ['mrp', 'MRP'],
  ];
  rates.forEach(([key, label]) => {
    const raw = values[key].trim();
    if (key !== 'mrp' && !raw) {
      errors[key] = `${label} is required.`;
      return;
    }
    if (raw && (!Number.isFinite(Number(raw.replaceAll(',', ''))) || money(raw) < 0)) {
      errors[key] = `${label} cannot be negative.`;
    }
  });

  if (values.taxRate.trim()) {
    const taxRate = money(values.taxRate);
    if (!Number.isFinite(Number(values.taxRate.replaceAll(',', ''))) || taxRate < 0 || taxRate > 100) {
      errors.taxRate = 'Tax rate must be between 0 and 100.';
    }
  }
  if (values.slug.trim() && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(values.slug.trim())) {
    errors.slug = 'Use only letters, numbers, and single hyphens.';
  }
  if (values.slug.trim().length > 255) errors.slug = 'Slug cannot exceed 255 characters.';
  if (values.shortDescription.length > 500) {
    errors.shortDescription = 'Short description cannot exceed 500 characters.';
  }

  return errors;
}

export function buildProductPayload(
  values: ProductFormValues,
  existingMaintainStock?: unknown,
): Record<string, unknown> {
  const maintainStock =
    values.type === 'service' ? false : booleanValue(existingMaintainStock, true);

  return {
    type: values.type,
    name: values.name.trim(),
    sku: optionalText(values.sku),
    category_id: optionalId(values.categoryId),
    brand: optionalText(values.brand),
    description: optionalText(values.description),
    purchase_rate: money(values.purchaseRate),
    sales_rate: money(values.salesRate),
    mrp: values.mrp.trim() ? money(values.mrp) : null,
    primary_unit_id: optionalId(values.primaryUnitId),
    hsn_code: optionalText(values.hsnCode),
    barcode: optionalText(values.barcode),
    // products.tax_rate is non-nullable on the server. An empty optional
    // field means "no tax", so send the database-safe value explicitly.
    tax_rate: values.taxRate.trim() ? money(values.taxRate) : 0,
    tax_inclusive: values.taxInclusive,
    slug: optionalText(values.slug)?.toLocaleLowerCase() ?? null,
    short_description: optionalText(values.shortDescription),
    long_description: optionalText(values.longDescription),
    is_visible_online: values.isVisibleOnline,
    is_featured: values.isFeatured,
    maintain_stock: maintainStock,
    is_active: values.isActive,
    is_saleable: values.isSaleable,
    is_purchasable: values.isPurchasable,
  };
}

export function generatedProductSku(name: string, now = Date.now()): string {
  const prefix =
    name
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 10)
      .toLocaleUpperCase() || 'PRODUCT';
  return `${prefix}-${String(now).slice(-6)}`;
}
