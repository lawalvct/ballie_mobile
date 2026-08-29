import { useLocalSearchParams } from 'expo-router';

import { ProductListScreen } from '@/features/inventory/ProductListScreen';
import { RecordListScreen } from '@/features/records/RecordListScreen';

export default function InventoryRecordRoute() {
  const { kind } = useLocalSearchParams<{ kind: string }>();

  if (kind === 'products') return <ProductListScreen />;
  return <RecordListScreen />;
}
