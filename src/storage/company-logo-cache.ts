import * as FileSystem from 'expo-file-system/legacy';

import { normalizeCompanyLogoUrl } from '@/components/company/company-logo-url';
import { loadMeta, saveMeta } from '@/database/repository';

const CACHE_DIRECTORY_NAME = 'company-branding-v1';
const CACHE_META_KEY = 'company-logo-cache-v1';

/** Matches the backend's current 2 MB company-logo upload limit. */
export const MAX_CACHED_COMPANY_LOGO_BYTES = 2 * 1024 * 1024;

export type CachedCompanyLogoMimeType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';

type CachedCompanyLogoMetadataV1 = {
  version: 1;
  sourceUri: string;
  mimeType: CachedCompanyLogoMimeType;
  byteSize: number;
  cachedAt: string;
};

type CachedCompanyLogoMetadataV2 = {
  version: 2;
  sourceUri: string;
  mimeType: CachedCompanyLogoMimeType;
  byteSize: number;
  cachedAt: string;
  fileName: string;
};

type CachedCompanyLogoMetadata = CachedCompanyLogoMetadataV1 | CachedCompanyLogoMetadataV2;

export type CacheCompanyLogoForOfflineInput = {
  scopeKey: string;
  logoUri?: string | null;
  apiUrl: string;
};

type ParsedImage = {
  mimeType: CachedCompanyLogoMimeType;
  base64: string;
  byteSize: number;
};

const inFlight = new Map<string, Promise<string | null>>();
let cachedFileGeneration = 0;

function cacheDirectory(): string | null {
  return FileSystem.documentDirectory
    ? `${FileSystem.documentDirectory}${CACHE_DIRECTORY_NAME}/`
    : null;
}

function safeScopeSegment(scopeKey: string): string | null {
  const scope = scopeKey.trim();
  if (!scope) return null;
  try {
    return encodeURIComponent(scope).replace(/%/g, '_');
  } catch {
    return null;
  }
}

function legacyCachedFileUri(scopeKey: string): string | null {
  const directory = cacheDirectory();
  const scope = safeScopeSegment(scopeKey);
  return directory && scope ? `${directory}logo-${scope}.bin` : null;
}

function generatedCachedFileName(scopeKey: string): string | null {
  const scope = safeScopeSegment(scopeKey);
  if (!scope) return null;
  cachedFileGeneration = (cachedFileGeneration + 1) % Number.MAX_SAFE_INTEGER;
  return `logo-${scope}-${Date.now().toString(36)}-${cachedFileGeneration.toString(36)}.bin`;
}

function metadataFileUri(scopeKey: string, metadata: CachedCompanyLogoMetadata): string | null {
  if (metadata.version === 1) return legacyCachedFileUri(scopeKey);
  const directory = cacheDirectory();
  const scope = safeScopeSegment(scopeKey);
  const prefix = scope ? `logo-${scope}-` : null;
  if (!directory || !prefix || !metadata.fileName.startsWith(prefix)) return null;
  const suffix = metadata.fileName.slice(prefix.length);
  return /^[a-z0-9]+-[a-z0-9]+\.bin$/.test(suffix) ? `${directory}${metadata.fileName}` : null;
}

function temporaryFileUri(scopeKey: string): string | null {
  const directory = FileSystem.cacheDirectory;
  const scope = safeScopeSegment(scopeKey);
  return directory && scope ? `${directory}company-logo-${scope}.download` : null;
}

function normalizeMimeType(value: string | null | undefined): CachedCompanyLogoMimeType | null {
  const mime = value?.split(';', 1)[0]?.trim().toLocaleLowerCase();
  if (mime === 'image/jpg') return 'image/jpeg';
  if (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/gif' ||
    mime === 'image/webp'
  ) {
    return mime;
  }
  return null;
}

function decodeBase64Prefix(base64: string, maximumBytes = 16): number[] | null {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const bytes: number[] = [];
  let bits = 0;
  let bitCount = 0;

  for (const character of base64) {
    if (character === '=') break;
    const value = alphabet.indexOf(character);
    if (value < 0) return null;
    bits = bits * 64 + value;
    bitCount += 6;
    while (bitCount >= 8) {
      bitCount -= 8;
      bytes.push(Math.floor(bits / 2 ** bitCount) & 0xff);
      bits %= 2 ** bitCount;
      if (bytes.length >= maximumBytes) return bytes;
    }
  }

  return bytes;
}

function bytesEqual(
  bytes: readonly number[],
  offset: number,
  expected: readonly number[],
): boolean {
  return expected.every((value, index) => bytes[offset + index] === value);
}

function detectImageMimeType(base64: string): CachedCompanyLogoMimeType | null {
  const bytes = decodeBase64Prefix(base64);
  if (!bytes) return null;
  if (bytesEqual(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (bytesEqual(bytes, 0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (
    bytesEqual(bytes, 0, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
    bytesEqual(bytes, 0, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
  )
    return 'image/gif';
  if (
    bytesEqual(bytes, 0, [0x52, 0x49, 0x46, 0x46]) &&
    bytesEqual(bytes, 8, [0x57, 0x45, 0x42, 0x50])
  )
    return 'image/webp';
  return null;
}

function decodedBase64Size(base64: string): number | null {
  if (!base64 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return (base64.length / 4) * 3 - padding;
}

function parsedImage(base64Value: string, declaredMimeType?: string | null): ParsedImage | null {
  const base64 = base64Value.replace(/\s/g, '');
  const byteSize = decodedBase64Size(base64);
  if (byteSize === null || byteSize <= 0 || byteSize > MAX_CACHED_COMPANY_LOGO_BYTES) return null;

  const detectedMimeType = detectImageMimeType(base64);
  const declared = declaredMimeType ? normalizeMimeType(declaredMimeType) : null;
  if (!detectedMimeType || (declaredMimeType && (!declared || declared !== detectedMimeType)))
    return null;
  return { mimeType: detectedMimeType, base64, byteSize };
}

function parseImageDataUri(uri: string): ParsedImage | null {
  const match = /^data:([^;,]+);base64,([\s\S]+)$/i.exec(uri.trim());
  if (!match) return null;
  return parsedImage(match[2], match[1]);
}

function isCachedMetadata(value: unknown): value is CachedCompanyLogoMetadata {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const metadata = value as Partial<CachedCompanyLogoMetadata>;
  const commonFieldsAreValid =
    (metadata.version === 1 || metadata.version === 2) &&
    typeof metadata.sourceUri === 'string' &&
    normalizeMimeType(metadata.mimeType) === metadata.mimeType &&
    typeof metadata.byteSize === 'number' &&
    metadata.byteSize > 0 &&
    metadata.byteSize <= MAX_CACHED_COMPANY_LOGO_BYTES &&
    typeof metadata.cachedAt === 'string';
  if (!commonFieldsAreValid) return false;
  return metadata.version === 1
    || ('fileName' in metadata && typeof metadata.fileName === 'string');
}

async function readCachedCompanyLogo(scopeKey: string): Promise<{
  dataUri: string;
  fileUri: string;
  metadata: CachedCompanyLogoMetadata;
} | null> {
  try {
    const metadataValue = await loadMeta<unknown>(scopeKey, CACHE_META_KEY);
    if (!isCachedMetadata(metadataValue)) return null;
    const fileUri = metadataFileUri(scopeKey, metadataValue);
    if (!fileUri) return null;
    const info = await FileSystem.getInfoAsync(fileUri);
    if (
      !info.exists ||
      info.isDirectory ||
      info.size <= 0 ||
      info.size > MAX_CACHED_COMPANY_LOGO_BYTES ||
      info.size !== metadataValue.byteSize
    )
      return null;

    const base64 = await FileSystem.readAsStringAsync(fileUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const image = parsedImage(base64, metadataValue.mimeType);
    if (!image || image.byteSize !== metadataValue.byteSize) return null;
    return {
      dataUri: `data:${image.mimeType};base64,${image.base64}`,
      fileUri,
      metadata: metadataValue,
    };
  } catch {
    return null;
  }
}

/** Returns a validated, print-safe raster data URI, or null when unavailable. */
export async function loadCachedCompanyLogoDataUri(scopeKey: string): Promise<string | null> {
  return (await readCachedCompanyLogo(scopeKey))?.dataUri ?? null;
}

async function persistImage(
  scopeKey: string,
  sourceUri: string,
  image: ParsedImage,
  previousFileUri?: string,
): Promise<string | null> {
  const directory = cacheDirectory();
  const fileName = generatedCachedFileName(scopeKey);
  if (!directory || !fileName) return null;
  const stagedFileUri = `${directory}${fileName}`;

  try {
    await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
    await FileSystem.writeAsStringAsync(stagedFileUri, image.base64, {
      encoding: FileSystem.EncodingType.Base64,
    });

    // Verify the staged generation before metadata makes it the active file.
    const stagedInfo = await FileSystem.getInfoAsync(stagedFileUri);
    if (!stagedInfo.exists || stagedInfo.isDirectory || stagedInfo.size !== image.byteSize)
      throw new Error('Company logo cache staging failed.');
    const stagedBase64 = await FileSystem.readAsStringAsync(stagedFileUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const stagedImage = parsedImage(stagedBase64, image.mimeType);
    if (!stagedImage || stagedImage.byteSize !== image.byteSize) {
      throw new Error('Company logo cache staging validation failed.');
    }

    // Never duplicate an inline image's base64 payload inside SQLite metadata.
    const storedSourceUri = sourceUri.startsWith('data:')
      ? `data:${image.mimeType};base64`
      : sourceUri;
    await saveMeta(scopeKey, CACHE_META_KEY, {
      version: 2,
      sourceUri: storedSourceUri,
      mimeType: stagedImage.mimeType,
      byteSize: stagedImage.byteSize,
      cachedAt: new Date().toISOString(),
      fileName,
    } satisfies CachedCompanyLogoMetadataV2);

    if (previousFileUri && previousFileUri !== stagedFileUri) {
      await FileSystem.deleteAsync(previousFileUri, { idempotent: true }).catch(() => undefined);
    }
    return `data:${stagedImage.mimeType};base64,${stagedImage.base64}`;
  } catch {
    // Metadata still points to the previous generation, so only discard this stage.
    await FileSystem.deleteAsync(stagedFileUri, { idempotent: true }).catch(() => undefined);
    return null;
  }
}

async function clearCachedCompanyLogo(scopeKey: string): Promise<string | null> {
  const existing = await readCachedCompanyLogo(scopeKey);

  try {
    // Clear metadata first. If this fails, the still-valid file remains loadable.
    await saveMeta(scopeKey, CACHE_META_KEY, null);
  } catch {
    return existing?.dataUri ?? null;
  }

  const directory = cacheDirectory();
  const scope = safeScopeSegment(scopeKey);
  const filesToDelete = new Set<string>();
  const legacyFileUri = legacyCachedFileUri(scopeKey);
  if (legacyFileUri) filesToDelete.add(legacyFileUri);
  if (existing?.fileUri) filesToDelete.add(existing.fileUri);

  if (directory && scope) {
    try {
      const entries = await FileSystem.readDirectoryAsync(directory);
      const prefix = `logo-${scope}-`;
      for (const entry of entries) {
        if (entry.startsWith(prefix) && entry.endsWith('.bin')) {
          filesToDelete.add(`${directory}${entry}`);
        }
      }
    } catch {
      // The directory can be absent; known active paths are still cleared below.
    }
  }

  await Promise.all(
    Array.from(filesToDelete, (fileUri) =>
      FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => undefined),
    ),
  );
  return null;
}

async function downloadImage(scopeKey: string, sourceUri: string): Promise<ParsedImage | null> {
  const fileUri = temporaryFileUri(scopeKey);
  if (!fileUri) return null;

  try {
    const result = await FileSystem.downloadAsync(sourceUri, fileUri);
    if (result.status < 200 || result.status >= 300) return null;
    const info = await FileSystem.getInfoAsync(result.uri);
    if (
      !info.exists ||
      info.isDirectory ||
      info.size <= 0 ||
      info.size > MAX_CACHED_COMPANY_LOGO_BYTES
    ) {
      return null;
    }
    const base64 = await FileSystem.readAsStringAsync(result.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const headerMimeType = Object.entries(result.headers).find(
      ([name]) => name.toLocaleLowerCase() === 'content-type',
    )?.[1];
    const image = parsedImage(base64, result.mimeType ?? headerMimeType);
    return image?.byteSize === info.size ? image : null;
  } catch {
    return null;
  } finally {
    await FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => undefined);
  }
}

async function cacheCompanyLogo(
  input: CacheCompanyLogoForOfflineInput,
  normalizedUri: string,
): Promise<string | null> {
  const existing = await readCachedCompanyLogo(input.scopeKey);
  if (!normalizedUri.startsWith('data:') && existing?.metadata.sourceUri === normalizedUri)
    return existing.dataUri;

  try {
    const image = normalizedUri.startsWith('data:')
      ? parseImageDataUri(normalizedUri)
      : /^https?:\/\//i.test(normalizedUri)
        ? await downloadImage(input.scopeKey, normalizedUri)
        : null;
    if (!image) return existing?.dataUri ?? null;
    return (
      (await persistImage(input.scopeKey, normalizedUri, image, existing?.fileUri)) ??
      existing?.dataUri ??
      null
    );
  } catch {
    return existing?.dataUri ?? null;
  }
}

/**
 * Opportunistically refreshes a tenant-scoped logo cache. Network, storage,
 * malformed-image, and size-limit failures deliberately fall back to the last
 * valid cached image so invoice preview is never blocked while offline.
 */
export async function cacheCompanyLogoForOffline(
  input: CacheCompanyLogoForOfflineInput,
): Promise<string | null> {
  if (!input.scopeKey.trim()) return null;
  if (input.logoUri === undefined) return loadCachedCompanyLogoDataUri(input.scopeKey);

  const logoUri = input.logoUri?.trim();
  const task = logoUri
    ? async () => {
        const normalizedUri = normalizeCompanyLogoUrl(logoUri, input.apiUrl);
        return normalizedUri
          ? cacheCompanyLogo(input, normalizedUri)
          : loadCachedCompanyLogoDataUri(input.scopeKey);
      }
    : () => clearCachedCompanyLogo(input.scopeKey);

  // Serialize changes for a scope so shared staging/download paths cannot race.
  const previous = inFlight.get(input.scopeKey);
  const operation = (async () => {
    await previous?.catch(() => null);
    return task();
  })();
  inFlight.set(input.scopeKey, operation);

  try {
    return await operation;
  } finally {
    if (inFlight.get(input.scopeKey) === operation) inFlight.delete(input.scopeKey);
  }
}
