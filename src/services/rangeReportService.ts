/**
 * The range report. Docs: docs/backend/range-report.md
 *   GET  /api/sales/patients/:id/range-report        what the form starts from
 *   POST /api/sales/patients/:id/range-report/read   { reportId } -> the values off one report
 *   POST /api/sales/patients/:id/range-report        makes one -> { id }
 *   POST /api/sales/range-reports/:id/send           shares it with the patient
 *   GET  /api/range-reports/:id                      the report
 *   GET  /api/range-reports/mine                     the patient's own latest shared report, or null
 */

import { apiRequest, type ApiEnvelope } from "@/lib/http/apiClient";
import type {
  LabValue,
  RangeReportDraft,
  RangeReportForm,
  RangeReportPage,
} from "@/types/rangeReport";

export async function getRangeReportDraft(
  patientId: string,
): Promise<RangeReportDraft> {
  return (
    await apiRequest<ApiEnvelope<RangeReportDraft>>(
      `/api/sales/patients/${patientId}/range-report`,
    )
  ).data!;
}

/** The values off one of the patient's reports, for the salesperson to check. */
export async function readReportValues(
  patientId: string,
  reportId: string,
): Promise<LabValue[]> {
  return (
    await apiRequest<ApiEnvelope<{ values: LabValue[] }>>(
      `/api/sales/patients/${patientId}/range-report/read`,
      { method: "POST", body: { reportId } },
    )
  ).data!.values;
}

export async function makeRangeReport(
  patientId: string,
  form: RangeReportForm,
): Promise<string> {
  return (
    await apiRequest<ApiEnvelope<{ id: string }>>(
      `/api/sales/patients/${patientId}/range-report`,
      { method: "POST", body: form },
    )
  ).data!.id;
}

export async function sendRangeReport(id: string): Promise<string> {
  const body = await apiRequest<{ message?: string }>(
    `/api/sales/range-reports/${id}/send`,
    { method: "POST" },
  );
  return body?.message ?? "Shared";
}

export async function getRangeReport(id: string): Promise<RangeReportPage> {
  return (
    await apiRequest<ApiEnvelope<RangeReportPage>>(`/api/range-reports/${id}`)
  ).data!;
}

/** The signed-in patient's latest shared report. */
export async function getMyRangeReport(): Promise<{
  id: string;
  madeOn: string;
} | null> {
  return (
    (
      await apiRequest<ApiEnvelope<{ id: string; madeOn: string } | null>>(
        "/api/range-reports/mine",
      )
    ).data ?? null
  );
}
