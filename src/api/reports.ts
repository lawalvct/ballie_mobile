import { apiClient, tenantApiPath } from '@/api/client';
import type { ApiEnvelope } from '@/types/api';

export type ReportManifestEntry = { key: string; method: 'GET'; path: string; absolute_path: string; module: string | null; description: string; ttl_minutes: number; max_age_minutes: number; permission: string | null };
export type ReportsManifest = { server_time: string; schema_version: number; reports: ReportManifestEntry[]; manifest_ttl_minutes: number };
export type ReportSnapshot = { entry: ReportManifestEntry; data: unknown; cachedAt: string };

export async function fetchReportsManifest(tenantSlug: string): Promise<ReportsManifest> {
  const response = await apiClient.get<ApiEnvelope<ReportsManifest>>(tenantApiPath(tenantSlug, 'sync/reports/manifest'));
  return response.data.data;
}

export async function fetchReport(entry: ReportManifestEntry): Promise<ReportSnapshot> {
  const response = await apiClient.get<ApiEnvelope<unknown>>(entry.absolute_path);
  return { entry, data: response.data.data, cachedAt: new Date().toISOString() };
}
