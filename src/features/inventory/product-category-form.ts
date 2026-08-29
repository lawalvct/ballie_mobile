export type ProductCategoryFormValues = {
  name: string;
  description: string;
  parentId: string;
  sortOrder: string;
  isActive: boolean;
};

export type ProductCategoryFormErrors = Partial<Record<'name' | 'sortOrder', string>>;

export const emptyProductCategoryForm = (): ProductCategoryFormValues => ({
  name: '',
  description: '',
  parentId: '',
  sortOrder: '0',
  isActive: true,
});

export function validateProductCategoryForm(
  values: ProductCategoryFormValues,
): ProductCategoryFormErrors {
  const errors: ProductCategoryFormErrors = {};
  if (!values.name.trim()) errors.name = 'Category name is required.';
  const sortOrder = Number(values.sortOrder || 0);
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 999999) {
    errors.sortOrder = 'Enter a whole number between 0 and 999,999.';
  }
  return errors;
}

export function buildProductCategoryPayload(values: ProductCategoryFormValues) {
  return {
    name: values.name.trim(),
    description: values.description.trim() || null,
    parent_id: values.parentId ? Number(values.parentId) : null,
    sort_order: Number(values.sortOrder || 0),
    is_active: values.isActive,
  };
}
