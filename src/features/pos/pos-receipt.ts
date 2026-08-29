import type { LocalSyncStatus } from '@/database/repository';

export function posReceiptStatusLabel(status: LocalSyncStatus): string {
  if (status === 'synced') return 'Synced';
  if (status === 'failed') return 'Sync failed';
  if (status === 'conflict') return 'Review needed';
  return 'Pending sync';
}

export function concisePosSyncError(error: string | null, itemNames: string[]): string | null {
  if (!error) return null;

  const primaryMessage = error.split('|')[0]?.trim() ?? '';
  const stockFailure = primaryMessage.match(
    /insufficient stock for (?:product #[^.]+|(.+?))\.\s*available:\s*([\d.,-]+)/i,
  );
  if (stockFailure) {
    const itemName = stockFailure[1]?.trim() || (itemNames.length === 1 ? itemNames[0] : 'an item');
    return `Insufficient stock for ${itemName}. Available: ${stockFailure[2]}.`;
  }

  return primaryMessage || 'This sale needs attention before it can sync.';
}
