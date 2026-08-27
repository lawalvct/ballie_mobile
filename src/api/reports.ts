import { apiClient, tenantApiPath } from '@/api/client';
import type { ApiEnvelope } from '@/types/api';

export type ReportManifestEntry = {
  key: string;
  method: 'GET';
  path: string;
  absolute_path: string;
  module: string | null;
  description: string;
  ttl_minutes: number;
  max_age_minutes: number;
  permission: string | null;
};
export type ReportsManifest = {
  server_time: string;
  schema_version: number;
  reports: ReportManifestEntry[];
  manifest_ttl_minutes: number;
};
export type ReportSnapshot = { entry: ReportManifestEntry; data: unknown; cachedAt: string };
export type ReportRequestParams = Record<string, string | number | boolean | undefined>;

export async function fetchReportsManifest(tenantSlug: string): Promise<ReportsManifest> {
  const response = await apiClient.get<ApiEnvelope<ReportsManifest>>(
    tenantApiPath(tenantSlug, 'sync/reports/manifest'),
  );
  return response.data.data;
}

export function reportRequestPath(tenantSlug: string, entry: ReportManifestEntry): string {
  return tenantApiPath(tenantSlug, entry.path);
}

export async function fetchReport(
  tenantSlug: string,
  entry: ReportManifestEntry,
  params: ReportRequestParams = {},
): Promise<ReportSnapshot> {
  const response = await apiClient.get<ApiEnvelope<unknown>>(reportRequestPath(tenantSlug, entry), {
    params,
  });
  return { entry, data: response.data.data, cachedAt: new Date().toISOString() };
}

export function reportPdfRequestPath(tenantSlug: string, entry: ReportManifestEntry): string {
  return `${reportRequestPath(tenantSlug, entry).replace(/\/+$/, '')}/pdf`;
}
