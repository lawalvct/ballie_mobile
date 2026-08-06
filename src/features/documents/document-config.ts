export type DocumentKind = 'invoices' | 'quotations';
export const documentConfigs = {
  invoices: { title: 'Invoices', singular: 'invoice', table: 'vouchers' },
  quotations: { title: 'Quotations', singular: 'quotation', table: 'quotations' },
} as const;
export function isDocumentKind(value: string): value is DocumentKind { return value in documentConfigs; }

export type DraftLine = { productSyncUuid: string; name: string; quantity: string; rate: string; discount: string };

export function lineTotal(line: DraftLine): number {
  return Math.max(0, Number(line.quantity || 0) * Number(line.rate || 0) - Number(line.discount || 0));
}
