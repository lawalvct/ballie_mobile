import { buildUnitPayload, emptyUnitForm, validateUnitForm } from '@/features/inventory/unit-form';

describe('inventory unit form', () => {
  it('requires a name and symbol for a base unit', () => {
    expect(validateUnitForm(emptyUnitForm())).toEqual({
      name: 'Unit name is required.',
      symbol: 'Unit symbol is required.',
    });
  });

  it('requires a base unit and positive conversion factor for a derived unit', () => {
    expect(
      validateUnitForm({
        ...emptyUnitForm(),
        name: 'Gram',
        symbol: 'g',
        unitType: 'derived',
        conversionFactor: '0',
      }),
    ).toEqual({
      baseUnitId: 'Choose the base unit.',
      conversionFactor: 'Enter a factor between 0.000001 and 999,999.999999.',
    });
  });

  it('builds the canonical derived-unit sync payload', () => {
    expect(
      buildUnitPayload({
        ...emptyUnitForm(),
        name: ' Gram ',
        symbol: ' g ',
        description: ' Smaller than kilogram ',
        unitType: 'derived',
        baseUnitId: '42',
        conversionFactor: '0.001',
      }),
    ).toEqual({
      name: 'Gram',
      symbol: 'g',
      description: 'Smaller than kilogram',
      is_base_unit: false,
      base_unit_id: 42,
      conversion_factor: 0.001,
      is_active: true,
    });
  });
});
