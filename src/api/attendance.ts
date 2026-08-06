import { apiClient, tenantApiPath } from '@/api/client';
import type { ApiEnvelope } from '@/types/api';

export type AttendanceRecord = { clock_in: string | null; clock_out: string | null; status: string; late_minutes?: number; work_hours_minutes?: number; overtime_minutes?: number };
export type TodayAttendance = { date: string; employee: { name: string; employee_number: string | null }; attendance: AttendanceRecord | null; cachedAt?: string };
export type ClockResponse = { success: boolean; message: string; clock_in_time?: string; clock_out_time?: string; status?: string; late_minutes?: number; work_hours?: number; overtime_hours?: number };

export async function fetchTodayAttendance(tenantSlug: string): Promise<TodayAttendance> {
  const response = await apiClient.get<ApiEnvelope<TodayAttendance>>(tenantApiPath(tenantSlug, 'payroll/attendance/today'));
  return { ...response.data.data, cachedAt: new Date().toISOString() };
}
export async function clockIn(tenantSlug: string, notes?: string): Promise<ClockResponse> {
  const response = await apiClient.post<ClockResponse>(tenantApiPath(tenantSlug, 'payroll/attendance/clock-in'), { notes: notes || null });
  return response.data;
}
export async function clockOut(tenantSlug: string, notes?: string): Promise<ClockResponse> {
  const response = await apiClient.post<ClockResponse>(tenantApiPath(tenantSlug, 'payroll/attendance/clock-out'), { notes: notes || null });
  return response.data;
}

export async function scanAttendanceQr(tenantSlug: string, qrPayload: string): Promise<ClockResponse> {
  const response = await apiClient.post<ClockResponse>(tenantApiPath(tenantSlug, 'payroll/attendance/scan-qr'), {
    qr_payload: qrPayload,
  });
  return response.data;
}
