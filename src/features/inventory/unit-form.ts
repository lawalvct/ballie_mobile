export type UnitType = 'base' | 'derived';

export type UnitFormValues = {
  name: string;
  symbol: string;
  description: string;
  unitType: UnitType;
  baseUnitId: string;
  conversionFactor: string;
  isActive: boolean;
};

export type UnitFormErrors = Partial<
  Record<'name' | 'symbol' | 'baseUnitId' | 'conversionFactor', string>
>;

export const emptyUnitForm = (): UnitFormValues => ({
  name: '',
  symbol: '',
  description: '',
  unitType: 'base',
  baseUnitId: '',
  conversionFactor: '1',
  isActive: true,
});

export function validateUnitForm(values: UnitFormValues): UnitFormErrors {
  const errors: UnitFormErrors = {};
  if (!values.name.trim()) errors.name = 'Unit name is required.';
  if (!values.symbol.trim()) errors.symbol = 'Unit symbol is required.';
  if (values.symbol.trim().length > 10) errors.symbol = 'Use no more than 10 characters.';

  if (values.unitType === 'derived') {
    if (!values.baseUnitId) errors.baseUnitId = 'Choose the base unit.';
    const factor = Number(values.conversionFactor);
    if (!Number.isFinite(factor) || factor < 0.000001 || factor > 999999.999999) {
      errors.conversionFactor = 'Enter a factor between 0.000001 and 999,999.999999.';
    }
  }

  return errors;
}

export function buildUnitPayload(values: UnitFormValues) {
  const isBaseUnit = values.unitType === 'base';
  return {
    name: values.name.trim(),
    symbol: values.symbol.trim(),
    description: values.description.trim() || null,
    is_base_unit: isBaseUnit,
    base_unit_id: isBaseUnit ? null : Number(values.baseUnitId),
    conversion_factor: isBaseUnit ? 1 : Number(values.conversionFactor),
    is_active: values.isActive,
  };
}
