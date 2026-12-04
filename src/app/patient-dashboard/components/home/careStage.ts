/*
  Where the patient stands, worked out from their real consultations and plan: before the first
  consultation, after it (a plan to choose), or in a programme. Home's next-step line and its third
  card both read this, so they never disagree.
*/

import {
  relativeDayName,
  shortDate,
  weekdayShort,
} from "@/lib/format/dateTime";
import { isUpcomingConsultation } from "@/lib/consultations/consultationTime";
import type { Appointment } from "@/types/appointment";

export type CareStage = "before-consultation" | "choose-plan" | "in-programme";

/** A consultation's length in minutes, the one way every screen works it out. */
export { consultationMinutes } from "@/lib/consultations/consultationTime";

/**
 * The next booked consultation whose call is not closed yet, or null: it stays 90 minutes from the start, past
 * the doctor's short slot, so Home keeps its Join while the counsellor carries on (3 Dec 2026 call).
 */
export function upcomingConsultation(
  appointments: Appointment[],
  now: number,
): Appointment | null {
  return (
    appointments.find((appointment) =>
      isUpcomingConsultation(appointment, now),
    ) ?? null
  );
}

export function careStageOf(
  appointments: Appointment[],
  planActive: boolean,
  now: number,
): CareStage {
  if (planActive) return "in-programme";
  const consulted = appointments.some(
    (appointment) =>
      appointment.status === "COMPLETED" ||
      (appointment.status === "BOOKED" &&
        !isUpcomingConsultation(appointment, now)),
  );
  return consulted ? "choose-plan" : "before-consultation";
}

/** "Dr. Sharma" from "Dr. Priya Sharma"; null when the backend gave no real name. */
export function doctorShortName(fullName: string) {
  const surname = fullName
    .replace(/^Dr\.?\s+/, "")
    .trim()
    .split(" ")
    .at(-1);
  return surname && fullName !== "Your doctor" ? `Dr. ${surname}` : null;
}

/** "Today", "Tomorrow" or "Mon 12 Oct": short enough for one line on the smallest phone. */
export function dayLabel(iso: string) {
  const near = relativeDayName(iso);
  return near === "Today" || near === "Tomorrow"
    ? near
    : `${weekdayShort(iso)} ${shortDate(iso)}`;
}

/** Whether the plan status from the profile means a running programme. */
export const isPlanActive = (planStatus: string) =>
  planStatus.trim().toLowerCase() === "active";
