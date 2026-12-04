/**
 * The signed-in doctor's own data: profile, consultations, patients and working hours.
 * Doc: docs/backend/doctor-dashboard.md
 *   GET    /api/doctor/me                           the signed-in doctor
 *   GET    /api/appointments/doctor?date=YYYY-MM-DD the doctor's consultations on one day
 *   GET    /api/appointments/doctor                 every consultation of the doctor
 *   GET    /api/doctor/patients                     the doctor's patients
 *   GET    /api/doctor/availability                 weekly hours, days off ahead (?doctorId=: admin, for that doctor)
 *   PUT    /api/doctor/availability                 replaces the weekly hours ([] is the default week; ?doctorId= as above)
 *   PUT    /api/doctor/days-off/:date               marks a day off
 *   DELETE /api/doctor/days-off/:date               works that day again
 *   GET    /api/pharmacy/inventory?query=           what the pharmacy stocks, for the e-prescription (doc: medicine-cart.md)
 *   GET    /api/doctor/whatsapp                     the doctor's WhatsApp alerts (doc: whatsapp.md)
 *   PUT    /api/doctor/whatsapp                     { on } turns them on (a recorded opt-in) or off
 */

import { apiRequest, listFrom, type ApiEnvelope } from "@/lib/http/apiClient";
import { toApiDate } from "@/lib/format/dateTime";
import {
  toAppointment,
  type RawAppointment,
} from "@/services/appointmentService";
import type { Appointment } from "@/types/appointment";
import type {
  DoctorAvailability,
  DoctorPatient,
  DoctorProfile,
  InventoryItem,
  WhatsAppAlerts,
  WorkingRange,
} from "@/types/doctor";

type RawPatient = {
  id?: number | string;
  PatientId?: number | string;
  fullName?: string;
  FullName?: string;
  FirstName?: string;
  age?: number | string;
  Age?: number | string;
  gender?: string;
  Gender?: string;
  mobile?: string;
  Phone?: string;
  PatientPhone?: string;
};

type RawAvailability = {
  weekly?: { weekday?: number | string; start?: string; end?: string }[];
  daysOff?: string[];
  usesDefault?: boolean;
  bookedOutside?: number | string;
};

/** Every availability endpoint answers the whole picture, so each call returns it. */
function toAvailability(
  body: ApiEnvelope<RawAvailability>,
): DoctorAvailability {
  const raw = body.data ?? {};
  return {
    weekly: (raw.weekly ?? []).map((range) => ({
      weekday: Number(range.weekday),
      start: String(range.start ?? "").slice(0, 5),
      end: String(range.end ?? "").slice(0, 5),
    })),
    daysOff: (raw.daysOff ?? []).map((day) => String(day).slice(0, 10)),
    usesDefault: Boolean(raw.usesDefault),
    bookedOutside: Number(raw.bookedOutside ?? 0),
  };
}

const byStartTime = (first: Appointment, second: Appointment) =>
  first.startsAt.localeCompare(second.startsAt);

export async function getMyDoctorProfile(): Promise<DoctorProfile> {
  const body = await apiRequest<{ data?: Record<string, unknown> }>(
    "/api/doctor/me",
  );
  const raw = (body.data ?? body) as Record<string, unknown>;
  return {
    id: (raw.id ?? raw.DoctorId) ? Number(raw.id ?? raw.DoctorId) : null,
    fullName: String(raw.fullName ?? raw.FullName ?? "Doctor"),
    specialization: String(raw.specialization ?? raw.Specialization ?? ""),
    photoUrl: (raw.photoUrl ?? raw.ProfileImageUrl ?? null) as string | null,
  };
}

export async function listAppointmentsOn(day: Date): Promise<Appointment[]> {
  const date = toApiDate(day);
  const body = await apiRequest("/api/appointments/doctor", {
    query: { date },
  });
  return listFrom<RawAppointment>(body, "appointments")
    .map((raw) => toAppointment(raw, date))
    .sort(byStartTime);
}

export async function listAllAppointments(): Promise<Appointment[]> {
  const body = await apiRequest("/api/appointments/doctor");
  return listFrom<RawAppointment>(body, "appointments")
    .map((raw) => toAppointment(raw))
    .sort(byStartTime);
}

export async function listMyPatients(): Promise<DoctorPatient[]> {
  const body = await apiRequest("/api/doctor/patients");
  return listFrom<RawPatient>(body, "patients").map((raw) => ({
    id: String(raw.id ?? raw.PatientId ?? ""),
    fullName: raw.fullName ?? raw.FullName ?? raw.FirstName ?? "Patient",
    age: (raw.age ?? raw.Age) ? Number(raw.age ?? raw.Age) : null,
    sex: raw.gender ?? raw.Gender ?? "",
    mobile: raw.mobile ?? raw.Phone ?? raw.PatientPhone ?? "",
  }));
}

/** `doctorId`: an admin acting for that doctor (the Doctors page); the doctor leaves it out. */
export async function getMyAvailability(
  doctorId?: number,
): Promise<DoctorAvailability> {
  return toAvailability(
    await apiRequest<ApiEnvelope<RawAvailability>>("/api/doctor/availability", {
      query: { doctorId },
    }),
  );
}

export async function saveWeeklyHours(
  weekly: WorkingRange[],
  doctorId?: number,
): Promise<DoctorAvailability> {
  return toAvailability(
    await apiRequest<ApiEnvelope<RawAvailability>>("/api/doctor/availability", {
      method: "PUT",
      body: { weekly },
      query: { doctorId },
    }),
  );
}

export async function addDayOff(date: string): Promise<DoctorAvailability> {
  return toAvailability(
    await apiRequest<ApiEnvelope<RawAvailability>>(
      `/api/doctor/days-off/${date}`,
      { method: "PUT" },
    ),
  );
}

export async function removeDayOff(date: string): Promise<DoctorAvailability> {
  return toAvailability(
    await apiRequest<ApiEnvelope<RawAvailability>>(
      `/api/doctor/days-off/${date}`,
      { method: "DELETE" },
    ),
  );
}

export async function searchInventory(
  query: string,
  signal?: AbortSignal,
): Promise<InventoryItem[]> {
  return listFrom<InventoryItem>(
    await apiRequest("/api/pharmacy/inventory", { query: { query }, signal }),
  );
}

export async function getWhatsAppAlerts(): Promise<WhatsAppAlerts> {
  const body = await apiRequest<ApiEnvelope<{ on?: boolean; mobile?: string }>>(
    "/api/doctor/whatsapp",
  );
  return { on: Boolean(body.data?.on), mobile: body.data?.mobile ?? "" };
}

export async function setWhatsAppAlerts(on: boolean): Promise<void> {
  await apiRequest("/api/doctor/whatsapp", { method: "PUT", body: { on } });
}
