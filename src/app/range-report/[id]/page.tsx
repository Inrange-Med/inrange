/* /range-report/[id]: one range report, for the patient it is about and the team looking after them. */

import RangeReportView from "@/features/range-report/RangeReportView";

export default async function RangeReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <RangeReportView id={id} />;
}
