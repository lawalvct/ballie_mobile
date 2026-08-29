import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export const MAX_PRODUCT_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_PRODUCT_GALLERY_IMAGES = 6;

export type ProductMediaRole = 'primary' | 'gallery';

export type ProductMediaDraft = {
  clientMediaUuid: string;
  role: ProductMediaRole;
  uri: string;
  fileName: string;
  mimeType: 'image/jpeg';
  byteSize: number;
  width: number;
  height: number;
};

async function imageSize(uri: string): Promise<number> {
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;
}

export async function prepareProductImage(
  asset: Pick<ImagePicker.ImagePickerAsset, 'uri' | 'width' | 'height'>,
  role: ProductMediaRole,
  subject = 'product',
): Promise<ProductMediaDraft> {
  const actions = [] as { resize: { width?: number; height?: number } }[];
  if (asset.width > 1600 || asset.height > 1600) {
    actions.push({
      resize: asset.width >= asset.height ? { width: 1600 } : { height: 1600 },
    });
  }

  let lastUri: string | null = null;
  for (const quality of [0.82, 0.7, 0.56, 0.42]) {
    const result = await manipulateAsync(asset.uri, actions, {
      compress: quality,
      format: SaveFormat.JPEG,
    });
    if (lastUri) await FileSystem.deleteAsync(lastUri, { idempotent: true }).catch(() => null);
    lastUri = result.uri;
    const byteSize = await imageSize(result.uri);
    if (byteSize > 0 && byteSize <= MAX_PRODUCT_IMAGE_BYTES) {
      const clientMediaUuid = Crypto.randomUUID();
      return {
        clientMediaUuid,
        role,
        uri: result.uri,
        fileName: `${subject}-${clientMediaUuid}.jpg`,
        mimeType: 'image/jpeg',
        byteSize,
        width: result.width,
        height: result.height,
      };
    }
  }

  if (lastUri) await FileSystem.deleteAsync(lastUri, { idempotent: true }).catch(() => null);
  throw new Error('This photo is still larger than 2 MB after compression. Choose another photo.');
}

export async function takeProductPhoto(
  role: ProductMediaRole,
  subject = 'product',
): Promise<ProductMediaDraft | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new Error(
      `Camera access is needed to photograph a ${subject}. Enable it in device settings.`,
    );
  }
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
  });
  if (result.canceled || !result.assets[0]) return null;
  return await prepareProductImage(result.assets[0], role, subject);
}

export async function chooseProductPhotos(
  role: ProductMediaRole,
  limit = 1,
  subject = 'product',
): Promise<ProductMediaDraft[]> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error(
      `Photo access is needed to choose ${subject} images. Enable it in device settings.`,
    );
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: Math.max(1, limit),
    orderedSelection: limit > 1,
    quality: 1,
  });
  if (result.canceled) return [];

  const drafts: ProductMediaDraft[] = [];
  try {
    for (const asset of result.assets.slice(0, Math.max(1, limit))) {
      drafts.push(await prepareProductImage(asset, role, subject));
    }
    return drafts;
  } catch (error) {
    await Promise.all(drafts.map((draft) => discardProductMediaDraft(draft)));
    throw error;
  }
}

export async function discardProductMediaDraft(draft: ProductMediaDraft): Promise<void> {
  await FileSystem.deleteAsync(draft.uri, { idempotent: true }).catch(() => null);
}
