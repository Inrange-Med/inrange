// Account deletion, asked for by the patient in the app (App Store 5.1.1(v), Google Play, DPDP Act s.12).
//   POST /api/patient/account/delete   { confirm: "DELETE" } -> { data: { deletedAt } }
// Kept, because the law requires them (medical records and invoices): prescriptions, consultation notes,
// lab bookings and results, payments, consents and the audit log, now under "Deleted account" and a
// tombstone number (an address those records use keeps only city, state and pincode). Erased: name, email,
// mobile, saved addresses, weight log, progress photos (files too),
// lead details and every session. Upcoming consultations are cancelled; the care team gets a task to stop
// any open lab booking or medicine order and to purge the kept records when their retention ends.
import { Hono } from "hono";
import { sql } from "../lib/db.ts";
import { body, fail, ok } from "../lib/http.ts";
import { requirePatient } from "../lib/auth.ts";
import { deleteFile } from "../lib/storage.ts";

export const accountRoutes = new Hono();

accountRoutes.post("/patient/account/delete", async (c) => {
  const me = await requirePatient(c);
  // only a patient deletes their own account here (staff accounts are closed by an admin)
  if (me.role !== "PATIENT") fail(403, "Only a patient account can be deleted from the app.", "NOT_A_PATIENT");
  const { confirm } = await body<{ confirm?: string }>(c);
  if (confirm !== "DELETE") fail(400, "Type DELETE to confirm that you want to delete your account.", "CONFIRMATION_REQUIRED");

  const photos = await sql<{ front_path: string | null; side_path: string | null }[]>`
    select front_path, side_path from progress_photos where patient_id = ${me.id}`;

  const deletedAt = await sql.begin(async (tx) => {
    const [user] = await tx<{ deleted_at: string | null }[]>`select deleted_at from users where id = ${me.id} for update`;
    if (!user) fail(404, "This account was not found.", "NOT_FOUND");
    if (user.deleted_at) return user.deleted_at;

    // as when an admin cancels (routes/ops.ts): the doctor's time opens again while it is still to come
    await tx`update doctor_slots set status = 'Available', held_by = null, held_until = null
             where id in (select slot_id from appointments where patient_id = ${me.id} and status = 'Booked')
               and (slot_date + start_time) > (now() at time zone 'Asia/Kolkata')`;
    await tx`update appointments set status = 'Cancelled'
             where patient_id = ${me.id} and status = 'Booked'`;
    // nothing more goes to a number that is no longer theirs
    await tx`update patient_messages set status = 'SKIPPED', skip_reason = 'Account deleted' where patient_id = ${me.id} and status = 'QUEUED'`;
    // an address a blood test booking, cart or order points at is part of a kept record (and invoices need the
    // place of supply): its personal parts are scrubbed and the city, state and pincode stay. Every other
    // saved address is deleted outright.
    await tx`delete from addresses a where a.user_id = ${me.id}
             and not exists (select 1 from lab_bookings b where b.address_id = a.id)
             and not exists (select 1 from medicine_carts k where k.address_id = a.id)
             and not exists (select 1 from medicine_orders o where o.address_id = a.id)`;
    await tx`update addresses set full_name = null, line1 = 'Address removed', line2 = null, landmark = null,
               latitude = null, longitude = null, eloc = null, is_default = false
             where user_id = ${me.id}`;
    await tx`delete from weight_logs where user_id = ${me.id}`;
    await tx`delete from progress_photos where patient_id = ${me.id}`;
    await tx`delete from lead_captures where user_id = ${me.id}`;
    // their range reports are part of the kept record, without the name (the page then shows nobody's)
    await tx`update range_reports set data = jsonb_set(jsonb_set(data, '{patient,name}', '"Deleted account"'), '{patient,first}', '"you"')
             where patient_id = ${me.id}`;
    await tx`update patient_profiles set first_name = null, last_name = null, reminders = '{}', updated_at = now()
             where user_id = ${me.id}`;
    const [row] = await tx<{ deleted_at: string }[]>`
      update users set full_name = 'Deleted account', email = null, mobile = ${`deleted-${me.id}`}, deleted_at = now()
      where id = ${me.id} returning deleted_at`;
    await tx`update auth_sessions set revoked_at = now() where user_id = ${me.id} and revoked_at is null`;
    await tx`insert into audit_log (patient_id, actor_id, action) values (${me.id}, ${me.id}, 'Account deleted by the patient')`;
    await tx`insert into ops_tasks (kind, priority, patient_id, title, detail, due_at, dedupe_key, history)
             values ('RECONCILE', 'HIGH', ${me.id}, 'Account deleted: stop open bookings and orders',
                     'The patient deleted their account in the app. Cancel any open blood test booking with the lab and any medicine order not yet dispatched, refund what is owed, and purge the kept medical records and invoices when their legal retention period ends.',
                     now(), ${`account-deleted-${me.id}`},
                     ${tx.json([{ at: new Date().toISOString(), by: me.id, what: "Opened" }])})
             on conflict (dedupe_key) do nothing`;
    return row.deleted_at;
  });

  // files last, outside the transaction: a failed removal is retried by hand from the task, never blocks deletion
  await Promise.all(
    photos.flatMap((p) => [p.front_path, p.side_path]).filter((p): p is string => Boolean(p)).map((path) => deleteFile("photos", path).catch(() => false)),
  );
  return ok(c, { deletedAt }, "Your account has been deleted.");
});
