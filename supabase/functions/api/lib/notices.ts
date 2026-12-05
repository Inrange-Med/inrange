// The WhatsApp notices outside the medicine flow: consultations (to the patient and to the doctor, with the
// link that opens the video room), the counsellor's introduction, blood tests, the medical team's review, the
// range report, a doctor's next steps, chat, failed payments, the guide for a new lead and the salesperson's alerts
// about their leads. Each one queues inside the caller's transaction when there is one and returns the message ids;
// the caller passes them to sendNow() once it has committed. Reminders are queued ahead with their send time and
// re-checked before they go (lib/notify.ts), so a moved or cancelled consultation never gets the old reminder.
// docs/backend/whatsapp.md.
import type { TransactionSql } from "postgres";
import { sql } from "./db.ts";
import { env } from "./env.ts";
import { atIst, clockWords, spokenSlot } from "./hours.ts";
import { BLOOD_TEST_PDF, cardPath, RANGE_ASSESSMENT_PDF } from "./messages.ts";
import { queueAndSend, queueMessage } from "./notify.ts";

type Tx = TransactionSql | typeof sql;
type Id = number | null;
const MIN = 60_000;
const HOUR = 60 * MIN;

/**
 * Queues inside a business transaction without ever failing it: a failed statement would abort the whole
 * transaction (a paid booking with it), so the messages get their own savepoint, and a problem is logged.
 */
export async function within(tx: TransactionSql, queue: (sp: TransactionSql) => Promise<Id[]>): Promise<Id[]> {
  try {
    return await tx.savepoint((sp) => queue(sp));
  } catch (e) {
    console.error("notice not queued", (e as Error).message);
    return [];
  }
}

/** The first name a message greets: the profile's, else the account's, else the free check's (a lead), else "there". */
export async function firstName(tx: Tx, userId: number): Promise<string> {
  const [r] = await tx`select coalesce(nullif(p.first_name, ''), nullif(split_part(u.full_name, ' ', 1), ''), nullif(c.data->>'firstName', ''), 'there') as name
                       from users u left join patient_profiles p on p.user_id = u.id left join lead_captures c on c.user_id = u.id
                       where u.id = ${userId}`;
  return r?.name || "there";
}

async function appointment(tx: Tx, appointmentId: number) {
  const [a] = await tx`
    select a.id, a.patient_id, a.doctor_id, a.slot_id, a.visit_type, d.full_name as doctor,
      to_char(s.slot_date, 'YYYY-MM-DD') as slot_date, to_char(s.start_time, 'HH24:MI') as start_time
    from appointments a join doctor_slots s on s.id = a.slot_id join doctors d on d.id = a.doctor_id
    where a.id = ${appointmentId}`;
  return a ?? null;
}

/** The booking's own reminders: the day before (when booked well ahead) and a quarter of an hour before, to both. */
// deno-lint-ignore no-explicit-any
async function reminders(tx: Tx, a: Record<string, any>, name: string): Promise<Id[]> {
  const startsAt = atIst(a.slot_date, a.start_time);
  const ahead = startsAt.getTime() - Date.now();
  const base = { appointmentId: a.id, slotId: a.slot_id, links: [String(a.id)] };
  const key = `appt:${a.id}:s${a.slot_id}`;
  const ids: Id[] = [];
  if (ahead > 26 * HOUR)
    ids.push(await queueMessage(tx, { ...base, patientId: a.patient_id, kind: "APPT_REMINDER", values: [name, a.doctor, spokenSlot(a.slot_date, a.start_time)],
      dedupeKey: `${key}:day`, sendAfter: new Date(startsAt.getTime() - 24 * HOUR) }));
  if (ahead > 30 * MIN) {
    const soon = new Date(startsAt.getTime() - 15 * MIN);
    ids.push(await queueMessage(tx, { ...base, patientId: a.patient_id, kind: "APPT_SOON", values: [name, a.doctor, clockWords(a.start_time)], dedupeKey: `${key}:soon`, sendAfter: soon }));
    ids.push(await queueMessage(tx, { ...base, patientId: a.doctor_id, kind: "DR_SOON", values: [clockWords(a.start_time)], dedupeKey: `${key}:dr-soon`, sendAfter: soon }));
  }
  return ids;
}

/**
 * The counsellor's introduction (3 Dec 2026 call): once per patient ever, with their first consultation, when their
 * salesperson ("counsellor" to patients) is active and has a photo for the card. No re-check before it goes: it is
 * sent at once, with the booking.
 */
// deno-lint-ignore no-explicit-any
async function counsellorIntro(tx: Tx, a: Record<string, any>, name: string): Promise<Id> {
  const [s] = await tx`select s.id, s.full_name from patient_profiles p join salespeople s on s.id = p.salesperson_id
                       where p.user_id = ${a.patient_id} and s.active and coalesce(s.photo_url, '') <> ''`;
  if (!s) return null;
  return await queueMessage(tx, {
    patientId: a.patient_id, kind: "COUNSELLOR_INTRO", values: [name, s.full_name], header: env.appUrl + cardPath("counsellor", s.id),
    appointmentId: a.id, dedupeKey: `counsellor:${a.patient_id}`,
  });
}

/** A consultation was booked (paid or prepaid): the patient's confirmation with the doctor's card, the doctor's notice, the reminders. */
export async function appointmentBooked(tx: Tx, appointmentId: number): Promise<Id[]> {
  const a = await appointment(tx, appointmentId);
  if (!a) return [];
  const name = await firstName(tx, a.patient_id);
  const when = spokenSlot(a.slot_date, a.start_time);
  const base = { appointmentId: a.id, slotId: a.slot_id, links: [String(a.id)] };
  const key = `appt:${a.id}:s${a.slot_id}`;
  const booked = await queueMessage(tx, { ...base, patientId: a.patient_id, kind: "APPT_BOOKED", values: [name, a.doctor, when],
    header: env.appUrl + cardPath("doctor", a.doctor_id), dedupeKey: `${key}:booked` });
  // after the confirmation, on its own savepoint: a problem with the counsellor's card (its columns not migrated yet,
  // say) never costs the booking's own messages
  const intro = a.visit_type !== "FIRST" ? null : "savepoint" in tx
    ? await tx.savepoint((sp) => counsellorIntro(sp, a, name)).catch((e) => (console.error("counsellor intro", (e as Error).message), null))
    : await counsellorIntro(tx, a, name);
  return [
    booked,
    intro,
    await queueMessage(tx, { ...base, patientId: a.doctor_id, kind: "DR_BOOKED",
      values: [a.visit_type === "FIRST" ? "first consultation" : "follow-up consultation", when], dedupeKey: `${key}:dr-booked` }),
    ...(await reminders(tx, a, name)),
  ];
}

/** The patient moved it: both hear the new time; the old reminders are dropped (the slot changed) and new ones queued. */
export async function appointmentMoved(tx: Tx, appointmentId: number, from: { slotDate: string; startTime: string }): Promise<Id[]> {
  const a = await appointment(tx, appointmentId);
  if (!a) return [];
  const name = await firstName(tx, a.patient_id);
  const when = spokenSlot(a.slot_date, a.start_time);
  const base = { appointmentId: a.id, slotId: a.slot_id, links: [String(a.id)] };
  const key = `appt:${a.id}:s${a.slot_id}`;
  return [
    await queueMessage(tx, { ...base, patientId: a.patient_id, kind: "APPT_MOVED", values: [name, a.doctor, when], dedupeKey: `${key}:moved` }),
    await queueMessage(tx, { ...base, patientId: a.doctor_id, kind: "DR_MOVED", values: [spokenSlot(from.slotDate, from.startTime), when], dedupeKey: `${key}:dr-moved` }),
    ...(await reminders(tx, a, name)),
  ];
}

/** Someone opened the room: the other one hears it, once, if they are not in yet (lib/notify.ts checks again). */
export async function joined(appointmentId: number, who: "doctor" | "patient"): Promise<Id[]> {
  const a = await appointment(sql, appointmentId);
  if (!a) return [];
  const base = { appointmentId: a.id, slotId: a.slot_id, links: [String(a.id)] };
  const key = `appt:${a.id}:s${a.slot_id}`;
  return [who === "doctor"
    ? await queueMessage(sql, { ...base, patientId: a.patient_id, kind: "DOCTOR_WAITING", values: [await firstName(sql, a.patient_id), a.doctor], dedupeKey: `${key}:doctor-in` })
    : await queueMessage(sql, { ...base, patientId: a.doctor_id, kind: "DR_PATIENT_WAITING", values: [clockWords(a.start_time)], dedupeKey: `${key}:patient-in` })];
}

/** The call ended: the doctor is reminded an hour later if the prescription has not been sent by then. */
export async function callEnded(appointmentId: number): Promise<Id[]> {
  const a = await appointment(sql, appointmentId);
  if (!a) return [];
  return [await queueMessage(sql, {
    patientId: a.doctor_id, kind: "DR_NOTE_TO_SIGN", values: [clockWords(a.start_time)], appointmentId: a.id, links: [String(a.id)],
    dedupeKey: `appt:${a.id}:note`, sendAfter: new Date(Date.now() + HOUR),
  })];
}

/** The lab the confirmation names (3 Dec 2026 call). ponytail: lab_bookings.provider is only "redcliffe" (or "mock" in test mode), so one name; key it by provider when a second lab joins. */
const LAB_NAME = "Redcliffe Labs";

/**
 * A paid home collection, however it was booked (the patient, the team, a payment link, a payment marked by hand):
 * the confirmation with the preparation guide, a reminder the evening before (6 pm) and one an hour before the
 * window opens, each only when still ahead. Each reminder is keyed on the time it names, so a move queues new ones.
 */
export async function labBooked(tx: Tx, bookingId: string, moved = false): Promise<Id[]> {
  const [b] = await tx`select id, user_id, status, slot_id, to_char(slot_date, 'YYYY-MM-DD') as slot_date, slot_start, slot_end
                       from lab_bookings where id = ${bookingId}`;
  if (!b || b.status !== "BOOKED" || !b.slot_date || !b.slot_start) return [];
  const name = await firstName(tx, b.user_id);
  const start = String(b.slot_start).slice(0, 5);
  const window = b.slot_end ? `${clockWords(start)} to ${clockWords(b.slot_end)}` : clockWords(start);
  const day = spokenSlot(b.slot_date, start).replace(/, [^,]+$/, "");
  const evening = new Date(atIst(b.slot_date, "18:00").getTime() - 24 * HOUR);
  const soon = new Date(atIst(b.slot_date, start).getTime() - HOUR);
  const base = { patientId: b.user_id, labBookingId: b.id, links: [b.id], slotDate: b.slot_date, slotId: b.slot_id };
  const key = `lab:${b.id}:${b.slot_date}:${start}`;
  return [
    // a moved collection is told again, once per new time
    await queueMessage(tx, { ...base, kind: "LAB_BOOKED", values: [name, LAB_NAME, `${day}, ${window}`], header: env.appUrl + BLOOD_TEST_PDF,
      dedupeKey: moved ? `lab:${b.id}:moved:${b.slot_date}:${b.slot_start}` : `lab:${b.id}:booked` }),
    evening.getTime() > Date.now() + HOUR
      ? await queueMessage(tx, { ...base, kind: "LAB_TOMORROW", values: [name, window], dedupeKey: `${key}:tomorrow`, sendAfter: evening })
      : null,
    // a few minutes' margin: a reminder that could only go out late would be dropped by its one-hour TTL anyway
    soon.getTime() > Date.now() + 5 * MIN
      ? await queueMessage(tx, { ...base, kind: "LAB_SOON", values: [name, clockWords(start)], dedupeKey: `${key}:soon`, sendAfter: soon })
      : null,
  ];
}

/** What the lab told us that the patient needs to hear: the report, or a cancelled collection. */
export async function labEvent(bookingId: string, event: string): Promise<Id[]> {
  if (event !== "REPORT_READY" && event !== "CANCELLED") return [];
  const [b] = await sql`select id, user_id, paid_at, to_char(slot_date, 'YYYY-MM-DD') as slot_date, slot_start from lab_bookings where id = ${bookingId}`;
  // a hold that was never paid for is not a booking the patient made: its lapse says nothing
  if (!b || (event === "CANCELLED" && !b.paid_at)) return [];
  const name = await firstName(sql, b.user_id);
  if (event === "REPORT_READY")
    return [await queueMessage(sql, { patientId: b.user_id, kind: "REPORT_READY", values: [name], labBookingId: b.id, dedupeKey: `lab:${b.id}:report` })];
  const day = b.slot_date ? spokenSlot(b.slot_date, b.slot_start ?? "09:00").replace(/, [^,]+$/, "") : "your chosen day";
  return [await queueMessage(sql, { patientId: b.user_id, kind: "LAB_CANCELLED", values: [name, day], labBookingId: b.id, dedupeKey: `lab:${b.id}:cancelled` })];
}

/** The medical team's decision on the blood tests: book now, or read the note. A later decision is a new message. */
export async function reviewDecided(tx: Tx, patientId: number, decision: "APPROVED" | "NOT_APPROVED"): Promise<Id[]> {
  const name = await firstName(tx, patientId);
  return [await queueMessage(tx, {
    patientId, kind: decision === "APPROVED" ? "REVIEW_APPROVED" : "REVIEW_NOTE", values: [name],
    dedupeKey: `review:${patientId}:${decision}:${new Date().toISOString().slice(0, 16)}`,
  })];
}

/**
 * A counsellor's range report is ready (it is written elsewhere): the patient hears it once per report, with the
 * button that opens it. Never throws: the caller's own work goes on whatever happens here.
 */
export async function rangeReport(patientId: number, reportId: string | number, counsellorName: string): Promise<void> {
  await queueAndSend({
    patientId, kind: "RANGE_REPORT", values: [await firstName(sql, patientId), counsellorName.trim() || "your counsellor"],
    links: [String(reportId)], dedupeKey: `range-report:${reportId}`,
  }).catch((e) => console.error("range report notice", patientId, (e as Error).message));
}

/**
 * Someone became a lead (the free check's details, or a first sign-in): the range assessment guide, 30 minutes on
 * and in daytime, once per person ever. lib/notify.ts drops it if by then they have paid anything or have not opted
 * in to WhatsApp (and, once live, if theirs is a test number).
 */
export async function leadGuide(userId: number): Promise<Id[]> {
  return [await queueMessage(sql, {
    patientId: userId, kind: "RANGE_GUIDE", values: [await firstName(sql, userId)], header: env.appUrl + RANGE_ASSESSMENT_PDF,
    dedupeKey: `guide:${userId}`, sendAfter: new Date(Date.now() + 30 * MIN),
  })];
}

/** "Mon, 7 Dec, 10:30 am" for an instant, in India time. */
const spokenAt = (d: Date) => {
  const w = new Date(d.getTime() + 5.5 * HOUR).toISOString();
  return spokenSlot(w.slice(0, 10), w.slice(11, 16));
};

/**
 * A lead was given to a salesperson (5 Dec 2026: by itself at sign-up, or by hand; never when it is taken away): they
 * hear it at once with the time it is to be called by (`due`, lib/leads.ts callBy), and again at that time if no call
 * has been noted since (lib/notify.ts drops it then if it was called or paid, moved to someone else, or they left the
 * team). Only for a salesperson who turned on WhatsApp alerts on the sales panel; never the lead's name.
 */
export async function leadAssigned(tx: Tx, leadId: number, salespersonId: number, due: Date): Promise<Id[]> {
  const [s] = await tx`select user_id from salespeople where id = ${salespersonId} and user_id is not null`;
  if (!s) return [];
  const base = { patientId: s.user_id, values: [spokenAt(due)], links: [String(leadId)] };
  // keyed by the minute it was given: the same call twice queues nothing more, a lead given again later is new
  const key = `lead:${leadId}:s${salespersonId}:${new Date().toISOString().slice(0, 16)}`;
  return [
    await queueMessage(tx, { ...base, kind: "TEAM_NEW_LEAD", dedupeKey: `${key}:new` }),
    await queueMessage(tx, { ...base, kind: "TEAM_LEAD_LATE", dedupeKey: `${key}:late`, sendAfter: due }),
  ];
}

/** A plan started from a paid payment link: the patient hears the money arrived and what happens next. */
export async function planStarted(tx: Tx, patientId: number, planName: string, linkId: string): Promise<Id[]> {
  return [await queueMessage(tx, { patientId, kind: "PLAN_STARTED", values: [await firstName(tx, patientId), planName], dedupeKey: `plan:${linkId}:started` })];
}

/** A chat message: the other side hears there is one, at most once an hour per conversation. The words stay in the app. */
export async function chatMessage(s: { id: number; patient_id: number; doctor_id: number }, from: "PATIENT" | "DOCTOR"): Promise<Id[]> {
  const hour = new Date().toISOString().slice(0, 13);
  if (from === "PATIENT")
    return [await queueMessage(sql, { patientId: s.doctor_id, kind: "DR_PATIENT_MESSAGE", values: [], links: [String(s.patient_id)], dedupeKey: `chat:${s.id}:dr:${hour}` })];
  const [d] = await sql`select full_name from doctors where id = ${s.doctor_id}`;
  return [await queueMessage(sql, {
    patientId: s.patient_id, kind: "DOCTOR_REPLIED", values: [await firstName(sql, s.patient_id), d?.full_name ?? "Your doctor"],
    links: [String(s.doctor_id)], dedupeKey: `chat:${s.id}:pt:${hour}`,
  })];
}

const PAID_FOR: Record<string, string> = {
  CONSULTATION_FEE: "your consultation", LAB_BOOKING: "your blood tests", PLAN: "your plan", MEDICINE_ORDER: "your medicines order",
};

/**
 * Razorpay said a payment failed. It is not final (a UPI retry can still be captured), so the message waits
 * a quarter of an hour and is dropped if the payment went through by then.
 */
export async function paymentFailed(o: { id: string; user_id: number; purpose: string }): Promise<Id[]> {
  return [await queueMessage(sql, {
    patientId: o.user_id, kind: "PAYMENT_FAILED", values: [await firstName(sql, o.user_id), PAID_FOR[o.purpose] ?? "your order"],
    paymentOrderId: o.id, cartId: null, dedupeKey: `pay:${o.id}:failed`, sendAfter: new Date(Date.now() + 15 * MIN),
  })];
}
