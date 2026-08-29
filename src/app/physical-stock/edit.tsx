import { Redirect, useLocalSearchParams, type Href } from 'expo-router';

export default function LegacyPhysicalStockEditorRoute() {
  const { syncUuid } = useLocalSearchParams<{ syncUuid?: string }>();
  return (
    <Redirect
      href={
        {
          pathname: '/inventory/physical-stock/edit',
          params: syncUuid ? { syncUuid } : undefined,
        } as Href
      }
    />
  );
}
