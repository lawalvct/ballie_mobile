import * as FileSystem from 'expo-file-system/legacy';

import { apiClient, getApiErrorMessage } from '@/api/client';
import {
  reportPdfRequestPath,
  type ReportManifestEntry,
  type ReportRequestParams,
} from '@/api/reports';
import {
  cleanupOfflineInvoicePdfCacheUri,
  sanitizeInvoicePdfFileName,
} from '@/features/documents/offline-invoice-pdf';

type DownloadReportPdfInput = {
  tenantSlug: string;
  entry: ReportManifestEntry;
  params: ReportRequestParams;
  fileName: string;
  tokenType: string;
  token: string;
};

function responseContentType(headers: Record<string, string> | undefined): string {
  const match = Object.entries(headers ?? {}).find(
    ([name]) => name.toLowerCase() === 'content-type',
  );
  return match?.[1]?.toLowerCase() ?? '';
}

export async function downloadReportPdf(
  input: DownloadReportPdfInput,
): Promise<{ uri: string; fileName: string }> {
  if (!FileSystem.cacheDirectory) {
    throw new Error('Document cache is unavailable on this device.');
  }

  const fileName = sanitizeInvoicePdfFileName(input.fileName);
  const localUri = `${FileSystem.cacheDirectory}${fileName}`;
  const url = apiClient.getUri({
    url: reportPdfRequestPath(input.tenantSlug, input.entry),
    params: input.params,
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
      throw new Error('The PDF could not be downloaded. Please try again.');
    }
    if (contentType.includes('application/json') || contentType.includes('text/html')) {
      throw new Error('The server did not return a readable PDF. Please try again.');
    }

    return { uri: downloaded.uri, fileName };
  } catch (error) {
    await cleanupOfflineInvoicePdfCacheUri(localUri).catch(() => false);
    throw new Error(getApiErrorMessage(error));
  }
}

// Retained for existing financial-report callers while the downloader is also
// shared by operational reports that expose the same authenticated PDF route.
export const downloadFinancialReportPdf = downloadReportPdf;
