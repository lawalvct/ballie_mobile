import { Redirect, useLocalSearchParams, type Href } from 'expo-router';

import { isRecordKind } from '@/features/records/record-config';

function routeValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export default function LegacyRecordListRedirect() {
  const params = useLocalSearchParams<{ kind?: string | string[] }>();
  const kind = routeValue(params.kind);

  if (!isRecordKind(kind)) return <Redirect href="/(tabs)" />;

  const pathname = kind === 'customers' || kind === 'vendors' ? '/crm/[kind]' : '/inventory/[kind]';

  return <Redirect href={{ pathname, params: { kind } } as unknown as Href} />;
}
