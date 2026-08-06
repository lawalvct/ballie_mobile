import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import { apiClient, tenantApiPath } from '@/api/client';
import { getDeviceUuid } from '@/sync/service';
import type { ApiEnvelope } from '@/types/api';

export type MobileDocumentExport = {
  export_uuid: string;
  document_type: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  generated_at: string;
  expires_at: string;
  download_url: string;
  voucher_number?: string;
  period_from?: string;
  period_to?: string;
  summary?: Record<string, unknown>;
};

export async function requestInvoicePdf(input: { tenantSlug: string; scopeKey: string; invoiceSyncUuid: string }): Promise<MobileDocumentExport> {
  const deviceUuid = await getDeviceUuid(input.scopeKey);
  const response = await apiClient.get<ApiEnvelope<MobileDocumentExport>>(
    tenantApiPath(input.tenantSlug, `sync/documents/invoices/${input.invoiceSyncUuid}/pdf`),
    { params: { device_uuid: deviceUuid } },
  );
  return response.data.data;
}

export async function requestCustomerStatement(input: { tenantSlug: string; scopeKey: string; customerSyncUuid: string; fromDate: string; toDate: string }): Promise<MobileDocumentExport> {
  const deviceUuid = await getDeviceUuid(input.scopeKey);
  const response = await apiClient.post<ApiEnvelope<MobileDocumentExport>>(
    tenantApiPath(input.tenantSlug, `sync/documents/customers/${input.customerSyncUuid}/statement`),
    { device_uuid: deviceUuid, from_date: input.fromDate, to_date: input.toDate },
  );
  return response.data.data;
}

export async function cacheAndSharePdf(document: MobileDocumentExport): Promise<string> {
  if (!FileSystem.cacheDirectory) throw new Error('Document cache is unavailable on this device.');
  const safeName = document.file_name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const localUri = `${FileSystem.cacheDirectory}ballie-${document.export_uuid}-${safeName}`;
  const downloaded = await FileSystem.downloadAsync(document.download_url, localUri);
  if (downloaded.status < 200 || downloaded.status >= 300) throw new Error('The PDF could not be downloaded. Please request a fresh copy.');
  if (!await Sharing.isAvailableAsync()) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(downloaded.uri, { mimeType: document.mime_type || 'application/pdf', dialogTitle: document.file_name, UTI: 'com.adobe.pdf' });
  return downloaded.uri;
}

export async function recordInvoicePayment(input: { tenantSlug: string; invoiceServerId: string; date: string; amount: number; bankAccountId: number; reference?: string | null; notes?: string | null }): Promise<{ message: string; data: Record<string, unknown> }> {
  const response = await apiClient.post<{ success: boolean; message: string; data: Record<string, unknown> }>(
    tenantApiPath(input.tenantSlug, `accounting/invoices/${input.invoiceServerId}/record-payment`),
    { date: input.date, amount: input.amount, bank_account_id: input.bankAccountId, reference: input.reference ?? null, notes: input.notes ?? null },
  );
  return response.data;
}
