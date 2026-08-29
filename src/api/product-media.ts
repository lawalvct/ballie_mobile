import { apiClient, tenantApiPath } from '@/api/client';
import type { ProductMediaOutboxItem } from '@/database/product-media-outbox';
import type { ApiEnvelope } from '@/types/api';

export type ProductMediaUploadResponse = {
  client_media_uuid: string;
  role: 'primary' | 'gallery';
  image_url: string;
  id?: number | null;
  sort_order?: number | null;
  server_version?: number | null;
  updated_at?: string | null;
};

export async function uploadProductMedia(input: {
  tenantSlug: string;
  item: ProductMediaOutboxItem;
}): Promise<ProductMediaUploadResponse> {
  const form = new FormData();
  form.append('client_media_uuid', input.item.clientMediaUuid);
  form.append('role', input.item.role);
  form.append('sort_order', String(input.item.sortOrder));
  form.append(
    'image',
    {
      uri: input.item.localUri,
      name: input.item.fileName,
      type: input.item.mimeType,
    } as unknown as Blob,
  );
  const response = await apiClient.post<ApiEnvelope<ProductMediaUploadResponse>>(
    tenantApiPath(
      input.tenantSlug,
      `inventory/products/${encodeURIComponent(input.item.productSyncUuid)}/media`,
    ),
    form,
    { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60_000 },
  );
  return response.data.data;
}
