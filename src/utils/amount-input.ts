type AmountInputOptions = {
  allowNegative?: boolean;
};

export function normalizeAmountInput(
  input: string | number | null | undefined,
  options: AmountInputOptions = {},
): string {
  const original = String(input ?? '').replaceAll(',', '').trim();
  const negative = options.allowNegative === true && original.startsWith('-');
  const unsigned = original.replace(/[^\d.]/g, '');
  const dotIndex = unsigned.indexOf('.');
  const wholeSource = dotIndex >= 0 ? unsigned.slice(0, dotIndex) : unsigned;
  const decimalSource = dotIndex >= 0 ? unsigned.slice(dotIndex + 1).replaceAll('.', '') : null;
  const whole = wholeSource.replace(/^0+(?=\d)/, '') || (dotIndex >= 0 ? '0' : '');
  const normalized = decimalSource === null ? whole : `${whole}.${decimalSource}`;

  if (!normalized) return negative ? '-' : '';
  return negative ? `-${normalized}` : normalized;
}

export function formatAmountInput(
  input: string | number | null | undefined,
  options: AmountInputOptions = {},
): string {
  const normalized = normalizeAmountInput(input, options);
  if (!normalized || normalized === '-') return normalized;

  const negative = normalized.startsWith('-');
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [whole, decimal] = unsigned.split('.');
  const groupedWhole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const formatted = decimal === undefined ? groupedWhole : `${groupedWhole}.${decimal}`;
  return negative ? `-${formatted}` : formatted;
}
