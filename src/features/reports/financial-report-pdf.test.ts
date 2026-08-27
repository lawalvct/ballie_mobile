import * as FileSystem from 'expo-file-system/legacy';

import { apiClient } from '@/api/client';
import type { ReportManifestEntry } from '@/api/reports';
import { cleanupOfflineInvoicePdfCacheUri } from '@/features/documents/offline-invoice-pdf';
import { downloadFinancialReportPdf } from '@/features/reports/financial-report-pdf';

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  downloadAsync: jest.fn(),
}));

jest.mock('@/api/client', () => ({
  apiClient: { getUri: jest.fn() },
  getApiErrorMessage: (error: unknown) =>
    error instanceof Error ? error.message : 'The request could not be completed.',
  tenantApiPath: (tenantSlug: string, path: string) => `/tenant/${tenantSlug}/${path}`,
}));

jest.mock('@/features/documents/offline-invoice-pdf', () => ({
  cleanupOfflineInvoicePdfCacheUri: jest.fn().mockResolvedValue(true),
  sanitizeInvoicePdfFileName: (fileName: string) => fileName,
}));

const entry: ReportManifestEntry = {
  key: 'reports.financial.profit_loss',
  method: 'GET',
  path: 'reports/financial/profit-loss',
  absolute_path: '/api/v1/tenant/acme/reports/financial/profit-loss',
  module: 'financial',
  description: 'Statement of profit or loss',
  ttl_minutes: 60,
  max_age_minutes: 4_320,
  permission: 'reports.financial.view',
};

describe('financial report PDF download', () => {
  const downloadAsync = jest.mocked(FileSystem.downloadAsync);
  const getUri = jest.mocked(apiClient.getUri);
  const cleanup = jest.mocked(cleanupOfflineInvoicePdfCacheUri);

  beforeEach(() => {
    jest.clearAllMocks();
    getUri.mockReturnValue(
      'https://example.test/api/v1/tenant/acme/reports/financial/profit-loss/pdf?from_date=2026-08-01&to_date=2026-08-27',
    );
  });

  it('downloads the selected report with tenant authentication', async () => {
    downloadAsync.mockResolvedValue({
      uri: 'file:///cache/statement.pdf',
      status: 200,
      headers: { 'Content-Type': 'application/pdf' },
      mimeType: 'application/pdf',
    });

    await expect(
      downloadFinancialReportPdf({
        tenantSlug: 'acme',
        entry,
        params: { from_date: '2026-08-01', to_date: '2026-08-27' },
        fileName: 'statement.pdf',
        tokenType: 'Bearer',
        token: 'secret-token',
      }),
    ).resolves.toEqual({ uri: 'file:///cache/statement.pdf', fileName: 'statement.pdf' });

    expect(downloadAsync).toHaveBeenCalledWith(
      expect.stringContaining('from_date=2026-08-01'),
      'file:///cache/statement.pdf',
      {
        headers: {
          Accept: 'application/pdf',
          Authorization: 'Bearer secret-token',
        },
      },
    );
  });

  it('removes a response that is not a readable PDF', async () => {
    downloadAsync.mockResolvedValue({
      uri: 'file:///cache/statement.pdf',
      status: 200,
      headers: { 'content-type': 'application/json' },
      mimeType: 'application/json',
    });

    await expect(
      downloadFinancialReportPdf({
        tenantSlug: 'acme',
        entry,
        params: { from_date: '2026-08-01', to_date: '2026-08-27' },
        fileName: 'statement.pdf',
        tokenType: 'Bearer',
        token: 'secret-token',
      }),
    ).rejects.toThrow('The server did not return a readable PDF. Please try again.');

    expect(cleanup).toHaveBeenLastCalledWith('file:///cache/statement.pdf');
  });
});
