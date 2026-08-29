import { ReportsScreen } from '@/features/reports/ReportsScreen';

/** Keeps Inventory navigation limited to reports classified as inventory reports. */
export function InventoryReportsScreen() {
  return <ReportsScreen moduleOverride="inventory" reportBasePath="/inventory/reports" />;
}
