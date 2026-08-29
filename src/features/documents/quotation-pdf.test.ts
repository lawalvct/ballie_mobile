import * as FileSystem from 'expo-file-system/legacy';

import { apiClient } from '@/api/client';
import {
  cleanupOfflineInvoicePdfCacheUri,
  sanitizeInvoicePdfFileName,
} from '@/features/documents/offline-invoice-pdf';
import {
  downloadOfficialQuotationPdf,
  quotationPdfFileName,
} from '@/features/documents/quotation-pdf';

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
  sanitizeInvoicePdfFileName: jest.fn((fileName: string) =>
    fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`,
  ),
}));

const downloadAsync = jest.mocked(FileSystem.downloadAsync);
const getUri = jest.mocked(apiClient.getUri);
const cleanup = jest.mocked(cleanupOfflineInvoicePdfCacheUri);
const sanitize = jest.mocked(sanitizeInvoicePdfFileName);

describe('official quotation PDF download', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getUri.mockReturnValue('https://example.test/api/v1/tenant/acme/accounting/quotations/42/pdf');
  });

  it('builds a safe quotation filename', () => {
    expect(
      quotationPdfFileName({ documentTitle: 'Proforma Invoice', quotationNumber: 'QT/0042' }),
    ).toBe('Proforma Invoice-QT/0042.pdf');
    expect(sanitize).toHaveBeenCalledWith('Proforma Invoice-QT/0042');
  });

  it('downloads the official quotation with tenant authentication', async () => {
    downloadAsync.mockResolvedValue({
      uri: 'file:///cache/Quotation-QT-0042.pdf',
      status: 200,
      headers: { 'Content-Type': 'application/pdf' },
      mimeType: 'application/pdf',
    });

    await expect(
      downloadOfficialQuotationPdf({
        tenantSlug: 'acme',
        quotationServerId: 42,
        fileName: 'Quotation-QT-0042.pdf',
        tokenType: 'Bearer',
        token: 'secret-token',
      }),
    ).resolves.toEqual({
      uri: 'file:///cache/Quotation-QT-0042.pdf',
      fileName: 'Quotation-QT-0042.pdf',
    });

    expect(getUri).toHaveBeenCalledWith({
      url: '/tenant/acme/accounting/quotations/42/pdf',
    });
    expect(downloadAsync).toHaveBeenCalledWith(
      'https://example.test/api/v1/tenant/acme/accounting/quotations/42/pdf',
      'file:///cache/Quotation-QT-0042.pdf',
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
      uri: 'file:///cache/Quotation-QT-0042.pdf',
      status: 200,
      headers: { 'content-type': 'application/json' },
      mimeType: 'application/json',
    });

    await expect(
      downloadOfficialQuotationPdf({
        tenantSlug: 'acme',
        quotationServerId: '42',
        fileName: 'Quotation-QT-0042.pdf',
        tokenType: 'Bearer',
        token: 'secret-token',
      }),
    ).rejects.toThrow('The server did not return a readable quotation PDF. Please try again.');

    expect(cleanup).toHaveBeenLastCalledWith('file:///cache/Quotation-QT-0042.pdf');
  });

  it('requires a server quotation before downloading', async () => {
    await expect(
      downloadOfficialQuotationPdf({
        tenantSlug: 'acme',
        quotationServerId: '',
        fileName: 'Quotation.pdf',
        tokenType: 'Bearer',
        token: 'secret-token',
      }),
    ).rejects.toThrow('The quotation must sync before its official PDF can be downloaded.');

    expect(downloadAsync).not.toHaveBeenCalled();
  });
});
