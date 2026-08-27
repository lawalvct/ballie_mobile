import { reportPdfRequestPath, reportRequestPath, type ReportManifestEntry } from '@/api/reports';

jest.mock('@/config/env', () => ({
  env: {
    apiUrl: 'https://example.test/api/v1',
    appEnv: 'test',
    isDevelopment: false,
    isProduction: false,
  },
}));

describe('report API paths', () => {
  it('uses the API client base path only once', () => {
    const entry: ReportManifestEntry = {
      key: 'reports.financial.profit_loss',
      method: 'GET',
      path: 'reports/financial/profit-loss',
      absolute_path: '/api/v1/tenant/acme/reports/financial/profit-loss',
      module: 'financial',
      description: 'Statement of profit or loss',
      ttl_minutes: 60,
      max_age_minutes: 4_320,
      permission: 'reports.financial.view',
    };

    expect(reportRequestPath('acme', entry)).toBe('/tenant/acme/reports/financial/profit-loss');
    expect(reportPdfRequestPath('acme', entry)).toBe(
      '/tenant/acme/reports/financial/profit-loss/pdf',
    );
  });
});
