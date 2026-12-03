/**
 * Upload a recent report (the web's upload card on /patient-dashboard/reports, ReportsView, and the
 * onboarding's ReportUploadScreen). When the medical team asked for a newer report (GET /api/eligibility
 * stage NOT_APPROVED), or the screen was opened for the first step (?purpose=ELIGIBILITY), the report is
 * sent for review (purpose ELIGIBILITY) with the team's note shown first. POST /api/reports, multipart.
 */

import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { getMyEligibility } from "@/services/eligibilityService";
import { uploadReport } from "@/services/reportService";
import type { NewReport } from "@/types/report";
import { Button, Card, Notice, Screen, Skeleton, Text, useLoad } from "@m/kit";
import { ReportUploadForm } from "@m/features/report-upload/ReportUploadForm";

export default function UploadReport() {
  const params = useLocalSearchParams<{ purpose?: string }>();
  const eligibility = useLoad(getMyEligibility);
  const [sent, setSent] = useState<null | "review" | "record">(null);
  const [formKey, setFormKey] = useState(0);
  const notApproved = eligibility.data?.stage === "NOT_APPROVED";
  const forReview = params.purpose === "ELIGIBILITY" || notApproved;

  const upload = async (report: NewReport) => {
    await uploadReport(forReview ? { ...report, purpose: "ELIGIBILITY" } : report);
    setSent(forReview ? "review" : "record");
  };

  const done = () => (router.canGoBack() ? router.back() : router.replace("/reports"));

  if (sent)
    return (
      <Screen
        back={false}
        title={sent === "review" ? "Report sent" : "Report uploaded"}
        subtitle={sent === "review" ? "Our doctors will review it. We will let you know when to book your consultation." : "It is in your reports now."}
        footer={<Button label="Done" onPress={done} testID="report-done" />}
      >
        <Notice tone="ok" title={sent === "review" ? "Report sent to our medical team" : "Report uploaded"} />
        <Button
          kind="quiet"
          full={false}
          label="Upload another report"
          onPress={() => {
            setSent(null);
            setFormKey((key) => key + 1);
          }}
        />
      </Screen>
    );

  return (
    <Screen title={notApproved ? "Upload a newer report" : "Upload a report"} subtitle="A PDF or photo, from the last 3 months.">
      {eligibility.loading ? <Skeleton height={64} /> : null}
      {eligibility.error ? (
        <Notice tone="error" title="We could not check whether your report goes for review." body={eligibility.error} action="Try again" onAction={eligibility.reload} />
      ) : null}
      {notApproved ? (
        <Card>
          <Text variant="body">{eligibility.data?.reviewNote || "Our medical team needs a newer report to go on."}</Text>
        </Card>
      ) : null}
      {!eligibility.loading ? (
        <ReportUploadForm key={formKey} chooseLabel={forReview ? "Choose the report" : "Choose a PDF or photo"} submitLabel={forReview ? "Send for review" : "Upload report"} onUpload={upload} />
      ) : null}
    </Screen>
  );
}
