// Slot holds and bookings, shared by the schedule routes (routes/care.ts), sales (routes/sales.ts), the team
// (routes/ops.ts) and payments (a paid CONSULTATION_FEE books its held slot). All take a postgres.js transaction.
// Eligibility rules live in the calling route; the one rule kept here is when a follow-up opens, so the patient's
// own booking and their salesperson's can never disagree.
import type { TransactionSql } from "postgres";
import type { sql } from "./db.ts";
import { fail } from "./http.ts";
import { atIst, dayWords } from "./hours.ts";
import { addDoctor } from "./careTeam.ts";

type Sql = TransactionSql | typeof sql;

const DEFAULT_FEE_RUPEES = 499;
const HOLD_MINUTES = 15;

/**
 * A consultation slot (3 Dec 2026 call: 20 minutes, it was 30). Only the doctor's part fits in it: the counsellor
 * carries on in the same call, about an hour in all, so the call never closes at the slot's end
 * (routes/consultations.ts keeps it open 90 minutes from the start).
 */
export const SLOT_MINUTES = 20;

/**
 * Plans include one doctor consultation a month (3 Dec 2026 call; the 23 Nov call's "follow-up at 25 days", which
 * admin's follow-up list in routes/adminSales.ts also counts): the next one is for a day at least 25 days after the
 * last, so the doctor sees the patient before the month's medicine (4 to 5 days to deliver) runs out. The patient and
 * their salesperson are held to it; an admin may book earlier (side effects are seen on request, through the coach).
 */
export const FOLLOW_UP_DAYS = 25;

/**
 * The first day a follow-up may be booked for (YYYY-MM-DD, possibly already past), or null when nothing holds it
 * back: before any consultation the first one is unaffected. Counted from the last consultation that took place
 * (ended, or the doctor came into the room: a doctor who sends the prescription and closes the tab never presses End)
 * or is still to come; a missed one never counts. `except`: the consultation being moved.
 */
export async function followUpFrom(tx: Sql, patientId: number, except = 0): Promise<string | null> {
  const [row] = await tx`
    select to_char(max(s.slot_date) + ${FOLLOW_UP_DAYS}::int, 'YYYY-MM-DD') as day
    from appointments a join doctor_slots s on s.id = a.slot_id
    where a.patient_id = ${patientId} and a.id <> ${except} and a.status <> 'Cancelled'
      and (a.status = 'Completed' or a.started_at is not null
        or (s.slot_date + s.start_time) > (now() at time zone 'Asia/Kolkata'))`;
  return row?.day ?? null;
}

/** "The next consultation can be booked from 29 Dec." */
export const followUpWords = (day: string) => `The next consultation can be booked from ${dayWords(atIst(day, "12:00"))}.`;

/** Refuses, in those words, a follow-up on a day before it opens. The patient's own booking and their salesperson's. */
export async function checkFollowUp(tx: Sql, patientId: number, slotId: number, except = 0) {
  const from = await followUpFrom(tx, patientId, except);
  if (!from) return;
  const [slot] = await tx`select to_char(slot_date, 'YYYY-MM-DD') as day from doctor_slots where id = ${slotId}`;
  if (slot && slot.day < from) fail(409, followUpWords(from));
}

/** A slot that can be taken by `patientId`: free, held by them, or held by someone whose hold ran out. Future only. */
const takeable = (tx: TransactionSql, patientId: number) => tx`
  (s.status = 'Available' or (s.status = 'Held' and (s.held_by = ${patientId} or s.held_until < now())))
  and (s.slot_date + s.start_time) > (now() at time zone 'Asia/Kolkata')`;

/** Holds a slot while the patient pays for it (their own checkout, so the follow-up rule applies). */
export async function holdSlot(tx: TransactionSql, patientId: number, slotId: number): Promise<{
  slotId: number; doctorId: number; slotDate: string; startTime: string; endTime: string; feeRupees: number;
}> {
  await checkFollowUp(tx, patientId, slotId);
  const [row] = await tx`
    update doctor_slots s set status = 'Held', held_by = ${patientId},
      held_until = now() + make_interval(mins => ${HOLD_MINUTES})
    from doctors d
    where s.id = ${slotId} and d.id = s.doctor_id and d.active and ${takeable(tx, patientId)}
    returning s.id, s.doctor_id, to_char(s.slot_date, 'YYYY-MM-DD') as slot_date,
      to_char(s.start_time, 'HH24:MI') as start_time, to_char(s.end_time, 'HH24:MI') as end_time,
      d.consultation_fee_rupees`;
  if (!row) fail(409, "That time was just booked. Choose another.");
  return {
    slotId: row.id, doctorId: row.doctor_id, slotDate: row.slot_date, startTime: row.start_time,
    endTime: row.end_time, feeRupees: row.consultation_fee_rupees ?? DEFAULT_FEE_RUPEES,
  };
}

/** Books the slot for the patient. `prepaid` is informational (payments pass true); checks belong to the caller. */
export async function bookAppointment(tx: TransactionSql, args: {
  patientId: number; slotId: number; reason?: string | null; consultationType?: string; prepaid?: boolean;
}): Promise<{ appointmentId: number }> {
  const [slot] = await tx`
    update doctor_slots s set status = 'Booked', held_by = null, held_until = null
    where s.id = ${args.slotId} and ${takeable(tx, args.patientId)}
    returning s.id, s.doctor_id`;
  if (!slot) fail(409, "That time was just booked. Choose another.");
  const [{ count }] = await tx`
    select count(*)::int as count from appointments where patient_id = ${args.patientId} and status <> 'Cancelled'`;
  const [appt] = await tx`
    insert into appointments (patient_id, doctor_id, slot_id, consultation_type, visit_type, reason)
    values (${args.patientId}, ${slot.doctor_id}, ${slot.id}, ${args.consultationType === "Clinic" ? "Clinic" : "Virtual"},
      ${count > 0 ? "FOLLOW_UP" : "FIRST"}, ${args.reason?.trim() || null})
    returning id`;
  return { appointmentId: appt.id };
}

/**
 * A consultation the team books for the patient (admin, the consultations desk, their salesperson), with no payment
 * asked. A first consultation the patient paid for is now used; one booked before payment is the team's decision.
 * A patient who already has doctors books only with them, so this doctor joins the team.
 */
export async function bookForPatient(tx: TransactionSql, args: {
  patientId: number; slotId: number; doctorId: number; by: number; reason?: string | null;
}): Promise<{ appointmentId: number }> {
  const booked = await bookAppointment(tx, { patientId: args.patientId, slotId: args.slotId, reason: args.reason, prepaid: true });
  await tx`update eligibility set consultation_used = true where user_id = ${args.patientId} and consultation_paid and not consultation_used`;
  const [has] = await tx`select 1 from care_team_doctors where patient_id = ${args.patientId} limit 1`;
  if (has) await addDoctor(tx, args.patientId, args.doctorId, args.by);
  return booked;
}
