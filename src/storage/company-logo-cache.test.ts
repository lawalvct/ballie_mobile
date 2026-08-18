import * as FileSystem from 'expo-file-system/legacy';

import { loadMeta, saveMeta } from '@/database/repository';
import {
  cacheCompanyLogoForOffline,
  loadCachedCompanyLogoDataUri,
  MAX_CACHED_COMPANY_LOGO_BYTES,
} from '@/storage/company-logo-cache';

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///documents/',
  cacheDirectory: 'file:///cache/',
  EncodingType: { Base64: 'base64' },
  deleteAsync: jest.fn(),
  downloadAsync: jest.fn(),
  getInfoAsync: jest.fn(),
  makeDirectoryAsync: jest.fn(),
  readAsStringAsync: jest.fn(),
  readDirectoryAsync: jest.fn(),
  writeAsStringAsync: jest.fn(),
}));

jest.mock('@/database/repository', () => ({
  loadMeta: jest.fn(),
  saveMeta: jest.fn(),
}));

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const PNG_BYTES = 68;
const SCOPE_KEY = 'user:7:tenant:12';
const CACHED_FILE = 'file:///documents/company-branding-v1/logo-user_3A7_3Atenant_3A12.bin';
const TEMP_FILE = 'file:///cache/company-logo-user_3A7_3Atenant_3A12.download';

const fileInfo = (uri: string, size = PNG_BYTES) => ({
  exists: true as const,
  isDirectory: false as const,
  uri,
  size,
  modificationTime: 1,
});

const metadata = (sourceUri = 'https://ballie.co/storage/logos/company.png') => ({
  version: 1 as const,
  sourceUri,
  mimeType: 'image/png' as const,
  byteSize: PNG_BYTES,
  cachedAt: '2026-08-07T12:00:00.000Z',
});

const mockLoadMeta = jest.mocked(loadMeta);
const mockSaveMeta = jest.mocked(saveMeta);
const mockDelete = jest.mocked(FileSystem.deleteAsync);
const mockDownload = jest.mocked(FileSystem.downloadAsync);
const mockGetInfo = jest.mocked(FileSystem.getInfoAsync);
const mockMakeDirectory = jest.mocked(FileSystem.makeDirectoryAsync);
const mockRead = jest.mocked(FileSystem.readAsStringAsync);
const mockReadDirectory = jest.mocked(FileSystem.readDirectoryAsync);
const mockWrite = jest.mocked(FileSystem.writeAsStringAsync);

describe('company logo offline cache', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDelete.mockResolvedValue();
    mockMakeDirectory.mockResolvedValue();
    mockWrite.mockResolvedValue();
    mockSaveMeta.mockResolvedValue();
    mockGetInfo.mockImplementation(async (uri) => fileInfo(uri));
    mockRead.mockResolvedValue(PNG_BASE64);
    mockReadDirectory.mockResolvedValue([]);
  });

  it('loads and validates a tenant-scoped cached image', async () => {
    mockLoadMeta.mockResolvedValue(metadata());
    mockGetInfo.mockResolvedValue(fileInfo(CACHED_FILE));
    mockRead.mockResolvedValue(PNG_BASE64);

    await expect(loadCachedCompanyLogoDataUri(SCOPE_KEY)).resolves.toBe(
      `data:image/png;base64,${PNG_BASE64}`,
    );
    expect(mockGetInfo).toHaveBeenCalledWith(CACHED_FILE);
    expect(mockRead).toHaveBeenCalledWith(CACHED_FILE, { encoding: 'base64' });
  });

  it('returns null instead of failing preview when cached storage is unavailable', async () => {
    mockLoadMeta.mockRejectedValue(new Error('Database unavailable'));

    await expect(loadCachedCompanyLogoDataUri(SCOPE_KEY)).resolves.toBeNull();
  });

  it('rejects corrupt cached bytes even when metadata claims an image MIME', async () => {
    const corrupt = 'bm90IGFuIGltYWdl';
    mockLoadMeta.mockResolvedValue({ ...metadata(), byteSize: 12 });
    mockGetInfo.mockResolvedValue(fileInfo(CACHED_FILE, 12));
    mockRead.mockResolvedValue(corrupt);

    await expect(loadCachedCompanyLogoDataUri(SCOPE_KEY)).resolves.toBeNull();
  });

  it('persists a validated data URI without making a network request', async () => {
    mockLoadMeta.mockResolvedValue(null);

    await expect(
      cacheCompanyLogoForOffline({
        scopeKey: SCOPE_KEY,
        logoUri: `data:image/png;base64,${PNG_BASE64}`,
        apiUrl: 'https://ballie.co/api/v1',
      }),
    ).resolves.toBe(`data:image/png;base64,${PNG_BASE64}`);

    expect(mockDownload).not.toHaveBeenCalled();
    expect(mockMakeDirectory).toHaveBeenCalledWith('file:///documents/company-branding-v1/', {
      intermediates: true,
    });
    expect(mockWrite).toHaveBeenCalledWith(
      expect.stringMatching(
        /^file:\/\/\/documents\/company-branding-v1\/logo-user_3A7_3Atenant_3A12-[a-z0-9]+-[a-z0-9]+\.bin$/,
      ),
      PNG_BASE64,
      { encoding: 'base64' },
    );
    expect(mockSaveMeta).toHaveBeenCalledWith(
      SCOPE_KEY,
      'company-logo-cache-v1',
      expect.objectContaining({
        version: 2,
        sourceUri: 'data:image/png;base64',
        mimeType: 'image/png',
        byteSize: PNG_BYTES,
        fileName: expect.stringMatching(/^logo-user_3A7_3Atenant_3A12-[a-z0-9]+-[a-z0-9]+\.bin$/),
      }),
    );
  });

  it('normalizes and downloads a relative remote logo before caching it', async () => {
    mockLoadMeta.mockResolvedValue(null);
    mockDownload.mockResolvedValue({
      uri: TEMP_FILE,
      status: 200,
      headers: { 'content-type': 'image/png' },
      mimeType: 'image/png',
    });
    mockGetInfo.mockResolvedValue(fileInfo(TEMP_FILE));
    mockRead.mockResolvedValue(PNG_BASE64);

    await expect(
      cacheCompanyLogoForOffline({
        scopeKey: SCOPE_KEY,
        logoUri: '/storage/logos/company.png',
        apiUrl: 'https://ballie.co/api/v1',
      }),
    ).resolves.toBe(`data:image/png;base64,${PNG_BASE64}`);

    expect(mockDownload).toHaveBeenCalledWith(
      'https://ballie.co/storage/logos/company.png',
      TEMP_FILE,
    );
    expect(mockDelete).toHaveBeenCalledWith(TEMP_FILE, { idempotent: true });
    expect(mockSaveMeta).toHaveBeenCalledWith(
      SCOPE_KEY,
      'company-logo-cache-v1',
      expect.objectContaining({ sourceUri: 'https://ballie.co/storage/logos/company.png' }),
    );
  });

  it('rejects a non-image response even if its bytes happen to be a PNG', async () => {
    mockLoadMeta.mockResolvedValue(null);
    mockDownload.mockResolvedValue({
      uri: TEMP_FILE,
      status: 200,
      headers: { 'content-type': 'text/html' },
      mimeType: 'text/html',
    });
    mockGetInfo.mockResolvedValue(fileInfo(TEMP_FILE));
    mockRead.mockResolvedValue(PNG_BASE64);

    await expect(
      cacheCompanyLogoForOffline({
        scopeKey: SCOPE_KEY,
        logoUri: 'https://ballie.co/login',
        apiUrl: 'https://ballie.co/api/v1',
      }),
    ).resolves.toBeNull();
    expect(mockWrite).not.toHaveBeenCalled();
    expect(mockSaveMeta).not.toHaveBeenCalled();
  });

  it('discards oversized downloads before reading them into memory', async () => {
    mockLoadMeta.mockResolvedValue(null);
    mockDownload.mockResolvedValue({
      uri: TEMP_FILE,
      status: 200,
      headers: { 'content-type': 'image/png' },
      mimeType: 'image/png',
    });
    mockGetInfo.mockResolvedValue(fileInfo(TEMP_FILE, MAX_CACHED_COMPANY_LOGO_BYTES + 1));

    await expect(
      cacheCompanyLogoForOffline({
        scopeKey: SCOPE_KEY,
        logoUri: 'https://ballie.co/storage/logos/too-large.png',
        apiUrl: 'https://ballie.co/api/v1',
      }),
    ).resolves.toBeNull();
    expect(mockRead).not.toHaveBeenCalled();
    expect(mockDelete).toHaveBeenCalledWith(TEMP_FILE, { idempotent: true });
  });

  it('falls back to the previous cached logo when an opportunistic refresh is offline', async () => {
    mockLoadMeta.mockResolvedValue(metadata());
    mockGetInfo.mockResolvedValue(fileInfo(CACHED_FILE));
    mockRead.mockResolvedValue(PNG_BASE64);
    mockDownload.mockRejectedValue(new Error('Offline'));

    await expect(
      cacheCompanyLogoForOffline({
        scopeKey: SCOPE_KEY,
        logoUri: 'https://cdn.example.com/new-logo.png',
        apiUrl: 'https://ballie.co/api/v1',
      }),
    ).resolves.toBe(`data:image/png;base64,${PNG_BASE64}`);
    expect(mockSaveMeta).not.toHaveBeenCalled();
  });

  it('preserves the previous file and metadata when replacement metadata cannot be committed', async () => {
    mockLoadMeta.mockResolvedValue(metadata());
    mockDownload.mockResolvedValue({
      uri: TEMP_FILE,
      status: 200,
      headers: { 'content-type': 'image/png' },
      mimeType: 'image/png',
    });
    mockSaveMeta.mockRejectedValueOnce(new Error('Database unavailable'));

    await expect(
      cacheCompanyLogoForOffline({
        scopeKey: SCOPE_KEY,
        logoUri: 'https://cdn.example.com/new-logo.png',
        apiUrl: 'https://ballie.co/api/v1',
      }),
    ).resolves.toBe(`data:image/png;base64,${PNG_BASE64}`);

    const stagedFile = mockWrite.mock.calls[0]?.[0];
    expect(stagedFile).toEqual(expect.stringContaining('company-branding-v1/logo-'));
    expect(mockDelete).toHaveBeenCalledWith(TEMP_FILE, { idempotent: true });
    expect(mockDelete).toHaveBeenCalledWith(stagedFile, { idempotent: true });
    expect(mockDelete).not.toHaveBeenCalledWith(CACHED_FILE, expect.anything());
  });

  it('returns the existing cache when the logo URI is unknown', async () => {
    mockLoadMeta.mockResolvedValue(metadata());

    await expect(
      cacheCompanyLogoForOffline({
        scopeKey: SCOPE_KEY,
        logoUri: undefined,
        apiUrl: 'https://ballie.co/api/v1',
      }),
    ).resolves.toBe(`data:image/png;base64,${PNG_BASE64}`);
    expect(mockDownload).not.toHaveBeenCalled();
    expect(mockSaveMeta).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it.each([null, '   '])(
    'clears the scoped cache for an explicitly removed logo (%p)',
    async (logoUri) => {
      mockLoadMeta.mockResolvedValue(metadata());
      mockReadDirectory.mockResolvedValue([
        'logo-user_3A7_3Atenant_3A12-old-1.bin',
        'logo-user_3A8_3Atenant_3A12-other-1.bin',
      ]);

      await expect(
        cacheCompanyLogoForOffline({
          scopeKey: SCOPE_KEY,
          logoUri,
          apiUrl: 'https://ballie.co/api/v1',
        }),
      ).resolves.toBeNull();

      expect(mockSaveMeta).toHaveBeenCalledWith(SCOPE_KEY, 'company-logo-cache-v1', null);
      expect(mockDelete).toHaveBeenCalledWith(CACHED_FILE, { idempotent: true });
      expect(mockDelete).toHaveBeenCalledWith(
        'file:///documents/company-branding-v1/logo-user_3A7_3Atenant_3A12-old-1.bin',
        { idempotent: true },
      );
      expect(mockDelete).not.toHaveBeenCalledWith(
        'file:///documents/company-branding-v1/logo-user_3A8_3Atenant_3A12-other-1.bin',
        expect.anything(),
      );
      expect(mockDownload).not.toHaveBeenCalled();
    },
  );

  it('keeps the valid cache file when explicit removal cannot clear metadata', async () => {
    mockLoadMeta.mockResolvedValue(metadata());
    mockSaveMeta.mockRejectedValueOnce(new Error('Database unavailable'));

    await expect(
      cacheCompanyLogoForOffline({
        scopeKey: SCOPE_KEY,
        logoUri: null,
        apiUrl: 'https://ballie.co/api/v1',
      }),
    ).resolves.toBe(`data:image/png;base64,${PNG_BASE64}`);

    expect(mockDelete).not.toHaveBeenCalled();
  });
});
