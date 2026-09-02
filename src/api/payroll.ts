import { apiClient, tenantApiPath } from '@/api/client';
import {
  emptyPayrollReport,
  payrollEmployeeTotal,
  payrollReportData,
  type PayrollOverview,
} from '@/features/payroll/payroll-overview';

type SettledResponse = PromiseSettledResult<{ data: unknown }>;

function fulfilledData(result: SettledResponse): unknown | null {
  return result.status === 'fulfilled' ? result.value.data : null;
}

export async function fetchPayrollOverview(tenantSlug: string): Promise<PayrollOverview> {
  const year = new Date().getFullYear();
  const employeePath = tenantApiPath(tenantSlug, 'payroll/employees');
  const reportPath = tenantApiPath(tenantSlug, 'reports/payroll/summary');
  const results = await Promise.allSettled([
    apiClient.get(employeePath, { params: { per_page: 1 } }),
    apiClient.get(employeePath, { params: { status: 'active', per_page: 1 } }),
    apiClient.get(reportPath, { params: { year } }),
  ]);

  const successful = results.filter((result) => result.status === 'fulfilled');
  if (successful.length === 0) {
    const firstFailure = results.find((result) => result.status === 'rejected');
    throw firstFailure?.status === 'rejected'
      ? firstFailure.reason
      : new Error('Payroll overview is unavailable.');
  }

  const allEmployees = fulfilledData(results[0]);
  const activeEmployees = fulfilledData(results[1]);
  const reportResponse = fulfilledData(results[2]);
  const report = reportResponse ? payrollReportData(reportResponse) : emptyPayrollReport(year);

  return {
    employees: {
      total: allEmployees ? payrollEmployeeTotal(allEmployees) : 0,
      active: activeEmployees ? payrollEmployeeTotal(activeEmployees) : 0,
    },
    ...report,
    cachedAt: new Date().toISOString(),
    partial: successful.length < results.length,
  };
}
