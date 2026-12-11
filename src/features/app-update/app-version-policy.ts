/** What the server's System Settings > Mobile App tab says about builds. */
export type AppVersionPolicy = {
  minimumBuild: number;
  latestBuild: number;
  storeUrl: string | null;
  updateMessage: string;
  forceUpdateMessage: string;
};

/**
 * - `required`: the installed build is below the minimum; the app is blocked
 *   until it is updated from the store.
 * - `recommended`: a newer build is in the store; the user can dismiss it.
 * - `current`: nothing to do (also when the installed build is unknown).
 */
export type AppUpdateStatus = 'required' | 'recommended' | 'current';

/** The Android version code / iOS build number as a positive integer, or null. */
export function parseBuildNumber(value: unknown): number | null {
  const build = Number.parseInt(String(value ?? '').trim(), 10);
  return Number.isFinite(build) && build > 0 ? build : null;
}

export function evaluateAppUpdate(
  installedBuild: number | null,
  policy: Pick<AppVersionPolicy, 'minimumBuild' | 'latestBuild'> | null,
): AppUpdateStatus {
  // Unknown build or no policy (offline, server error): never block an
  // offline-first business app.
  if (installedBuild === null || !policy) return 'current';
  if (policy.minimumBuild > 0 && installedBuild < policy.minimumBuild) return 'required';
  if (policy.latestBuild > 0 && installedBuild < policy.latestBuild) return 'recommended';
  return 'current';
}

/** Reads GET /public/app-version's `data`; returns null if it is not usable. */
export function parseAppVersionPolicy(data: unknown): AppVersionPolicy | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const minimumBuild = Number(record.minimum_build ?? 0);
  const latestBuild = Number(record.latest_build ?? 0);
  if (!Number.isFinite(minimumBuild) || !Number.isFinite(latestBuild)) return null;

  const storeUrl = typeof record.store_url === 'string' && record.store_url.trim() ? record.store_url.trim() : null;
  return {
    minimumBuild: Math.max(0, Math.trunc(minimumBuild)),
    latestBuild: Math.max(0, Math.trunc(latestBuild)),
    storeUrl,
    updateMessage: typeof record.update_message === 'string' ? record.update_message : '',
    forceUpdateMessage: typeof record.force_update_message === 'string' ? record.force_update_message : '',
  };
}
