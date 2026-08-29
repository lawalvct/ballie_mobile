import {
  buildProductCategoryPayload,
  emptyProductCategoryForm,
  validateProductCategoryForm,
} from '@/features/inventory/product-category-form';

describe('product category form', () => {
  it('requires a name and valid non-negative sort order', () => {
    expect(validateProductCategoryForm(emptyProductCategoryForm())).toEqual({
      name: 'Category name is required.',
    });
    expect(
      validateProductCategoryForm({
        ...emptyProductCategoryForm(),
        name: 'Raw materials',
        sortOrder: '-1',
      }),
    ).toEqual({ sortOrder: 'Enter a whole number between 0 and 999,999.' });
  });

  it('builds the inventory sync payload with optional hierarchy', () => {
    expect(
      buildProductCategoryPayload({
        name: '  Finished Goods ',
        description: ' Store-ready products ',
        parentId: '42',
        sortOrder: '7',
        isActive: true,
      }),
    ).toEqual({
      name: 'Finished Goods',
      description: 'Store-ready products',
      parent_id: 42,
      sort_order: 7,
      is_active: true,
    });
  });
});
