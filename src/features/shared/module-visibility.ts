export type PrimaryBusinessTab = 'crm' | 'inventory' | null;

export type OptionalBusinessModule =
  'pos' | 'inventory' | 'payroll' | 'projects' | 'banking' | 'ecommerce' | 'statutory' | 'audit';

export function isModuleEnabled(
  enabledModules: readonly string[] | null | undefined,
  module: string,
): boolean {
  return enabledModules?.includes(module) === true;
}

export function primaryBusinessTab(
  enabledModules: readonly string[] | null | undefined,
): PrimaryBusinessTab {
  // Keep the established CRM tab steady while bootstrap data is being restored.
  if (!enabledModules) return 'crm';
  if (enabledModules.includes('crm')) return 'crm';
  if (enabledModules.includes('inventory')) return 'inventory';
  return null;
}

export function showInventoryInMore(enabledModules: readonly string[] | null | undefined): boolean {
  return (
    isModuleEnabled(enabledModules, 'inventory') &&
    primaryBusinessTab(enabledModules) !== 'inventory'
  );
}
