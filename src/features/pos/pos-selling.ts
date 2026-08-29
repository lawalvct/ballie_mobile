import type { LocalRecord } from '@/database/repository';
import { recordName } from '@/features/records/record-config';
import { normalizeMediaUrl } from '@/utils/media-url';

export type PosProductFilter = 'all' | 'featured' | `category:${string}`;
export type PosStockTone = 'healthy' | 'low' | 'empty' | 'untracked';
export type PosStockSnapshot = {
  id: string | number;
  sync_uuid?: string | null;
  current_stock: number;
};

function enabled(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true';
}

function mediaRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function storagePath(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const path = value.trim();
  if (/^(https?:|data:|file:|content:)/i.test(path) || /^\/?storage\//i.test(path)) {
    return path;
  }
  return `/storage/${path.replace(/^\/+/, '')}`;
}

function mediaValues(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  const media = mediaRecord(value);
  if (!media) return [];

  return [media.image_url, media.url, media.image, storagePath(media.image_path)].filter(
    (candidate): candidate is string => typeof candidate === 'string' && Boolean(candidate.trim()),
  );
}

function nestedMediaValues(data: Record<string, unknown>): string[] {
  const entries = [data.images, data.gallery_images]
    .flatMap((value) => (Array.isArray(value) ? value : []))
    .map(mediaRecord)
    .filter((value): value is Record<string, unknown> => value !== null)
    .sort((left, right) => {
      const primaryDifference =
        Number(enabled(right.is_primary)) - Number(enabled(left.is_primary));
      if (primaryDifference) return primaryDifference;
      return Number(left.sort_order ?? 0) - Number(right.sort_order ?? 0);
    });

  return entries.flatMap(mediaValues);
}

export function posProductPrice(product: LocalRecord): number {
  const value = Number(
    product.data.sales_rate ?? product.data.selling_price ?? product.data.mrp ?? 0,
  );
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function posProductImageUris(
  product: LocalRecord,
  queuedPrimaryUri?: string,
  apiUrl = '',
): string[] {
  const uris: string[] = [];
  const candidates = [
    queuedPrimaryUri,
    product.data.image_url,
    product.data.primary_image_url,
    ...mediaValues(product.data.primary_image),
    ...mediaValues(product.data.image),
    storagePath(product.data.image_path),
    ...nestedMediaValues(product.data),
  ];

  for (const value of candidates) {
    if (typeof value !== 'string') continue;
    const uri = normalizeMediaUrl(value, apiUrl);
    if (uri && !uris.includes(uri)) uris.push(uri);
  }
  return uris;
}

export function posProductImageUri(
  product: LocalRecord,
  queuedPrimaryUri?: string,
  apiUrl = '',
): string | null {
  return posProductImageUris(product, queuedPrimaryUri, apiUrl)[0] ?? null;
}

export function posCategoryRecordId(category: LocalRecord): string {
  return String(category.serverId ?? category.data.id ?? category.syncUuid);
}

export function posProductCategoryId(product: LocalRecord): string | null {
  const value = product.data.category_id ?? product.data.product_category_id;
  return value == null || String(value).trim() === '' ? null : String(value);
}

export function filterPosProducts(
  products: LocalRecord[],
  search: string,
  filter: PosProductFilter,
): LocalRecord[] {
  const query = search.trim().toLocaleLowerCase();
  return products.filter((product) => {
    const matchesSearch =
      !query ||
      `${recordName('products', product.data)} ${product.data.sku ?? ''} ${product.data.barcode ?? ''}`
        .toLocaleLowerCase()
        .includes(query);
    if (!matchesSearch) return false;
    if (filter === 'featured') return enabled(product.data.is_featured);
    if (filter.startsWith('category:')) {
      return posProductCategoryId(product) === filter.slice('category:'.length);
    }
    return true;
  });
}

export function findPosProductByBarcode(
  products: LocalRecord[],
  scannedValue: string,
): LocalRecord | null {
  const normalized = scannedValue.trim().toLocaleLowerCase();
  if (!normalized) return null;
  return (
    products.find((product) =>
      [product.data.barcode, product.data.sku].some(
        (value) =>
          String(value ?? '')
            .trim()
            .toLocaleLowerCase() === normalized,
      ),
    ) ?? null
  );
}

export function posProductStock(product: LocalRecord): {
  quantity: number | null;
  label: string;
  tone: PosStockTone;
} {
  if (product.data.maintain_stock === false) {
    return { quantity: null, label: 'Not tracked', tone: 'untracked' };
  }

  const raw = Number(product.data.current_stock ?? product.data.stock_quantity ?? 0);
  const quantity = Number.isFinite(raw) ? raw : 0;
  const label = `${quantity.toLocaleString()} available`;
  if (quantity < 0)
    return { quantity, label: `${quantity.toLocaleString()} in stock`, tone: 'empty' };
  if (quantity === 0) return { quantity, label: 'Out of stock', tone: 'empty' };
  if (quantity <= 10) return { quantity, label, tone: 'low' };
  return { quantity, label, tone: 'healthy' };
}

export function applyPosCartStock(
  products: LocalRecord[],
  cart: { product: LocalRecord; quantity: number }[],
): LocalRecord[] {
  const soldBySyncUuid = new Map<string, number>();
  for (const line of cart) {
    soldBySyncUuid.set(
      line.product.syncUuid,
      (soldBySyncUuid.get(line.product.syncUuid) ?? 0) + line.quantity,
    );
  }

  return products.map((product) => {
    const sold = soldBySyncUuid.get(product.syncUuid);
    if (!sold || product.data.maintain_stock === false) return product;
    const current = Number(product.data.current_stock ?? product.data.stock_quantity ?? 0);
    return {
      ...product,
      data: {
        ...product.data,
        current_stock: (Number.isFinite(current) ? current : 0) - sold,
      },
    };
  });
}

export function mergePosStockSnapshot(
  products: LocalRecord[],
  snapshot: PosStockSnapshot[],
): LocalRecord[] {
  const bySyncUuid = new Map(
    snapshot
      .filter((item) => typeof item.sync_uuid === 'string' && item.sync_uuid)
      .map((item) => [item.sync_uuid as string, item.current_stock]),
  );
  const byServerId = new Map(snapshot.map((item) => [String(item.id), item.current_stock]));

  return products.map((product) => {
    const stock =
      bySyncUuid.get(product.syncUuid) ??
      byServerId.get(String(product.serverId ?? product.data.id ?? ''));
    if (stock === undefined) return product;
    return { ...product, data: { ...product.data, current_stock: stock } };
  });
}

export function posCartQuantity(cart: { product: LocalRecord; quantity: number }[]): number {
  return cart.reduce((sum, line) => sum + line.quantity, 0);
}
