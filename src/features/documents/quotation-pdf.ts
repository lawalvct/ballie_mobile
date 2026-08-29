import * as FileSystem from 'expo-file-system/legacy';

import { apiClient, getApiErrorMessage, tenantApiPath } from '@/api/client';
import {
  cleanupOfflineInvoicePdfCacheUri,
  sanitizeInvoicePdfFileName,
} from '@/features/documents/offline-invoice-pdf';

export type DownloadOfficialQuotationPdfInput = {
  tenantSlug: string;
  quotationServerId: string | number;
  fileName: string;
  tokenType: string;
  token: string;
};

type DownloadedQuotationPdf = {
  uri: string;
  fileName: string;
};

function responseContentType(headers: Record<string, string> | undefined): string {
  const match = Object.entries(headers ?? {}).find(
    ([name]) => name.toLocaleLowerCase() === 'content-type',
  );
  return match?.[1]?.toLocaleLowerCase() ?? '';
}

export function quotationPdfFileName(input: {
  documentTitle?: unknown;
  quotationNumber?: unknown;
}): string {
  const title = String(input.documentTitle ?? 'Quotation').trim() || 'Quotation';
  const number = String(input.quotationNumber ?? '').trim();
  return sanitizeInvoicePdfFileName(number ? `${title}-${number}` : title);
}

export async function downloadOfficialQuotationPdf(
  input: DownloadOfficialQuotationPdfInput,
): Promise<DownloadedQuotationPdf> {
  if (!FileSystem.cacheDirectory) {
    throw new Error('Document cache is unavailable on this device.');
  }

  const quotationServerId = String(input.quotationServerId).trim();
  if (!quotationServerId) {
    throw new Error('The quotation must sync before its official PDF can be downloaded.');
  }

  const fileName = sanitizeInvoicePdfFileName(input.fileName);
  const localUri = `${FileSystem.cacheDirectory}${fileName}`;
  const url = apiClient.getUri({
    url: tenantApiPath(
      input.tenantSlug,
      `accounting/quotations/${encodeURIComponent(quotationServerId)}/pdf`,
    ),
  });

  await cleanupOfflineInvoicePdfCacheUri(localUri);

  try {
    const downloaded = await FileSystem.downloadAsync(url, localUri, {
      headers: {
        Accept: 'application/pdf',
        Authorization: `${input.tokenType} ${input.token}`,
      },
    });
    const contentType = responseContentType(downloaded.headers);

    if (downloaded.status < 200 || downloaded.status >= 300) {
      throw new Error('The quotation PDF could not be downloaded. Please try again.');
    }
    if (contentType.includes('application/json') || contentType.includes('text/html')) {
      throw new Error('The server did not return a readable quotation PDF. Please try again.');
    }

    return { uri: downloaded.uri, fileName };
  } catch (error) {
    await cleanupOfflineInvoicePdfCacheUri(localUri).catch(() => false);
    throw new Error(getApiErrorMessage(error));
  }
}
