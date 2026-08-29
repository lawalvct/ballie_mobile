export function normalizeMediaUrl(
  value: string | null | undefined,
  apiUrl: string,
): string | null {
  const media = value?.trim();
  if (!media) return null;

  const origin = apiUrl.match(/^(https?:\/\/[^/]+)/i)?.[1];
  if (/^https?:/i.test(media)) {
    if (!origin) return media;
    try {
      const mediaUrl = new URL(media);
      const apiOrigin = new URL(origin);
      const loopbackHosts = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1']);
      if (loopbackHosts.has(mediaUrl.hostname) && !loopbackHosts.has(apiOrigin.hostname)) {
        return `${apiOrigin.origin}${mediaUrl.pathname}${mediaUrl.search}${mediaUrl.hash}`;
      }
    } catch {
      return media;
    }
    return media;
  }
  if (/^(data:|file:|content:)/i.test(media)) return media;
  if (!origin) return media;
  if (media.startsWith('//')) return `${new URL(origin).protocol}${media}`;

  return `${origin}/${media.replace(/^\/+/, '')}`;
}
