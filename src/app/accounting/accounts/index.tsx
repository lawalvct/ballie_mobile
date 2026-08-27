import { useLocalSearchParams } from 'expo-router';

import { LedgerAccountCreateScreen } from '@/features/accounting/LedgerAccountCreateScreen';
import { LedgerAccountDetailScreen } from '@/features/accounting/LedgerAccountDetailScreen';
import { LedgerAccountsScreen } from '@/features/accounting/LedgerAccountsScreen';
import { LedgerStatementScreen } from '@/features/accounting/LedgerStatementScreen';

function routeValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export default function LedgerAccountsRoute() {
  const params = useLocalSearchParams<{ id?: string | string[]; mode?: string | string[] }>();
  if (routeValue(params.mode) === 'create') return <LedgerAccountCreateScreen />;
  if (routeValue(params.mode) === 'statement' && routeValue(params.id))
    return <LedgerStatementScreen />;
  if (routeValue(params.id)) return <LedgerAccountDetailScreen />;
  return <LedgerAccountsScreen />;
}
