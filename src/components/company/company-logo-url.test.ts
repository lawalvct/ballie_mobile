import { normalizeCompanyLogoUrl } from '@/components/company/company-logo-url';

describe('normalizeCompanyLogoUrl', () => {
  const apiUrl = 'https://ballie.co/api/v1';

  it('keeps absolute logo URLs unchanged', () => {
    expect(normalizeCompanyLogoUrl('https://cdn.example.com/logo.png', apiUrl)).toBe('https://cdn.example.com/logo.png');
  });

  it('resolves storage paths against the API host', () => {
    expect(normalizeCompanyLogoUrl('/storage/logos/company.png', apiUrl)).toBe('https://ballie.co/storage/logos/company.png');
    expect(normalizeCompanyLogoUrl('storage/logos/company.png', apiUrl)).toBe('https://ballie.co/storage/logos/company.png');
  });

  it('repairs backend localhost URLs for a physical device', () => {
    expect(normalizeCompanyLogoUrl('http://localhost:8000/storage/logos/company.png', apiUrl))
      .toBe('https://ballie.co/storage/logos/company.png');
  });

  it('returns null when no logo is configured', () => {
    expect(normalizeCompanyLogoUrl(null, apiUrl)).toBeNull();
  });
});
