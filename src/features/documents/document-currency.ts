export type DocumentCurrencySnapshot = {
  base_currency_code: string;
  transaction_currency_code: string;
  exchange_rate: string;
  exchange_rate_date: string;
  currency_rate_id?: number | null;
};

export function currencyPrecision(code?: string): number {
  return code === 'JPY' ? 0 : 2;
}

/** Display estimates only. The server revalidates and posts decimal amounts. */
export function roundCurrency(value: number, code?: string): number {
  const factor = 10 ** currencyPrecision(code);
  return (Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON) * factor)) / factor;
}

export function savedDocumentCurrency(data: Record<string, unknown>, fallback: string): string {
  const snapshot = data.currency_snapshot as Partial<DocumentCurrencySnapshot> | undefined;
  return String(data.transaction_currency_code ?? snapshot?.transaction_currency_code ?? fallback);
}
