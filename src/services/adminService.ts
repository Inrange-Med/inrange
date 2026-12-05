/**
 * The inrange team's admin area (role ADMIN only). Doc: supabase/functions/api/routes/admin.ts
 *   GET   /api/admin/reviews               waiting reviews (oldest first), the last 20 decided, and patients waiting on a home test
 *   GET   /api/admin/reviews/waiting       { waiting }: how many wait, for the count beside Reviews in the menu
 *   GET   /api/admin/patients/:id/review   one patient's review (as on Reviews, or null) and every report on their record
 *   POST  /api/admin/reviews/:patientId    { decision, note? }: note required for NOT_APPROVED, shown to the patient
 *   POST  /api/admin/lab-bookings/:id/simulate  dry runs only { event: SAMPLE_COLLECTED | REPORT_READY }
 *   POST  /api/admin/patients/:id/hide     takes the patient off the dashboards (and off their salesperson)
 *   DELETE /api/admin/patients/:id/hide    brings them back, to no salesperson
 *   GET   /api/admin/hidden                the people off the dashboards, newest first
 *   GET   /api/admin/doctors               every doctor, active first
 *   POST  /api/admin/doctors               a new doctor -> the doctor (409 with a message if the number is taken)
 *   PATCH /api/admin/doctors/:id           any field but the mobile, and { active } -> the doctor
 *   GET   /api/admin/doctors/:id/signature the signature picture on file, as a Blob (admin only)
 *   POST  /api/admin/uploads               multipart { file, kind: "photo" | "signature" } -> { url }: a staff photo's
 *                                          public link, or a signature's private path
 * A doctor's hours from the Doctors page: doctorPortalService's availability calls with the doctor's id.
 */

import {
  apiFile,
  apiRequest,
  listFrom,
  type ApiEnvelope,
} from "@/lib/http/apiClient";
import type {
  AdminDoctor,
  DoctorChanges,
  HiddenPatient,
  NewDoctor,
  PatientReview,
  ReviewDecision,
  ReviewQueue,
} from "@/types/admin";

export async function listReviews(): Promise<ReviewQueue> {
  const body = await apiRequest<ApiEnvelope<ReviewQueue>>("/api/admin/reviews");
  return {
    waiting: body.data?.waiting ?? [],
    decided: body.data?.decided ?? [],
    awaitingLab: body.data?.awaitingLab ?? [],
    labSimulation: Boolean(body.data?.labSimulation),
  };
}

export async function countWaitingReviews(): Promise<number> {
  const body = await apiRequest<ApiEnvelope<{ waiting: number }>>(
    "/api/admin/reviews/waiting",
  );
  return body.data?.waiting ?? 0;
}

export async function getPatientReview(
  patientId: string,
): Promise<PatientReview> {
  const body = await apiRequest<ApiEnvelope<PatientReview>>(
    `/api/admin/patients/${patientId}/review`,
  );
  return {
    review: body.data?.review ?? null,
    reports: body.data?.reports ?? [],
  };
}

/** Dry runs only: walks a paid home test to the next lab step, as if the lab had sent it. */
export async function simulateLabStep(
  bookingId: string,
  event: "SAMPLE_COLLECTED" | "REPORT_READY",
): Promise<void> {
  await apiRequest(`/api/admin/lab-bookings/${bookingId}/simulate`, {
    method: "POST",
    body: { event },
  });
}

export async function decideReview(
  patientId: number,
  decision: ReviewDecision,
  note?: string,
): Promise<void> {
  await apiRequest(`/api/admin/reviews/${patientId}`, {
    method: "POST",
    body: { decision, note },
  });
}

/** Takes a patient off every staff screen; they stay a patient and still sign in. Returns the server's words. */
export async function hidePatient(patientId: string): Promise<string> {
  const body = await apiRequest<{ message?: string }>(
    `/api/admin/patients/${patientId}/hide`,
    { method: "POST" },
  );
  return body?.message ?? "Taken off the dashboards";
}

/** Brings someone back onto the dashboards. Returns the server's words. */
export async function bringBackPatient(patientId: string): Promise<string> {
  const body = await apiRequest<{ message?: string }>(
    `/api/admin/patients/${patientId}/hide`,
    { method: "DELETE" },
  );
  return body?.message ?? "Back on the dashboards";
}

export async function listHiddenPatients(): Promise<HiddenPatient[]> {
  return listFrom<HiddenPatient>(await apiRequest("/api/admin/hidden"));
}

export async function listDoctors(): Promise<AdminDoctor[]> {
  return listFrom<AdminDoctor>(await apiRequest("/api/admin/doctors"));
}

export async function addDoctor(doctor: NewDoctor): Promise<AdminDoctor> {
  const body = await apiRequest<ApiEnvelope<AdminDoctor>>(
    "/api/admin/doctors",
    { method: "POST", body: doctor },
  );
  return body.data as AdminDoctor;
}

export async function updateDoctor(
  id: number,
  changes: DoctorChanges,
): Promise<AdminDoctor> {
  const body = await apiRequest<ApiEnvelope<AdminDoctor>>(
    `/api/admin/doctors/${id}`,
    { method: "PATCH", body: changes },
  );
  return body.data as AdminDoctor;
}

export function getDoctorSignature(id: number): Promise<Blob> {
  return apiFile(`/api/admin/doctors/${id}/signature`);
}

/** A staff photo (its public link, for the cards sent to patients) or a doctor's signature (a private path). */
export async function uploadStaffPicture(
  file: File,
  kind: "photo" | "signature",
): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  form.append("kind", kind);
  const body = await apiRequest<ApiEnvelope<{ url?: string }>>(
    "/api/admin/uploads",
    { method: "POST", body: form },
  );
  if (!body.data?.url)
    throw new Error("The picture did not upload. Try again.");
  return body.data.url;
}
