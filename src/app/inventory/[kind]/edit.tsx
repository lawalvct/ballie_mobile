import { useLocalSearchParams } from 'expo-router';

import { ProductFormScreen } from '@/features/inventory/ProductFormScreen';
import { RecordFormScreen } from '@/features/records/RecordFormScreen';

export default function InventoryRecordFormRoute() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  return kind === 'products' ? <ProductFormScreen /> : <RecordFormScreen />;
}
