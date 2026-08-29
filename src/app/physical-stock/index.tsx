import { Redirect, type Href } from 'expo-router';

export default function LegacyPhysicalStockRoute() {
  return <Redirect href={'/inventory/physical-stock' as Href} />;
}
