import {
  isModuleEnabled,
  primaryBusinessTab,
  showInventoryInMore,
} from '@/features/shared/module-visibility';

describe('module visibility', () => {
  it('keeps CRM in navigation and places Inventory in More when both are enabled', () => {
    const modules = ['crm', 'inventory'];

    expect(primaryBusinessTab(modules)).toBe('crm');
    expect(showInventoryInMore(modules)).toBe(true);
  });

  it('moves Inventory into navigation when CRM is disabled', () => {
    const modules = ['inventory', 'pos'];

    expect(primaryBusinessTab(modules)).toBe('inventory');
    expect(showInventoryInMore(modules)).toBe(false);
  });

  it('hides the optional business tab when neither module is enabled', () => {
    expect(primaryBusinessTab(['payroll', 'banking'])).toBeNull();
  });

  it('uses canonical backend keys for projects and tax', () => {
    const modules = ['projects', 'statutory'];

    expect(isModuleEnabled(modules, 'projects')).toBe(true);
    expect(isModuleEnabled(modules, 'project')).toBe(false);
    expect(isModuleEnabled(modules, 'statutory')).toBe(true);
    expect(isModuleEnabled(modules, 'tax')).toBe(false);
  });
});
