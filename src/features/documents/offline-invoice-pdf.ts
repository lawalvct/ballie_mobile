import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export const A4_PAGE_WIDTH = 595;
export const A4_PAGE_HEIGHT = 842;

const PDF_MIME_TYPE = 'application/pdf';
const PDF_UTI = 'com.adobe.pdf';

export type OfflineInvoicePdfSource = {
  html: string;
  fileName: string;
};

export type OfflineInvoicePdf = {
  uri: string;
  fileName: string;
  numberOfPages: number;
  base64?: string;
};

export type SaveOfflineInvoicePdfResult =
  | { status: 'saved'; uri: string }
  | { status: 'shared'; uri: string }
  | { status: 'cancelled'; uri: null };

function requireHtml(html: string): void {
  if (!html?.trim()) {
    throw new Error('Invoice content is required to create a PDF.');
  }
}

function requireLocalPdfUri(uri: string): void {
  if (!/^(?:file|content):\/\//i.test(uri)) {
    throw new Error('A local invoice PDF is required.');
  }
}

function normalizedFileUriPath(uri: string): string | null {
  if (!/^file:\/\/\//i.test(uri) || /[?#]/.test(uri)) {
    return null;
  }

  try {
    const decodedPath = decodeURIComponent(uri.slice('file://'.length)).replace(/\\/g, '/');
    if (!decodedPath.startsWith('/') || decodedPath.includes('\0')) {
      return null;
    }

    const segments = decodedPath.split('/');
    if (segments.some((segment) => segment === '.' || segment === '..')) {
      return null;
    }

    return decodedPath.replace(/\/{2,}/g, '/');
  } catch {
    return null;
  }
}

/**
 * Removes a temporary invoice PDF only when it is safely contained by the app cache.
 * Invalid, external, and already-removed URIs are intentionally treated as no-ops.
 */
export async function cleanupOfflineInvoicePdfCacheUri(uri: string): Promise<boolean> {
  const cachePath = FileSystem.cacheDirectory
    ? normalizedFileUriPath(FileSystem.cacheDirectory)
    : null;
  const candidatePath = normalizedFileUriPath(uri);

  if (!cachePath || !candidatePath || !/\.pdf$/i.test(candidatePath)) {
    return false;
  }

  const cachePrefix = `${cachePath.replace(/\/+$/, '')}/`;
  if (!candidatePath.startsWith(cachePrefix)) {
    return false;
  }

  await FileSystem.deleteAsync(uri, { idempotent: true });
  return true;
}

export function sanitizeInvoicePdfFileName(fileName: string): string {
  const withoutExtension = (fileName || '').trim().replace(/\.pdf$/i, '');
  const asciiStem = withoutExtension
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/[-_]{2,}/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 96);

  return `${asciiStem || 'invoice'}.pdf`;
}

export async function printOfflineInvoice(
  input: Pick<OfflineInvoicePdfSource, 'html'>,
): Promise<void> {
  requireHtml(input.html);
  await Print.printAsync({
    html: input.html,
    width: A4_PAGE_WIDTH,
    height: A4_PAGE_HEIGHT,
  });
}

export async function generateOfflineInvoicePdf(
  input: OfflineInvoicePdfSource,
): Promise<OfflineInvoicePdf> {
  requireHtml(input.html);
  const fileName = sanitizeInvoicePdfFileName(input.fileName);
  const generated = await Print.printToFileAsync({
    html: input.html,
    width: A4_PAGE_WIDTH,
    height: A4_PAGE_HEIGHT,
    ...(Platform.OS === 'android' ? { base64: true } : {}),
  });

  const pdf = {
    fileName,
    numberOfPages: generated.numberOfPages,
    ...(generated.base64 ? { base64: generated.base64 } : {}),
  };

  // Android can save from the Base64 returned by expo-print and can share the
  // original print URI directly. Avoiding a second cache file also avoids OEM
  // filesystem implementations that make the copied URI temporarily unreadable.
  if (Platform.OS === 'android' || !FileSystem.cacheDirectory) {
    return { uri: generated.uri, ...pdf };
  }

  const namedUri = `${FileSystem.cacheDirectory}${fileName}`;
  if (namedUri !== generated.uri) {
    await cleanupOfflineInvoicePdfCacheUri(namedUri);
    await FileSystem.copyAsync({ from: generated.uri, to: namedUri });
    await cleanupOfflineInvoicePdfCacheUri(generated.uri);
  }

  return { uri: namedUri, ...pdf };
}

export async function shareOfflineInvoicePdf(input: {
  uri: string;
  fileName: string;
}): Promise<void> {
  requireLocalPdfUri(input.uri);
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }

  const fileName = sanitizeInvoicePdfFileName(input.fileName);
  await Sharing.shareAsync(input.uri, {
    mimeType: PDF_MIME_TYPE,
    UTI: PDF_UTI,
    dialogTitle: `Share ${fileName}`,
  });
}

export async function saveOfflineInvoicePdf(input: {
  uri: string;
  fileName: string;
  base64?: string;
}): Promise<SaveOfflineInvoicePdfResult> {
  requireLocalPdfUri(input.uri);
  const fileName = sanitizeInvoicePdfFileName(input.fileName);

  if (Platform.OS === 'android') {
    const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!permission.granted) {
      return { status: 'cancelled', uri: null };
    }

    const base64 =
      input.base64 ||
      (await FileSystem.readAsStringAsync(input.uri, {
        encoding: FileSystem.EncodingType.Base64,
      }));
    const storageName = fileName.replace(/\.pdf$/i, '');
    const destinationUri = await FileSystem.StorageAccessFramework.createFileAsync(
      permission.directoryUri,
      storageName,
      PDF_MIME_TYPE,
    );
    await FileSystem.StorageAccessFramework.writeAsStringAsync(destinationUri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });

    return { status: 'saved', uri: destinationUri };
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Saving is not available on this device.');
  }

  await Sharing.shareAsync(input.uri, {
    mimeType: PDF_MIME_TYPE,
    UTI: PDF_UTI,
    dialogTitle: `Save ${fileName}`,
  });
  return { status: 'shared', uri: input.uri };
}
