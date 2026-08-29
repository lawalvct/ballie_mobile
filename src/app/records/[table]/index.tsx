import { Redirect, type Href, useLocalSearchParams } from 'expo-router';

import { RecordsListScreen } from '@/features/records/RecordsListScreen';

export default function RecordsRoute() {
  const { table } = useLocalSearchParams<{ table?: string }>();
  if (table === 'ledger_accounts') return <Redirect href={'/accounting/accounts' as Href} />;
  if (table === 'stock_locations') {
    return <Redirect href={'/inventory/stock-locations' as Href} />;
  }
  return <RecordsListScreen />;
}
