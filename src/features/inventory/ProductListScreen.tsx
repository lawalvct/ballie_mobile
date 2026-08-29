import { RecordListScreen } from '@/features/records/RecordListScreen';

/** Inventory-owned catalogue entry point for products and services. */
export function ProductListScreen() {
  return <RecordListScreen kindOverride="products" />;
}
