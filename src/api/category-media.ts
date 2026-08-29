import { apiClient, tenantApiPath } from '@/api/client';
import type { CategoryImageOutboxItem } from '@/database/category-image-outbox';
import type { ApiEnvelope } from '@/types/api';

export type CategoryImageUploadResponse = {
  client_media_uuid: string;
  image_url: string;
  server_version?: number | null;
  updated_at?: string | null;
};

export async function uploadCategoryImage(input: {
  tenantSlug: string;
  item: CategoryImageOutboxItem;
}): Promise<CategoryImageUploadResponse> {
  const form = new FormData();
  form.append('client_media_uuid', input.item.clientMediaUuid);
  form.append('image', {
    uri: input.item.localUri,
    name: input.item.fileName,
    type: input.item.mimeType,
  } as unknown as Blob);
  const response = await apiClient.post<ApiEnvelope<CategoryImageUploadResponse>>(
    tenantApiPath(
      input.tenantSlug,
      `inventory/categories/${encodeURIComponent(input.item.categorySyncUuid)}/media`,
    ),
    form,
    { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60_000 },
  );
  return response.data.data;
}
