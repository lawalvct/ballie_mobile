import { RecordsListScreen } from '@/features/records/RecordsListScreen';

/** Inventory-owned, offline stock-location reference list. */
export function StockLocationsScreen() {
  return <RecordsListScreen tableOverride="stock_locations" />;
}
