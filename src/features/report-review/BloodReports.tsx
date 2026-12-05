"use client";

/*
  A patient's blood reports where the team looks for them (4 Dec 2026: the founder could not find a report
  to approve, so the salesperson could not book): the lead's page and admin's patient sheet. Each report says
  what it is, when it came, whether it is ours from the lab or one they uploaded, where the medical team's
  review stands, and opens in a new tab (the API checks who asks and logs it). An admin decides right here
  with the same review as on Reviews (ReviewItem); the caller puts the heading around it.
*/

import { ArrowSquareOut, FileText } from "@phosphor-icons/react";
import ErrorNotice from "@/components/ui/ErrorNotice";
import FileOpenButton from "@/components/ui/FileOpenButton";
import LoadingSkeleton from "@/components/ui/LoadingSkeleton";
import { useApiResource } from "@/hooks/useApiResource";
import { useNow } from "@/hooks/useNow";
import { shortDate } from "@/lib/format/dateTime";
import { getPatientReview } from "@/services/adminService";
import { getFile } from "@/services/fileService";
import type { MedicalReport } from "@/types/report";
import ReviewItem from "./ReviewItem";
import adminStyles from "@/components/ui/styles/StaffSurfaces.module.css";

/** Where the medical team's review stands, in words; null on a report that is not for review. */
export function reviewWords(report: MedicalReport) {
  if (report.reviewStatus === "UNDER_REVIEW")
    return "Waiting for the medical team's review";
  if (report.reviewStatus === "APPROVED") return "Approved";
  if (report.reviewStatus === "NOT_APPROVED")
    return report.reviewNote
      ? `Not approved: ${report.reviewNote}`
      : "Not approved";
  return null;
}

export default function BloodReports({
  patientId,
  reports,
  admin,
  none,
  onDecided,
}: {
  patientId: string;
  /** the reports the page already has (the lead's own); an admin's are loaded here with the review */
  reports?: MedicalReport[];
  admin: boolean;
  /** what to say when there is no report yet: "Collection booked for Fri 4 Dec", "No report yet" */
  none: string;
  onDecided?: () => void;
}) {
  const now = useNow(60_000);
  const loaded = useApiResource(
    admin ? `patient-review-${patientId}` : null,
    () => getPatientReview(patientId),
  );
  if (admin && loaded.error && !loaded.data)
    return <ErrorNotice message={loaded.error} onRetry={loaded.reload} />;
  if (admin && !loaded.data) return <LoadingSkeleton />;

  const review = loaded.data?.review ?? null;
  // the reports the review shows itself are not listed twice
  const list = (loaded.data?.reports ?? reports ?? []).filter(
    (r) => !review?.reports.some((x) => String(x.id) === String(r.id)),
  );

  return (
    <>
      {review && (
        <ul className={adminStyles.queue}>
          <ReviewItem
            review={review}
            now={now}
            onDecided={() => {
              loaded.reload();
              onDecided?.();
            }}
          />
        </ul>
      )}
      {list.length > 0 ? (
        <ul className={adminStyles.reports} aria-label="Reports">
          {list.map((report) => {
            const file = report.file;
            const state = reviewWords(report);
            return (
              <li key={report.id} className={adminStyles.report}>
                <strong>{report.title}</strong>
                <p className={`${adminStyles.muted} num`}>
                  {report.source === "LAB_BOOKING"
                    ? "From our lab"
                    : "Uploaded by them"}
                  , {shortDate(report.addedAt)}
                </p>
                {state && <p>{state}</p>}
                {file ? (
                  <FileOpenButton
                    className={adminStyles.reportOpen}
                    load={() => getFile(file)}
                  >
                    {(opening) => (
                      <>
                        <FileText size={18} aria-hidden="true" />
                        {opening ? "Opening" : "Open report"}
                        <ArrowSquareOut size={14} aria-hidden="true" />
                        <span className="sr-only">(opens in a new tab)</span>
                      </>
                    )}
                  </FileOpenButton>
                ) : (
                  <span className={adminStyles.reportMissing}>
                    <FileText size={18} aria-hidden="true" />
                    File missing
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        !review && <p className={adminStyles.muted}>{none}</p>
      )}
    </>
  );
}
