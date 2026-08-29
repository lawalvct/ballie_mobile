export type DevSourceFile = {
  name: string;
  file: string;
};

export type DevScreenInfo = {
  name: string;
  routeKey: string;
  routeFile: string;
  screen: DevSourceFile;
  components: DevSourceFile[];
};

export type DevRouteParams = Record<string, string | string[] | undefined>;

type ScreenDefinition = Omit<DevScreenInfo, 'name'> & {
  name: string | ((pathname: string) => string);
};

const WORKSPACE_ROOT = 'C:\\laragon\\www\\ballie_mobile';

const component = (name: string, file: string): DevSourceFile => ({ name, file });

const ui = {
  screen: component('Screen', 'src/components/ui/Screen.tsx'),
  header: component('AppHeader', 'src/components/ui/AppHeader.tsx'),
  button: component('Button', 'src/components/ui/Button.tsx'),
  field: component('FormField', 'src/components/ui/FormField.tsx'),
  syncBadge: component('SyncStatusBadge', 'src/components/sync/SyncStatusBadge.tsx'),
  syncPill: component('SyncPill', 'src/components/sync/SyncPill.tsx'),
  companyLogo: component('ConnectedCompanyLogo', 'src/components/company/ConnectedCompanyLogo.tsx'),
  actionGrid: component('ActionGrid', 'src/features/shared/ActionGrid.tsx'),
};

function pathPart(pathname: string, offsetFromEnd = 0) {
  const parts = pathname.split('/').filter(Boolean);
  return decodeURIComponent(parts[Math.max(0, parts.length - 1 - offsetFromEnd)] ?? '');
}

export function humanizeRouteValue(value: string) {
  return (
    value.replace(/[-_]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) || 'Unknown'
  );
}

const definitions: ScreenDefinition[] = [
  {
    routeKey: '',
    name: 'App start',
    routeFile: 'src/app/index.tsx',
    screen: component('Index', 'src/app/index.tsx'),
    components: [],
  },
  {
    routeKey: '(auth)/login',
    name: 'Login',
    routeFile: 'src/app/(auth)/login.tsx',
    screen: component('LoginScreen', 'src/features/auth/LoginScreen.tsx'),
    components: [ui.button],
  },
  {
    routeKey: '(tabs)',
    name: 'Dashboard',
    routeFile: 'src/app/(tabs)/index.tsx',
    screen: component('HomeScreen', 'src/features/home/HomeScreen.tsx'),
    components: [ui.screen, ui.companyLogo, ui.syncPill],
  },
  {
    routeKey: '(tabs)/accounting',
    name: 'Accounting',
    routeFile: 'src/app/(tabs)/accounting.tsx',
    screen: component('AccountingScreen', 'src/features/accounting/AccountingScreen.tsx'),
    components: [ui.screen, ui.actionGrid],
  },
  {
    routeKey: '(tabs)/crm',
    name: 'CRM',
    routeFile: 'src/app/(tabs)/crm.tsx',
    screen: component('CrmScreen', 'src/features/crm/CrmScreen.tsx'),
    components: [ui.screen, ui.actionGrid],
  },
  {
    routeKey: 'crm/reports',
    name: 'CRM report',
    routeFile: 'src/app/crm/reports/index.tsx',
    screen: component('CrmReportScreen', 'src/features/crm/CrmReportScreen.tsx'),
    components: [ui.screen, ui.header],
  },
  {
    routeKey: '(tabs)/more',
    name: 'More',
    routeFile: 'src/app/(tabs)/more.tsx',
    screen: component('MoreScreen', 'src/features/shared/MoreScreen.tsx'),
    components: [ui.screen, ui.companyLogo, ui.actionGrid],
  },
  {
    routeKey: 'accounting/accounts',
    name: 'Chart of Accounts',
    routeFile: 'src/app/accounting/accounts/index.tsx',
    screen: component('LedgerAccountsRoute', 'src/app/accounting/accounts/index.tsx'),
    components: [
      component('LedgerAccountsScreen', 'src/features/accounting/LedgerAccountsScreen.tsx'),
      component(
        'LedgerAccountDetailScreen',
        'src/features/accounting/LedgerAccountDetailScreen.tsx',
      ),
      component(
        'LedgerAccountCreateScreen',
        'src/features/accounting/LedgerAccountCreateScreen.tsx',
      ),
      component('LedgerStatementScreen', 'src/features/accounting/LedgerStatementScreen.tsx'),
      component(
        'ledger-statement-document',
        'src/features/accounting/ledger-statement-document.ts',
      ),
      component('LedgerOfflineNotice', 'src/features/accounting/LedgerOfflineNotice.tsx'),
      component('ledger-account-offline', 'src/features/accounting/ledger-account-offline.ts'),
      ui.screen,
      ui.header,
      ui.field,
      ui.button,
    ],
  },
  {
    routeKey: 'accounting/vouchers',
    name: 'Vouchers',
    routeFile: 'src/app/accounting/vouchers/index.tsx',
    screen: component('VoucherListScreen', 'src/features/accounting/VoucherListScreen.tsx'),
    components: [ui.screen, ui.header],
  },
  {
    routeKey: 'accounting/vouchers/[id]',
    name: 'Voucher details',
    routeFile: 'src/app/accounting/vouchers/[id].tsx',
    screen: component('VoucherDetailScreen', 'src/features/accounting/VoucherDetailScreen.tsx'),
    components: [ui.screen, ui.header],
  },
  {
    routeKey: 'accounting/vouchers/create',
    name: 'Create voucher',
    routeFile: 'src/app/accounting/vouchers/create.tsx',
    screen: component('VoucherComposerScreen', 'src/features/accounting/VoucherComposerScreen.tsx'),
    components: [ui.screen, ui.header, ui.field, ui.button],
  },
  {
    routeKey: 'attendance',
    name: 'Attendance',
    routeFile: 'src/app/attendance.tsx',
    screen: component('AttendanceScreen', 'src/features/attendance/AttendanceScreen.tsx'),
    components: [ui.screen, ui.header, ui.field, ui.button],
  },
  {
    routeKey: 'attendance-qr',
    name: 'Attendance QR scanner',
    routeFile: 'src/app/attendance-qr.tsx',
    screen: component(
      'AttendanceQrScannerScreen',
      'src/features/attendance/AttendanceQrScannerScreen.tsx',
    ),
    components: [ui.screen, ui.header, ui.button],
  },
  {
    routeKey: 'documents/[kind]',
    name: (pathname) => humanizeRouteValue(pathPart(pathname)),
    routeFile: 'src/app/documents/[kind]/index.tsx',
    screen: component('DocumentListRoute', 'src/app/documents/[kind]/index.tsx'),
    components: [
      component('InvoiceListScreen', 'src/features/documents/InvoiceListScreen.tsx'),
      component('DocumentListScreen', 'src/features/documents/DocumentListScreen.tsx'),
      ui.screen,
      ui.header,
      ui.syncBadge,
    ],
  },
  {
    routeKey: 'documents/[kind]/edit',
    name: (pathname) => `${humanizeRouteValue(pathPart(pathname, 1))} editor`,
    routeFile: 'src/app/documents/[kind]/edit.tsx',
    screen: component('DocumentEditorRoute', 'src/app/documents/[kind]/edit.tsx'),
    components: [
      component('InvoiceComposerScreen', 'src/features/documents/InvoiceComposerScreen.tsx'),
      component('DocumentComposerScreen', 'src/features/documents/DocumentComposerScreen.tsx'),
      ui.screen,
      ui.header,
      ui.field,
      ui.button,
      ui.syncBadge,
    ],
  },
  {
    routeKey: 'documents/[kind]/preview',
    name: (pathname) => `${humanizeRouteValue(pathPart(pathname, 1))} preview`,
    routeFile: 'src/app/documents/[kind]/preview.tsx',
    screen: component('InvoicePreviewScreen', 'src/features/documents/InvoicePreviewScreen.tsx'),
    components: [
      ui.screen,
      ui.header,
      component('Offline invoice document', 'src/features/documents/invoice-offline-document.ts'),
      component('Offline invoice PDF', 'src/features/documents/offline-invoice-pdf.ts'),
    ],
  },
  {
    routeKey: 'crm/[kind]',
    name: (pathname) => humanizeRouteValue(pathPart(pathname)),
    routeFile: 'src/app/crm/[kind]/index.tsx',
    screen: component('RecordListScreen', 'src/features/records/RecordListScreen.tsx'),
    components: [ui.screen, ui.header, ui.syncBadge],
  },
  {
    routeKey: 'crm/[kind]/edit',
    name: (pathname) => `${humanizeRouteValue(pathPart(pathname, 1))} editor`,
    routeFile: 'src/app/crm/[kind]/edit.tsx',
    screen: component('RecordFormScreen', 'src/features/records/RecordFormScreen.tsx'),
    components: [ui.screen, ui.header, ui.field, ui.button],
  },
  {
    routeKey: 'inventory/[kind]',
    name: (pathname) => humanizeRouteValue(pathPart(pathname)),
    routeFile: 'src/app/inventory/[kind]/index.tsx',
    screen: component('RecordListScreen', 'src/features/records/RecordListScreen.tsx'),
    components: [ui.screen, ui.header, ui.syncBadge],
  },
  {
    routeKey: 'inventory/[kind]/edit',
    name: (pathname) => `${humanizeRouteValue(pathPart(pathname, 1))} editor`,
    routeFile: 'src/app/inventory/[kind]/edit.tsx',
    screen: component('InventoryRecordFormRoute', 'src/app/inventory/[kind]/edit.tsx'),
    components: [
      component('ProductFormScreen', 'src/features/inventory/ProductFormScreen.tsx'),
      component('RecordFormScreen', 'src/features/records/RecordFormScreen.tsx'),
      ui.screen,
      ui.header,
      ui.field,
      ui.button,
    ],
  },
  {
    routeKey: 'inventory/stock-locations',
    name: 'Stock locations',
    routeFile: 'src/app/inventory/stock-locations/index.tsx',
    screen: component('StockLocationsScreen', 'src/features/inventory/StockLocationsScreen.tsx'),
    components: [ui.screen, ui.header, ui.syncBadge],
  },
  {
    routeKey: 'inventory/physical-stock',
    name: 'Physical stock',
    routeFile: 'src/app/inventory/physical-stock/index.tsx',
    screen: component('PhysicalStockScreen', 'src/features/inventory/PhysicalStockScreen.tsx'),
    components: [ui.screen, ui.header, ui.syncBadge],
  },
  {
    routeKey: 'inventory/physical-stock/edit',
    name: 'Physical stock editor',
    routeFile: 'src/app/inventory/physical-stock/edit.tsx',
    screen: component(
      'PhysicalStockComposerScreen',
      'src/features/inventory/PhysicalStockComposerScreen.tsx',
    ),
    components: [ui.screen, ui.header, ui.field, ui.button, ui.syncBadge],
  },
  {
    routeKey: 'inventory/reports',
    name: 'Inventory reports',
    routeFile: 'src/app/inventory/reports/index.tsx',
    screen: component(
      'InventoryReportsScreen',
      'src/features/inventory/InventoryReportsScreen.tsx',
    ),
    components: [ui.screen, ui.header],
  },
  {
    routeKey: 'inventory/reports/[key]',
    name: (pathname) => `${humanizeRouteValue(pathPart(pathname))} inventory report`,
    routeFile: 'src/app/inventory/reports/[key]/index.tsx',
    screen: component(
      'InventoryReportDetailScreen',
      'src/features/inventory/InventoryReportDetailScreen.tsx',
    ),
    components: [ui.screen, ui.header, ui.button],
  },
  {
    routeKey: 'physical-stock',
    name: 'Physical stock (legacy route)',
    routeFile: 'src/app/physical-stock/index.tsx',
    screen: component('LegacyPhysicalStockRoute', 'src/app/physical-stock/index.tsx'),
    components: [],
  },
  {
    routeKey: 'physical-stock/edit',
    name: 'Physical stock editor (legacy route)',
    routeFile: 'src/app/physical-stock/edit.tsx',
    screen: component('LegacyPhysicalStockEditorRoute', 'src/app/physical-stock/edit.tsx'),
    components: [],
  },
  {
    routeKey: 'pos',
    name: 'Point of sale',
    routeFile: 'src/app/pos.tsx',
    screen: component('PosScreen', 'src/features/pos/PosScreen.tsx'),
    components: [ui.screen, ui.header, ui.field, ui.button],
  },
  {
    routeKey: 'pos-receipt',
    name: 'POS receipt',
    routeFile: 'src/app/pos-receipt.tsx',
    screen: component('PosReceiptScreen', 'src/features/pos/PosReceiptScreen.tsx'),
    components: [
      ui.screen,
      ui.header,
      ui.button,
      ui.syncBadge,
      component('CompanyLogo', 'src/components/company/CompanyLogo.tsx'),
    ],
  },
  {
    routeKey: 'preferences',
    name: 'App preferences',
    routeFile: 'src/app/preferences.tsx',
    screen: component('AppPreferencesScreen', 'src/features/settings/AppPreferencesScreen.tsx'),
    components: [ui.screen, ui.header],
  },
  {
    routeKey: 'records/[table]',
    name: (pathname) => humanizeRouteValue(pathPart(pathname)),
    routeFile: 'src/app/records/[table]/index.tsx',
    screen: component('RecordsListScreen', 'src/features/records/RecordsListScreen.tsx'),
    components: [ui.screen, ui.header, ui.syncBadge],
  },
  {
    routeKey: 'reports',
    name: 'Reports',
    routeFile: 'src/app/reports/index.tsx',
    screen: component('ReportsScreen', 'src/features/reports/ReportsScreen.tsx'),
    components: [ui.screen, ui.header],
  },
  {
    routeKey: 'reports/[key]',
    name: (pathname) => `${humanizeRouteValue(pathPart(pathname))} report`,
    routeFile: 'src/app/reports/[key]/index.tsx',
    screen: component('ReportDetailScreen', 'src/features/reports/ReportDetailScreen.tsx'),
    components: [ui.screen, ui.header, ui.button],
  },
  {
    routeKey: 'stock-journal',
    name: 'Stock journal',
    routeFile: 'src/app/stock-journal/index.tsx',
    screen: component('StockJournalScreen', 'src/features/inventory/StockJournalScreen.tsx'),
    components: [ui.screen, ui.header, ui.syncBadge],
  },
  {
    routeKey: 'stock-journal/edit',
    name: 'Stock journal editor',
    routeFile: 'src/app/stock-journal/edit.tsx',
    screen: component(
      'StockJournalComposerScreen',
      'src/features/inventory/StockJournalComposerScreen.tsx',
    ),
    components: [ui.screen, ui.header, ui.field, ui.button, ui.syncBadge],
  },
  {
    routeKey: 'sync-center',
    name: 'Sync centre',
    routeFile: 'src/app/sync-center.tsx',
    screen: component('SyncCentreScreen', 'src/features/sync/SyncCentreScreen.tsx'),
    components: [ui.screen, ui.header, ui.button],
  },
];

export function resolveDevScreen(routeKey: string, pathname: string): DevScreenInfo {
  const definition = definitions.find((item) => item.routeKey === routeKey);
  if (!definition) {
    const guessedRoute = routeKey
      ? `src/app/${routeKey.replace(/\([^/]+\)\/?/g, '')}.tsx`
      : 'src/app/index.tsx';
    return {
      name: humanizeRouteValue(pathPart(pathname)),
      routeKey,
      routeFile: guessedRoute,
      screen: component('Unknown screen component', guessedRoute),
      components: [],
    };
  }

  return {
    ...definition,
    name: typeof definition.name === 'function' ? definition.name(pathname) : definition.name,
  };
}

export function absoluteSourcePath(relativePath: string) {
  return `${WORKSPACE_ROOT}\\${relativePath.replace(/\//g, '\\')}`;
}

export function createAiScreenContext(
  screen: DevScreenInfo,
  pathname: string,
  params: DevRouteParams,
) {
  const paramEntries = Object.entries(params).filter(([, value]) => value != null);
  const lines = [
    'Ballie mobile screen context',
    `Screen: ${screen.name}`,
    `Route: ${pathname}`,
    `Route segments: ${screen.routeKey || '(root)'}`,
    `Route file: ${absoluteSourcePath(screen.routeFile)}`,
    `Main component: ${screen.screen.name}`,
    `Main file: ${absoluteSourcePath(screen.screen.file)}`,
  ];

  if (paramEntries.length) {
    lines.push('Route params:');
    for (const [key, value] of paramEntries) {
      lines.push(`- ${key}: ${Array.isArray(value) ? value.join(', ') : value}`);
    }
  }

  if (screen.components.length) {
    lines.push('Important components:');
    for (const item of screen.components) {
      lines.push(`- ${item.name}: ${absoluteSourcePath(item.file)}`);
    }
  }

  lines.push('', 'Requested change:');
  return lines.join('\n');
}
