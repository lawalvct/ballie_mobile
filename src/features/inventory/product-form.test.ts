import {
  buildProductPayload,
  generatedProductSku,
  productFormValuesFromRecord,
  validateProductForm,
} from '@/features/inventory/product-form';

describe('inventory product form', () => {
  it('loads saved options without re-enabling an inactive product', () => {
    const values = productFormValuesFromRecord({
      type: 'service',
      name: 'Consulting',
      sales_rate: '25,000',
      is_active: false,
      is_saleable: true,
      is_purchasable: 0,
    });

    expect(values).toMatchObject({
      type: 'service',
      name: 'Consulting',
      salesRate: '25,000',
      isActive: false,
      isSaleable: true,
      isPurchasable: false,
    });
  });

  it('builds the documented catalogue and pricing payload', () => {
    const values = productFormValuesFromRecord();
    Object.assign(values, {
      name: 'Paper carton',
      categoryId: '12',
      primaryUnitId: '5',
      brand: 'Ballie',
      purchaseRate: '2,000',
      salesRate: '2,750.50',
      mrp: '3,000',
      hsnCode: '4819',
    });

    expect(buildProductPayload(values)).toMatchObject({
      type: 'item',
      name: 'Paper carton',
      category_id: 12,
      primary_unit_id: 5,
      brand: 'Ballie',
      purchase_rate: 2000,
      sales_rate: 2750.5,
      mrp: 3000,
      hsn_code: '4819',
      maintain_stock: true,
    });
  });

  it('never enables stock tracking for a service', () => {
    const values = productFormValuesFromRecord({ type: 'service', maintain_stock: true });
    values.name = 'Installation';

    expect(buildProductPayload(values, true).maintain_stock).toBe(false);
  });

  it('keeps online visibility opt-in and maps optional POS and storefront fields', () => {
    const values = productFormValuesFromRecord();
    expect(values.isVisibleOnline).toBe(false);
    expect(buildProductPayload(values).tax_rate).toBe(0);

    Object.assign(values, {
      name: 'Premium carton',
      taxRate: '7.5',
      taxInclusive: true,
      slug: 'Premium-Carton',
      shortDescription: 'A compact storefront summary.',
      longDescription: 'Full product information for the online catalogue.',
      isVisibleOnline: true,
      isFeatured: true,
    });

    expect(buildProductPayload(values)).toMatchObject({
      tax_rate: 7.5,
      tax_inclusive: true,
      slug: 'premium-carton',
      short_description: 'A compact storefront summary.',
      long_description: 'Full product information for the online catalogue.',
      is_visible_online: true,
      is_featured: true,
    });
  });

  it('validates optional POS tax and e-commerce copy only when supplied', () => {
    const values = productFormValuesFromRecord({ name: 'Paper carton' });
    values.taxRate = '101';
    values.slug = 'not a slug';
    values.shortDescription = 'x'.repeat(501);

    expect(validateProductForm(values)).toMatchObject({
      taxRate: 'Tax rate must be between 0 and 100.',
      slug: 'Use only letters, numbers, and single hyphens.',
      shortDescription: 'Short description cannot exceed 500 characters.',
    });
  });

  it('requires a name and both core rates', () => {
    const values = productFormValuesFromRecord();
    values.name = '';
    values.purchaseRate = '';
    values.salesRate = '';

    expect(validateProductForm(values)).toEqual({
      name: 'Product name is required.',
      purchaseRate: 'Purchase rate is required.',
      salesRate: 'Sales rate is required.',
    });
  });

  it('generates an offline-safe readable SKU', () => {
    expect(generatedProductSku('Premium Paper Box', 1724851234567)).toBe('PREMIUM-PA-234567');
  });
});
