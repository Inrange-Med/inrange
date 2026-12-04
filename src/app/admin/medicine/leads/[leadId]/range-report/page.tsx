/* /admin/medicine/leads/[leadId]/range-report: making a lead's range report (features/range-report/RangeReportForm). */

import RangeReportForm from "@/features/range-report/RangeReportForm";

export default async function LeadRangeReportPage({
  params,
}: {
  params: Promise<{ leadId: string }>;
}) {
  const { leadId } = await params;
  return (
    <RangeReportForm
      patientId={leadId}
      back={`/admin/medicine/leads/${leadId}`}
    />
  );
}
