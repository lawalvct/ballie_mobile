import { formatAmountInput, normalizeAmountInput } from '@/utils/amount-input';

describe('amount input formatting', () => {
  it.each([
    ['2000', '2,000'],
    ['2000000', '2,000,000'],
    ['2000000.50', '2,000,000.50'],
    ['0.', '0.'],
    ['.75', '0.75'],
    ['', ''],
  ])('formats %s as %s', (value, expected) => {
    expect(formatAmountInput(value)).toBe(expected);
  });

  it('removes grouping before values enter state or an API payload', () => {
    expect(normalizeAmountInput('2,000,000.50')).toBe('2000000.50');
  });

  it('can preserve a negative adjustment when explicitly enabled', () => {
    expect(formatAmountInput('-2500.25', { allowNegative: true })).toBe('-2,500.25');
    expect(normalizeAmountInput('-2,500.25', { allowNegative: true })).toBe('-2500.25');
  });

  it('keeps only one decimal separator', () => {
    expect(normalizeAmountInput('1,234.5.6')).toBe('1234.56');
  });
});
