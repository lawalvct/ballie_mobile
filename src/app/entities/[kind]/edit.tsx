import { Redirect, useLocalSearchParams, type Href } from 'expo-router';

import { isRecordKind } from '@/features/records/record-config';

function routeValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export default function LegacyRecordFormRedirect() {
  const params = useLocalSearchParams<{
    kind?: string | string[];
    syncUuid?: string | string[];
  }>();
  const kind = routeValue(params.kind);
  const syncUuid = routeValue(params.syncUuid);

  if (!isRecordKind(kind)) return <Redirect href="/(tabs)" />;

  const pathname =
    kind === 'customers' || kind === 'vendors' ? '/crm/[kind]/edit' : '/inventory/[kind]/edit';

  return <Redirect href={{ pathname, params: syncUuid ? { kind, syncUuid } : { kind } } as Href} />;
}
