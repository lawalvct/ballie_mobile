import { useLocalSearchParams } from 'expo-router';

import { ProductCategoryFormScreen } from '@/features/inventory/ProductCategoryFormScreen';
import { ProductFormScreen } from '@/features/inventory/ProductFormScreen';
import { RecordFormScreen } from '@/features/records/RecordFormScreen';

export default function InventoryRecordFormRoute() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  if (kind === 'products') return <ProductFormScreen />;
  if (kind === 'product_categories') return <ProductCategoryFormScreen />;
  return <RecordFormScreen />;
}
