import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import {
  A4_PAGE_HEIGHT,
  A4_PAGE_WIDTH,
  cleanupOfflineInvoicePdfCacheUri,
  generateOfflineInvoicePdf,
  printOfflineInvoice,
  sanitizeInvoicePdfFileName,
  saveOfflineInvoicePdf,
  shareOfflineInvoicePdf,
} from '@/features/documents/offline-invoice-pdf';

jest.mock('expo-print', () => ({
  printAsync: jest.fn(),
  printToFileAsync: jest.fn(),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(),
  shareAsync: jest.fn(),
}));

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  EncodingType: { Base64: 'base64' },
  copyAsync: jest.fn(),
  deleteAsync: jest.fn(),
  readAsStringAsync: jest.fn(),
  StorageAccessFramework: {
    requestDirectoryPermissionsAsync: jest.fn(),
    createFileAsync: jest.fn(),
    writeAsStringAsync: jest.fn(),
  },
}));

const printAsync = jest.mocked(Print.printAsync);
const printToFileAsync = jest.mocked(Print.printToFileAsync);
const isSharingAvailable = jest.mocked(Sharing.isAvailableAsync);
const shareAsync = jest.mocked(Sharing.shareAsync);
const readAsStringAsync = jest.mocked(FileSystem.readAsStringAsync);
const deleteAsync = jest.mocked(FileSystem.deleteAsync);
const requestDirectoryPermissionsAsync = jest.mocked(
  FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync,
);
const createFileAsync = jest.mocked(FileSystem.StorageAccessFramework.createFileAsync);
const writeSafFileAsync = jest.mocked(FileSystem.StorageAccessFramework.writeAsStringAsync);

describe('offline A4 invoice PDF service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    printAsync.mockResolvedValue();
    printToFileAsync.mockResolvedValue({
      uri: 'file:///cache/Print/random.pdf',
      numberOfPages: 2,
    });
    isSharingAvailable.mockResolvedValue(true);
    readAsStringAsync.mockResolvedValue('encoded-pdf');
    requestDirectoryPermissionsAsync.mockResolvedValue({
      granted: true,
      directoryUri: 'content://downloads',
    });
    createFileAsync.mockResolvedValue('content://downloads/Invoice-42.pdf');
    writeSafFileAsync.mockResolvedValue();
  });

  it('sanitizes unsafe filenames and always adds one PDF extension', () => {
    expect(sanitizeInvoicePdfFileName('../../Invoice #42.PDF')).toBe('Invoice-42.pdf');
    expect(sanitizeInvoicePdfFileName('  .pdf  ')).toBe('invoice.pdf');
    expect(sanitizeInvoicePdfFileName('Facturé août')).toBe('Facture-aout.pdf');
  });

  it('opens the native print dialog with A4 dimensions', async () => {
    await printOfflineInvoice({ html: '<html>Invoice</html>' });

    expect(printAsync).toHaveBeenCalledWith({
      html: '<html>Invoice</html>',
      width: A4_PAGE_WIDTH,
      height: A4_PAGE_HEIGHT,
    });
    expect(A4_PAGE_WIDTH).toBe(595);
    expect(A4_PAGE_HEIGHT).toBe(842);
  });

  it('generates and names a local A4 PDF without using the network on iOS', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    await expect(
      generateOfflineInvoicePdf({
        html: '<html>Invoice</html>',
        fileName: 'INV/0001',
      }),
    ).resolves.toEqual({
      uri: 'file:///cache/INV-0001.pdf',
      fileName: 'INV-0001.pdf',
      numberOfPages: 2,
    });

    expect(printToFileAsync).toHaveBeenCalledWith({
      html: '<html>Invoice</html>',
      width: 595,
      height: 842,
    });
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith('file:///cache/INV-0001.pdf', {
      idempotent: true,
    });
    expect(FileSystem.copyAsync).toHaveBeenCalledWith({
      from: 'file:///cache/Print/random.pdf',
      to: 'file:///cache/INV-0001.pdf',
    });
    expect(deleteAsync).toHaveBeenNthCalledWith(2, 'file:///cache/Print/random.pdf', {
      idempotent: true,
    });
  });

  it('only cleans PDF files securely contained by the app cache', async () => {
    await expect(cleanupOfflineInvoicePdfCacheUri('file:///cache/Print/random.pdf')).resolves.toBe(
      true,
    );
    await expect(cleanupOfflineInvoicePdfCacheUri('file:///cache/Print/missing.pdf')).resolves.toBe(
      true,
    );
    await expect(cleanupOfflineInvoicePdfCacheUri('content://downloads/invoice.pdf')).resolves.toBe(
      false,
    );
    await expect(cleanupOfflineInvoicePdfCacheUri('file:///documents/invoice.pdf')).resolves.toBe(
      false,
    );
    await expect(
      cleanupOfflineInvoicePdfCacheUri('file:///cache/%2e%2e/documents/invoice.pdf'),
    ).resolves.toBe(false);
    await expect(
      cleanupOfflineInvoicePdfCacheUri('file:///cache/not-an-invoice.txt'),
    ).resolves.toBe(false);

    expect(deleteAsync).toHaveBeenCalledTimes(2);
    expect(deleteAsync).toHaveBeenNthCalledWith(1, 'file:///cache/Print/random.pdf', {
      idempotent: true,
    });
    expect(deleteAsync).toHaveBeenNthCalledWith(2, 'file:///cache/Print/missing.pdf', {
      idempotent: true,
    });
  });

  it('shares only a local PDF', async () => {
    await shareOfflineInvoicePdf({ uri: 'file:///cache/invoice.pdf', fileName: 'INV 42' });

    expect(shareAsync).toHaveBeenCalledWith('file:///cache/invoice.pdf', {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: 'Share INV-42.pdf',
    });
    await expect(
      shareOfflineInvoicePdf({ uri: 'https://example.test/invoice.pdf', fileName: 'INV 42' }),
    ).rejects.toThrow('local invoice PDF');
  });

  it('saves an Android PDF through the Storage Access Framework', async () => {
    await expect(
      saveOfflineInvoicePdf({ uri: 'file:///cache/invoice.pdf', fileName: 'Invoice 42.pdf' }),
    ).resolves.toEqual({
      status: 'saved',
      uri: 'content://downloads/Invoice-42.pdf',
    });

    expect(requestDirectoryPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(readAsStringAsync).toHaveBeenCalledWith('file:///cache/invoice.pdf', {
      encoding: 'base64',
    });
    expect(createFileAsync).toHaveBeenCalledWith(
      'content://downloads',
      'Invoice-42',
      'application/pdf',
    );
    expect(writeSafFileAsync).toHaveBeenCalledWith(
      'content://downloads/Invoice-42.pdf',
      'encoded-pdf',
      { encoding: 'base64' },
    );
  });

  it('saves generated Android PDF content without re-reading the temporary cache file', async () => {
    printToFileAsync.mockResolvedValueOnce({
      uri: 'file:///cache/Print/random.pdf',
      numberOfPages: 2,
      base64: 'base64-from-print',
    });
    const pdf = await generateOfflineInvoicePdf({
      html: '<html>Invoice</html>',
      fileName: 'Invoice 42.pdf',
    });

    expect(pdf).toEqual({
      uri: 'file:///cache/Print/random.pdf',
      fileName: 'Invoice-42.pdf',
      numberOfPages: 2,
      base64: 'base64-from-print',
    });
    expect(printToFileAsync).toHaveBeenCalledWith({
      html: '<html>Invoice</html>',
      width: 595,
      height: 842,
      base64: true,
    });
    expect(FileSystem.copyAsync).not.toHaveBeenCalled();

    await expect(saveOfflineInvoicePdf(pdf)).resolves.toEqual({
      status: 'saved',
      uri: 'content://downloads/Invoice-42.pdf',
    });

    expect(readAsStringAsync).not.toHaveBeenCalled();
    expect(writeSafFileAsync).toHaveBeenCalledWith(
      'content://downloads/Invoice-42.pdf',
      'base64-from-print',
      { encoding: 'base64' },
    );
  });

  it('treats cancelling the Android folder picker as a normal result', async () => {
    requestDirectoryPermissionsAsync.mockResolvedValueOnce({ granted: false });

    await expect(
      saveOfflineInvoicePdf({ uri: 'file:///cache/invoice.pdf', fileName: 'Invoice' }),
    ).resolves.toEqual({ status: 'cancelled', uri: null });
    expect(readAsStringAsync).not.toHaveBeenCalled();
  });

  it('uses the native share sheet as the non-Android save fallback', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });

    await expect(
      saveOfflineInvoicePdf({ uri: 'file:///cache/invoice.pdf', fileName: 'Invoice 42' }),
    ).resolves.toEqual({ status: 'shared', uri: 'file:///cache/invoice.pdf' });
    expect(shareAsync).toHaveBeenCalledWith('file:///cache/invoice.pdf', {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: 'Save Invoice-42.pdf',
    });
  });

  it('rejects empty invoice HTML before invoking native printing', async () => {
    await expect(generateOfflineInvoicePdf({ html: ' ', fileName: 'Invoice' })).rejects.toThrow(
      'Invoice content is required',
    );
    expect(printToFileAsync).not.toHaveBeenCalled();
  });
});
