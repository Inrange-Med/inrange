/** How long a consultation runs and whether it is under way or still to come, the same way on every screen. */

import {
  CALL_OPEN_MINUTES,
  relativeDayName,
  shortDate,
} from "@/lib/format/dateTime";
import type { Appointment } from "@/types/appointment";

/** A slot is 20 minutes since 3 Dec 2026 (it was 30); used only when the backend sends no end time. */
const DEFAULT_MINUTES = 20;

/** The consultation's length in minutes, from its end time when the backend gives one. */
export function consultationMinutes(appointment: Appointment) {
  if (!appointment.endsAt) return DEFAULT_MINUTES;
  const minutes = Math.round(
    (new Date(appointment.endsAt).getTime() -
      new Date(appointment.startsAt).getTime()) /
      6e4,
  );
  return minutes > 0 ? minutes : DEFAULT_MINUTES;
}

/** When the call stops being offered: 90 minutes from the start at the least, so Join stays to rejoin. */
export const callClosesAt = (appointment: Appointment) =>
  new Date(appointment.startsAt).getTime() +
  Math.max(consultationMinutes(appointment), CALL_OPEN_MINUTES) * 6e4;

/** Booked and its call not closed yet (the doctor's slot is short; the call carries on with the counsellor). */
export function isUpcomingConsultation(appointment: Appointment, now: number) {
  return appointment.status === "BOOKED" && callClosesAt(appointment) > now;
}

/** Booked and under way: from its start until its end (or 20 minutes when the end is unknown). */
export const isInProgress = (appointment: Appointment, now: number) =>
  appointment.status === "BOOKED" &&
  now >= Date.parse(appointment.startsAt) &&
  now <
    (appointment.endsAt
      ? Date.parse(appointment.endsAt)
      : Date.parse(appointment.startsAt) + DEFAULT_MINUTES * 6e4);

/** "Today", "Tomorrow", or "Thu 30 Oct": the day of a booked consultation. */
export function visitDay(iso: string) {
  const name = relativeDayName(iso);
  return name === "Today" || name === "Tomorrow"
    ? name
    : `${name} ${shortDate(iso)}`;
}
