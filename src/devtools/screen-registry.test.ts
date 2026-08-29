import { absoluteSourcePath, createAiScreenContext, resolveDevScreen } from './screen-registry';

describe('development screen registry', () => {
  it('resolves a tab screen to its route and implementation files', () => {
    const screen = resolveDevScreen('(tabs)/accounting', '/accounting');

    expect(screen.name).toBe('Accounting');
    expect(screen.routeFile).toBe('src/app/(tabs)/accounting.tsx');
    expect(screen.screen).toEqual({
      name: 'AccountingScreen',
      file: 'src/features/accounting/AccountingScreen.tsx',
    });
  });

  it('uses CRM names for the relationship module route and implementation', () => {
    const screen = resolveDevScreen('(tabs)/crm', '/crm');

    expect(screen.name).toBe('CRM');
    expect(screen.routeFile).toBe('src/app/(tabs)/crm.tsx');
    expect(screen.screen).toEqual({
      name: 'CrmScreen',
      file: 'src/features/crm/CrmScreen.tsx',
    });
  });

  it('resolves the CRM report route to its implementation', () => {
    const screen = resolveDevScreen('crm/reports', '/crm/reports');

    expect(screen.name).toBe('CRM report');
    expect(screen.routeFile).toBe('src/app/crm/reports/index.tsx');
    expect(screen.screen).toEqual({
      name: 'CrmReportScreen',
      file: 'src/features/crm/CrmReportScreen.tsx',
    });
  });

  it('uses the current dynamic route value in the display name', () => {
    expect(resolveDevScreen('documents/[kind]', '/documents/sales-invoices').name).toBe(
      'Sales Invoices',
    );
    expect(resolveDevScreen('reports/[key]', '/reports/profit-and-loss').name).toBe(
      'Profit And Loss report',
    );
  });

  it('keeps stock locations, physical stock and inventory reports under Inventory', () => {
    expect(
      resolveDevScreen('inventory/stock-locations', '/inventory/stock-locations').screen,
    ).toEqual({
      name: 'StockLocationsScreen',
      file: 'src/features/inventory/StockLocationsScreen.tsx',
    });
    expect(
      resolveDevScreen('inventory/physical-stock', '/inventory/physical-stock').screen,
    ).toEqual({
      name: 'PhysicalStockScreen',
      file: 'src/features/inventory/PhysicalStockScreen.tsx',
    });
    expect(resolveDevScreen('inventory/reports', '/inventory/reports').screen).toEqual({
      name: 'InventoryReportsScreen',
      file: 'src/features/inventory/InventoryReportsScreen.tsx',
    });
  });

  it('creates paste-ready context with absolute Windows file paths', () => {
    const screen = resolveDevScreen('inventory/[kind]/edit', '/inventory/products/edit');
    const context = createAiScreenContext(screen, '/inventory/products/edit', {
      kind: 'products',
    });

    expect(context).toContain('Main component: InventoryRecordFormRoute');
    expect(context).toContain(
      'C:\\laragon\\www\\ballie_mobile\\src\\app\\inventory\\[kind]\\edit.tsx',
    );
    expect(context).toContain(
      'C:\\laragon\\www\\ballie_mobile\\src\\features\\inventory\\ProductFormScreen.tsx',
    );
    expect(context).toContain('- kind: products');
    expect(context).toContain('Requested change:');
    expect(absoluteSourcePath('src/app/index.tsx')).toBe(
      'C:\\laragon\\www\\ballie_mobile\\src\\app\\index.tsx',
    );
  });
});
