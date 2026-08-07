export function normalizeCompanyLogoUrl(value: string | null | undefined, apiUrl: string): string | null {
  const logo = value?.trim();
  if (!logo) return null;

  const origin = apiUrl.match(/^(https?:\/\/[^/]+)/i)?.[1];
  if (/^https?:/i.test(logo)) {
    if (!origin) return logo;
    try {
      const logoUrl = new URL(logo);
      const apiOrigin = new URL(origin);
      const loopbackHosts = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1']);
      if (loopbackHosts.has(logoUrl.hostname) && !loopbackHosts.has(apiOrigin.hostname)) {
        return `${apiOrigin.origin}${logoUrl.pathname}${logoUrl.search}${logoUrl.hash}`;
      }
    } catch {
      return logo;
    }
    return logo;
  }
  if (/^(data:|file:|content:)/i.test(logo)) return logo;
  if (!origin) return logo;
  if (logo.startsWith('//')) return `${new URL(origin).protocol}${logo}`;

  return `${origin}/${logo.replace(/^\/+/, '')}`;
}
