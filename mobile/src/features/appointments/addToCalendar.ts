/**
 * "Add to calendar" for a booked consultation (the web hands over an .ics file:
 * src/lib/calendar/consultationIcs.ts). Natively the event goes straight into the phone's default
 * calendar with expo-calendar: "inrange consultation with Dr X", a 30-minute block, an alert 15 minutes
 * before, and the app as the note. Nothing about the patient's health goes in it, and no length is written
 * in words. If calendar access is refused, it falls back to the .ics file in the share sheet.
 */

import * as Calendar from "expo-calendar";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import type { Appointment } from "@/types/appointment";

const BLOCK_MS = 30 * 6e4;
const NOTE = "Video consultation in the inrange app. Join from the app; the call opens 10 minutes before.";
const doctor = (name: string) => (name ? (/^dr\.?\s/i.test(name) ? name : `Dr. ${name}`) : "your doctor");
const titleFor = (appointment: Appointment) => `inrange consultation with ${doctor(appointment.doctorName)}`;

/** "20261028T143000Z", the UTC form calendars expect. */
const icsStamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

function consultationIcs(appointment: Appointment) {
  const start = new Date(appointment.startsAt);
  const end = new Date(start.getTime() + BLOCK_MS);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//inrange//Consultation//EN",
    "BEGIN:VEVENT",
    `UID:${appointment.id}@inrange.co`,
    `DTSTAMP:${icsStamp(new Date())}`,
    `DTSTART:${icsStamp(start)}`,
    `DTEND:${icsStamp(end)}`,
    `SUMMARY:${titleFor(appointment)}`,
    `DESCRIPTION:${NOTE.replace(/[,;]/g, "\\$&")}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT15M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${titleFor(appointment)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

/** The calendar new events go into: iOS's default, else the primary writable one (Android has no "default"). */
async function writableCalendarId(): Promise<string | null> {
  if (Platform.OS === "ios") {
    try {
      const calendar = await Calendar.getDefaultCalendarAsync();
      if (calendar?.allowsModifications) return calendar.id;
    } catch {
      // no default set: pick one below
    }
  }
  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const writable = calendars.filter((c) => c.allowsModifications);
  return (writable.find((c) => c.isPrimary) ?? writable[0])?.id ?? null;
}

async function shareIcs(appointment: Appointment) {
  if (!(await Sharing.isAvailableAsync()))
    throw new Error("Calendar access is off for inrange. Allow it in Settings, or add the time to your calendar by hand.");
  const file = new File(Paths.cache, "inrange-consultation.ics");
  if (file.exists) file.delete();
  file.create();
  file.write(consultationIcs(appointment));
  await Sharing.shareAsync(file.uri, { mimeType: "text/calendar", UTI: "com.apple.ical.ics", dialogTitle: "Add to calendar" });
}

/**
 * "added": the event is in the phone's calendar. "shared": access was refused and the .ics went to the
 * share sheet. Throws an Error with a sentence to show.
 */
export async function addConsultationToCalendar(appointment: Appointment): Promise<"added" | "shared"> {
  const permission = await Calendar.requestCalendarPermissionsAsync();
  if (!permission.granted) {
    await shareIcs(appointment);
    return "shared";
  }
  const calendarId = await writableCalendarId();
  if (!calendarId) throw new Error("This phone has no calendar inrange can add to. Add a calendar account in Settings, then try again.");
  const start = new Date(appointment.startsAt);
  await Calendar.createEventAsync(calendarId, {
    title: titleFor(appointment),
    startDate: start,
    endDate: new Date(start.getTime() + BLOCK_MS),
    timeZone: "Asia/Kolkata",
    notes: NOTE,
    alarms: [{ relativeOffset: -15 }],
  });
  return "added";
}
