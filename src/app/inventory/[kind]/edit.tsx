import { useLocalSearchParams } from 'expo-router';

import { ProductCategoryFormScreen } from '@/features/inventory/ProductCategoryFormScreen';
import { ProductFormScreen } from '@/features/inventory/ProductFormScreen';
import { UnitFormScreen } from '@/features/inventory/UnitFormScreen';
import { RecordFormScreen } from '@/features/records/RecordFormScreen';

export default function InventoryRecordFormRoute() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  if (kind === 'products') return <ProductFormScreen />;
  if (kind === 'product_categories') return <ProductCategoryFormScreen />;
  if (kind === 'units') return <UnitFormScreen />;
  return <RecordFormScreen />;
}
