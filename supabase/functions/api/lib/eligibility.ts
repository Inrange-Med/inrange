// The one place eligibility changes. Pass `tx` inside a transaction, or `sql` outside one.
// A report the patient uploads waits in UNDER_REVIEW until an admin decides (routes/admin.ts); our own lab's report
// is approved by itself (client, 5 Dec 2026; routes/labs.ts). Both go through decideReview.
import type { Sql, TransactionSql } from "postgres";
import * as notices from "./notices.ts";

type Db = Sql | TransactionSql;
export type EligibilityPatch = Partial<{
  path: "OWN_REPORT" | "LAB_TEST";
  stage: "NOT_STARTED" | "AWAITING_PAYMENT" | "LAB_SCHEDULED" | "SAMPLE_COLLECTED" | "UNDER_REVIEW" | "APPROVED" | "NOT_APPROVED";
  review_note: string | null;
  lab_booking_id: string | null;
  consultation_paid: boolean;
  consultation_used: boolean;
}>;

export async function setEligibility(db: Db, userId: number, patch: EligibilityPatch) {
  const p = { path: null, stage: null, review_note: undefined, lab_booking_id: undefined, consultation_paid: null, consultation_used: null, ...patch };
  await db`
    insert into eligibility (user_id, path, stage, review_note, lab_booking_id, consultation_paid, consultation_used)
    values (${userId}, ${p.path}, ${p.stage ?? "NOT_STARTED"}, ${p.review_note ?? null}, ${p.lab_booking_id ?? null},
            ${p.consultation_paid ?? false}, ${p.consultation_used ?? false})
    on conflict (user_id) do update set
      path = coalesce(${p.path}, eligibility.path),
      stage = coalesce(${p.stage}, eligibility.stage),
      review_note = case when ${p.review_note !== undefined} then ${p.review_note ?? null} else eligibility.review_note end,
      lab_booking_id = case when ${p.lab_booking_id !== undefined} then ${p.lab_booking_id ?? null} else eligibility.lab_booking_id end,
      consultation_paid = coalesce(${p.consultation_paid}, eligibility.consultation_paid),
      consultation_used = coalesce(${p.consultation_used}, eligibility.consultation_used),
      updated_at = now()`;
}

/**
 * The review's decision, by an admin (`by`) or by itself (`by` null: our own lab's report). The patient's Reports tab
 * shows it on the reports it was made from: every eligibility report for an admin's, only the lab's own report
 * (`labBookingId`) when it decides itself, so an upload nobody looked at is never marked approved. Returns the
 * WhatsApp notice to send once the transaction commits (book now, or read the note).
 */
export async function decideReview(tx: TransactionSql, patientId: number, decision: "APPROVED" | "NOT_APPROVED",
  { note = "", by = null, labBookingId = null }: { note?: string; by?: number | null; labBookingId?: string | null } = {}) {
  await setEligibility(tx, patientId, { stage: decision, review_note: note || null });
  await tx`update eligibility set reviewed_by = ${by}, reviewed_at = now() where user_id = ${patientId}`;
  await tx`update reports r set review_status = ${decision}, review_note = ${note || null}
    from eligibility e where e.user_id = ${patientId} and r.user_id = e.user_id
      and ${labBookingId ? tx`r.lab_booking_id = ${labBookingId}`
        : tx`(r.purpose = 'ELIGIBILITY' or (r.lab_booking_id is not null and r.lab_booking_id = e.lab_booking_id))`}`;
  return await notices.within(tx, (sp) => notices.reviewDecided(sp, patientId, decision));
}
