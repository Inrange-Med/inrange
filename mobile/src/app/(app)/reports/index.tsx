import { usePreventScreenCapture } from "expo-screen-capture";
import { router } from "expo-router";
import { useState } from "react";
import { longDate } from "@/lib/format/dateTime";
import { errorMessage } from "@/lib/http/apiClient";
import { getMyEligibility } from "@/services/eligibilityService";
import { listMyReports } from "@/services/reportService";
import type { MedicalReport } from "@/types/report";
import { Button, Card, Empty, Notice, Row, Screen, SectionLabel, Skeleton, useLoad } from "@m/kit";
import { openStoredFile } from "@m/lib/openFile";

const REVIEW_WORDS: Record<NonNullable<MedicalReport["reviewStatus"]>, string> = {
  UNDER_REVIEW: "Under review",
  APPROVED: "Approved",
  NOT_APPROVED: "Not approved",
};

/** The reports and the eligibility stage, together; a stage that fails to load never hides the reports. */
async function loadReports() {
  const [reports, eligibility] = await Promise.all([listMyReports(), getMyEligibility().catch(() => null)]);
  return { reports, notApproved: eligibility?.stage === "NOT_APPROVED", reviewNote: eligibility?.reviewNote ?? null };
}

/**
 * Reports (web: patient-dashboard/reports/ReportsView and ReportRow): every report in the record, uploads
 * and the ones our partner lab sent, each with the medical team's review. Tapping one opens the file.
 * When the eligibility report was not approved, the newer upload comes first with the team's note.
 * Uploading is its own screen (reports/upload). Screenshots are blocked (these are lab results).
 */
export default function Reports() {
  usePreventScreenCapture();
  const state = useLoad(loadReports);
  const [opening, setOpening] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const notApproved = state.data?.notApproved ?? false;

  const open = async (report: MedicalReport) => {
    if (!report.file || opening) return;
    setOpening(report.id);
    setProblem(null);
    try {
      await openStoredFile(report.file, `inrange-report-${report.addedAt.slice(0, 10)}`, report.title);
    } catch (caught) {
      setProblem(errorMessage(caught, "The file could not be opened."));
    } finally {
      setOpening(null);
    }
  };

  const upload = () => router.push(notApproved ? { pathname: "/reports/upload", params: { purpose: "ELIGIBILITY" } } : "/reports/upload");
  const reports = state.data?.reports;

  return (
    <Screen
      title="Reports"
      subtitle="Your doctor reads these before your consultation."
      onRefresh={state.reload}
      footer={state.data ? <Button label={notApproved ? "Upload a newer report" : "Upload a report"} onPress={upload} /> : undefined}
    >
      {notApproved ? <Notice title="Upload a newer report" body={state.data?.reviewNote || "Our medical team needs a newer report to go on."} /> : null}
      {problem ? <Notice tone="error" title={problem} /> : null}

      {state.loading ? (
        <>
          <Skeleton height={56} />
          <Skeleton height={56} />
        </>
      ) : state.error && !state.data ? (
        <Notice tone="error" title="Your reports did not load." body={state.error} action="Try again" onAction={state.reload} />
      ) : reports === null ? (
        <Notice title="Reports are not available yet." />
      ) : !reports || reports.length === 0 ? (
        <Empty title="No reports yet" body="Upload one, or book a home test." action="Book a home test" onAction={() => router.push("/lab-tests/book")} />
      ) : (
        <>
          <SectionLabel>Your reports</SectionLabel>
          <Card style={{ paddingVertical: 4 }}>
            {reports.map((report, i) => {
              const added = `${report.source === "LAB_BOOKING" ? "From your home blood test, " : "Uploaded "}${longDate(report.addedAt)}`;
              const review = report.reviewStatus
                ? `${REVIEW_WORDS[report.reviewStatus]}${report.reviewStatus === "NOT_APPROVED" && report.reviewNote ? `: ${report.reviewNote}` : ""}`
                : null;
              return (
                <Row
                  key={report.id}
                  title={report.title}
                  detail={review ? `${added}. ${review}` : added}
                  value={opening === report.id ? "Opening" : undefined}
                  last={i === reports.length - 1}
                  onPress={report.file ? () => open(report) : undefined}
                  accessibilityHint={report.file ? "Opens the report. You can save or share it from there." : undefined}
                />
              );
            })}
          </Card>
        </>
      )}
    </Screen>
  );
}
