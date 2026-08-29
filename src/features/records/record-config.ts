export type RecordKind = 'customers' | 'vendors' | 'products' | 'units' | 'product_categories';

export type RecordField = {
  key: string;
  label: string;
  required?: boolean;
  keyboard?: 'default' | 'email-address' | 'phone-pad' | 'decimal-pad';
  monetary?: boolean;
  multiline?: boolean;
  placeholder?: string;
};

export type RecordConfig = {
  table: RecordKind;
  title: string;
  singular: string;
  module: 'crm' | 'inventory';
  fields: RecordField[];
};

export const recordConfigs: Record<RecordKind, RecordConfig> = {
  customers: {
    table: 'customers',
    title: 'Customers',
    singular: 'customer',
    module: 'crm',
    fields: [
      { key: 'first_name', label: 'First name', required: true },
      { key: 'last_name', label: 'Last name' },
      { key: 'company_name', label: 'Company name' },
      { key: 'email', label: 'Email', keyboard: 'email-address' },
      { key: 'phone', label: 'Phone', keyboard: 'phone-pad' },
      { key: 'address_line1', label: 'Address' },
      { key: 'city', label: 'City' },
      { key: 'notes', label: 'Notes', multiline: true },
    ],
  },
  vendors: {
    table: 'vendors',
    title: 'Vendors',
    singular: 'vendor',
    module: 'crm',
    fields: [
      { key: 'first_name', label: 'First name', required: true },
      { key: 'last_name', label: 'Last name' },
      { key: 'company_name', label: 'Company name' },
      { key: 'email', label: 'Email', keyboard: 'email-address' },
      { key: 'phone', label: 'Phone', keyboard: 'phone-pad' },
      { key: 'address_line1', label: 'Address' },
      { key: 'city', label: 'City' },
      { key: 'notes', label: 'Notes', multiline: true },
    ],
  },
  products: {
    table: 'products',
    title: 'Products & services',
    singular: 'product',
    module: 'inventory',
    fields: [
      { key: 'name', label: 'Name', required: true },
      { key: 'sku', label: 'SKU' },
      { key: 'barcode', label: 'Barcode' },
      { key: 'sales_rate', label: 'Selling price', keyboard: 'decimal-pad', monetary: true },
      { key: 'purchase_rate', label: 'Purchase price', keyboard: 'decimal-pad', monetary: true },
      { key: 'description', label: 'Description', multiline: true },
    ],
  },
  units: {
    table: 'units',
    title: 'Units',
    singular: 'unit',
    module: 'inventory',
    fields: [
      { key: 'name', label: 'Unit name', required: true },
      { key: 'symbol', label: 'Symbol', required: true },
      { key: 'description', label: 'Description', multiline: true },
    ],
  },
  product_categories: {
    table: 'product_categories',
    title: 'Categories',
    singular: 'category',
    module: 'inventory',
    fields: [
      { key: 'name', label: 'Category name', required: true },
      { key: 'description', label: 'Description', multiline: true },
    ],
  },
};

export function isRecordKind(value: string): value is RecordKind {
  return value in recordConfigs;
}

export function recordName(kind: RecordKind, data: Record<string, unknown>): string {
  if (kind === 'customers' || kind === 'vendors') {
    const person = [data.first_name, data.last_name].filter(Boolean).join(' ');
    return String(data.company_name || person || 'Unnamed');
  }
  return String(data.name || 'Unnamed');
}
