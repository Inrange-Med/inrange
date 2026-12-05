// The inrange team's admin area. Mounted at /api. Every route: role ADMIN. Real data only (lib/auth.ts liveOnly)
// leaves test patients out of the reviews and test doctors out of the Doctors list.
//   GET   /admin/reviews                      waiting eligibility reviews (oldest first), the last 20 decided, and
//                                             patients still waiting on a home blood test (awaitingLab)
//   GET   /admin/reviews/waiting              { waiting }: how many wait, for the count on the menu
//   GET   /admin/patients/:patientId/review   { review | null, reports }: one patient's review (as on the list) and
//                                             every report on their record, for the lead's page and the patient's sheet
//   POST  /admin/reviews/:patientId           { decision: "APPROVED" | "NOT_APPROVED", note? }
//   POST  /admin/lab-bookings/:id/simulate    { event: SAMPLE_COLLECTED | REPORT_READY } dry runs only (labSimulation)
//   POST  /admin/patients/:id/hide            takes the patient off the dashboards, and off their salesperson
//   DELETE /admin/patients/:id/hide           brings them back (to nobody's list: a salesperson is given again by hand)
//   GET   /admin/hidden                       the people off the dashboards: name, mobile, when, by whom
//   GET   /admin/doctors                      every doctor, with their mobile, status and hours
//   POST  /admin/doctors                      { mobile, fullName, specialization, qualification, registrationNo,
//                                               council?, experience?, languages?, about?, consultationFeeRupees?,
//                                               email?, homeAddress?, clinicName?, clinicAddress?, clinicPincode?,
//                                               photoUrl?, signatureUrl?, socials?, patientsTreated? }
//   PATCH /admin/doctors/:doctorId            any of the fields above except mobile, and { active }
//   GET   /admin/doctors/:doctorId/signature  the signature picture on file (admin only; never shown to patients)
//   POST  /admin/uploads                      multipart { file, kind: "photo" | "signature" } -> { url }: a staff photo
//                                             (a public link: it is drawn on cards sent to patients) or a doctor's
//                                             signature (a private path for signatureUrl, never a link)
// A doctor's hours are set by the doctor, or by admin on the Doctors page (routes/availability.ts, ?doctorId=).
import { Hono } from "hono";
import type { Context } from "hono";
import { sql } from "../lib/db.ts";
import { body, fail, intParam, ok, todayIST } from "../lib/http.ts";
import { type AuthUser, liveOnly, livePatient, noTests, requireDesk, requireUser } from "../lib/auth.ts";
import { setEligibility } from "../lib/eligibility.ts";
import { downloadFile, signedUrl, uploadFile } from "../lib/storage.ts";
import { MIME, sniff } from "../lib/fileCheck.ts";
import { bookingQuery, refreshAtLab, simulateLab, toLabBooking } from "./labs.ts";
import { reportsOf } from "./patient.ts";
import { env } from "../lib/env.ts";
import { redcliffeLive } from "../integrations/redcliffe.ts";
import * as notices from "../lib/notices.ts";
import { sendNow } from "../lib/notify.ts";

export const adminRoutes = new Hono();

const requireAdmin = async (c: Context) => {
  const me = await requireUser(c, "ADMIN");
  if (me.role !== "ADMIN") fail(403, "You do not have access to this.");
  return me;
};

const ist = (d: unknown): string | null =>
  d ? new Date(new Date(d as string).getTime() + 19_800_000).toISOString().slice(0, 19) + "+05:30" : null;

// ---------- eligibility reviews ----------

/** The reviews as the list shows them, each with its reports. `only`: one patient's, waiting or decided (4 Dec 2026). */
async function reviews(me: AuthUser, only?: number) {
  const rows = await sql`
    select e.user_id, e.path, e.stage, e.review_note, e.lab_booking_id, e.updated_at, e.reviewed_at,
      u.mobile, coalesce(nullif(trim(concat_ws(' ', pp.first_name, pp.last_name)), ''), u.full_name) as name,
      pp.age_years, pp.gender, rv.full_name as reviewed_by_name
    from eligibility e join users u on u.id = e.user_id
    left join patient_profiles pp on pp.user_id = e.user_id
    left join users rv on rv.id = e.reviewed_by
    where ${only ? sql`e.user_id = ${only} and e.stage in ('UNDER_REVIEW', 'APPROVED', 'NOT_APPROVED')`
      : sql`(e.stage = 'UNDER_REVIEW' or (e.stage in ('APPROVED', 'NOT_APPROVED') and e.reviewed_at is not null))`} ${liveOnly(me, "u.mobile")}
    order by case when e.stage = 'UNDER_REVIEW' then 0 else 1 end,
      case when e.stage = 'UNDER_REVIEW' then e.updated_at end asc, e.reviewed_at desc
    limit 120`;
  const ids = rows.map((r) => r.user_id);
  const reports = ids.length ? await sql`
    select r.id, r.user_id, r.title, r.file_name, r.file_path, r.mime_type, r.size_bytes, r.source, r.lab_booking_id,
      r.uploaded_at, r.review_status, r.file_meta,
      -- the same file anywhere else: under another patient it is a warning; under this one, a repeat
      (select coalesce(json_agg(json_build_object('mobile', ou.mobile, 'samePatient', o.user_id = r.user_id,
          'status', o.review_status, 'uploadedAt', o.uploaded_at) order by o.uploaded_at), '[]')
        from reports o join users ou on ou.id = o.user_id
        where r.sha256 is not null and o.sha256 = r.sha256 and o.id <> r.id ${liveOnly(me, "ou.mobile")}) as same_file
    from reports r join eligibility e on e.user_id = r.user_id
    where r.user_id in ${sql(ids)} and (r.purpose = 'ELIGIBILITY' or (r.lab_booking_id is not null and r.lab_booking_id = e.lab_booking_id))
    order by r.uploaded_at desc` : [];
  const toReview = (r: Record<string, unknown>) => ({
    patientId: r.user_id, name: r.name ?? "", mobile: r.mobile, age: r.age_years ?? null, gender: r.gender ?? null,
    path: r.path, stage: r.stage, note: r.review_note ?? null, labBookingId: r.lab_booking_id ?? null,
    waitingSince: ist(r.updated_at), decidedAt: ist(r.reviewed_at), decidedBy: r.reviewed_by_name ?? null,
  });
  const withReports = await Promise.all(rows.map(async (r) => ({
    ...toReview(r),
    // newest first; enough to compare a new upload with the ones before it
    reports: await Promise.all(reports.filter((x) => x.user_id === r.user_id).slice(0, 6).map(async (x) => ({
      id: x.id, title: x.title ?? x.file_name ?? "Report", source: x.source === "LAB" ? "LAB" : "UPLOAD",
      kind: x.mime_type === "application/pdf" ? "pdf" : "image", fileName: x.file_name ?? null, sizeBytes: x.size_bytes ?? null,
      uploadedAt: ist(x.uploaded_at), reviewStatus: x.review_status ?? null,
      file: x.file_path ? `/api/files/reports/${x.id}` : null,
      // ponytail: the signed link stays until the web app that opens `file` is live; then delete it
      url: await signedUrl("reports", x.file_path),
      facts: {
        producer: x.file_meta?.producer ?? null, creator: x.file_meta?.creator ?? null,
        created: x.file_meta?.created ?? null, modified: x.file_meta?.modified ?? null,
        encrypted: Boolean(x.file_meta?.encrypted), read: Boolean(x.file_meta),
      },
      sameFile: (x.same_file ?? []).map((o: Record<string, unknown>) => ({
        mobile: o.mobile, samePatient: o.samePatient, reviewStatus: o.status ?? null, uploadedAt: ist(o.uploadedAt),
      })),
    }))),
  })));
  return withReports;
}

adminRoutes.get("/admin/reviews", async (c) => {
  const me = await requireAdmin(c);
  await refreshAtLab();
  const withReports = await reviews(me);
  return ok(c, {
    waiting: withReports.filter((r) => r.stage === "UNDER_REVIEW"),
    decided: withReports.filter((r) => r.stage !== "UNDER_REVIEW").slice(0, 20),
    awaitingLab: await awaitingLab(me),
    labSimulation: labSimulation(),
  });
});

/** How many wait, for the count beside Reviews in admin's menu (4 Dec 2026: the founder could not find the report). */
adminRoutes.get("/admin/reviews/waiting", async (c) => {
  const me = await requireAdmin(c);
  const [r] = await sql`select count(*)::int as n from eligibility e join users u on u.id = e.user_id
    where e.stage = 'UNDER_REVIEW' ${liveOnly(me, "u.mobile")}`;
  return ok(c, { waiting: r.n });
});

/**
 * One patient's blood reports where the team looks for them (the lead's page, the patient's sheet): the review to
 * decide, exactly as on Reviews, and every report on their record. Asks the lab first, so a ready report is in.
 */
adminRoutes.get("/admin/patients/:patientId/review", async (c) => {
  const me = await requireAdmin(c);
  const patientId = intParam(c.req.param("patientId"), "patient");
  await refreshAtLab(patientId, 1);
  const [[review], reports] = await Promise.all([reviews(me, patientId), reportsOf(patientId)]);
  await sql`insert into audit_log (patient_id, actor_id, action)
            select ${patientId}, ${me.id}, 'Viewed the blood reports (admin)' where exists (select 1 from users where id = ${patientId})`;
  return ok(c, { review: review ?? null, reports });
});

const LAB_STAGES = ["LAB_SCHEDULED", "SAMPLE_COLLECTED"];

/**
 * Patients whose eligibility waits on a home blood test, so the admin sees what is coming. Their
 * report joins the review list by itself once the lab sends it (webhook, or the refresh below).
 */
async function awaitingLab(me: AuthUser) {
  const rows = await sql`
    select e.user_id, e.stage, u.mobile, coalesce(nullif(trim(concat_ws(' ', pp.first_name, pp.last_name)), ''), u.full_name) as name,
      b.id as booking_id, b.status, to_char(b.slot_date, 'YYYY-MM-DD') as slot_date, b.slot_start, b.slot_end,
      b.package_name, b.needs_attention, b.updated_at
    from eligibility e join users u on u.id = e.user_id
    left join patient_profiles pp on pp.user_id = e.user_id
    left join lab_bookings b on b.id = e.lab_booking_id
    where e.stage in ${sql(LAB_STAGES)} ${liveOnly(me, "u.mobile")}
    order by b.slot_date nulls last, b.slot_start
    limit 60`;
  return rows.map((r) => ({
    patientId: r.user_id, name: r.name ?? "", mobile: r.mobile, bookingId: r.booking_id ?? null, status: r.status ?? null,
    slotDate: r.slot_date ?? null, slotStart: r.slot_start ?? null, slotEnd: r.slot_end ?? null,
    packageName: r.package_name ?? null, needsAttention: Boolean(r.needs_attention), updatedAt: ist(r.updated_at),
  }));
}

/** Dry runs: the lab path can be walked by hand (mock mode, or PILOT_LAB_SIMULATION=1 with Redcliffe on). */
const labSimulation = () => !redcliffeLive() || env.pilotLabSimulation;

adminRoutes.post("/admin/lab-bookings/:id/simulate", async (c) => {
  await requireAdmin(c);
  if (!labSimulation()) fail(404, "This feature is not available.");
  const [row] = await bookingQuery(sql, c.req.param("id"));
  if (!row) fail(404, "That lab booking was not found.");
  const { event } = await body<{ event?: string }>(c);
  return ok(c, toLabBooking(await simulateLab(row, event)), "Simulated");
});

adminRoutes.post("/admin/reviews/:patientId", async (c) => {
  const me = await requireAdmin(c);
  const patientId = intParam(c.req.param("patientId"), "patient");
  const input = await body<{ decision?: string; note?: string }>(c);
  const decision = input.decision === "APPROVED" || input.decision === "NOT_APPROVED" ? input.decision : null;
  if (!decision) fail(400, "Choose Approve or Not approved.");
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 500) : "";
  if (decision === "NOT_APPROVED" && !note) fail(400, "Add a short note for the patient on what happens next.");
  const [e] = await sql`select stage from eligibility where user_id = ${patientId}`;
  if (!e || !["UNDER_REVIEW", "APPROVED", "NOT_APPROVED"].includes(e.stage)) fail(409, "This patient has nothing to review yet.");
  const messages = await sql.begin(async (tx) => {
    await setEligibility(tx, patientId, { stage: decision!, review_note: note || null });
    await tx`update eligibility set reviewed_by = ${me.id}, reviewed_at = now() where user_id = ${patientId}`;
    // the patient's Reports tab shows the decision on the reports it was made from
    await tx`update reports r set review_status = ${decision!}, review_note = ${note || null}
      from eligibility e where e.user_id = ${patientId} and r.user_id = e.user_id
        and (r.purpose = 'ELIGIBILITY' or (r.lab_booking_id is not null and r.lab_booking_id = e.lab_booking_id))`;
    // the patient hears the outcome on WhatsApp: book now, or read the note (the note itself stays in the app)
    return await notices.within(tx, (sp) => notices.reviewDecided(sp, patientId, decision!));
  });
  await sendNow(messages);
  return ok(c, null, decision === "APPROVED" ? "Approved" : "Marked not approved");
});

// ---------- off the dashboards (5 Dec 2026) ----------
// Team members signed up as patients with their own numbers to try the product, and showed up as real leads on
// every staff screen. Taken off the dashboards, nobody on the team sees them anywhere (lib/auth.ts); they stay a
// patient and still sign in. These routes name the patient `:id`, never `:patientId`: requireUser answers 404 for
// a hidden :patientId, and bringing someone back has to reach them.

/** A patient this admin may see but for the mark (real data only still hides a test patient). */
async function markable(me: AuthUser, id: number) {
  const [p] = await sql`select u.id, coalesce(nullif(trim(concat_ws(' ', pp.first_name, pp.last_name)), ''), u.full_name, 'This patient') as name
    from users u left join patient_profiles pp on pp.user_id = u.id
    where u.id = ${id} and u.role = 'PATIENT' ${noTests(me, "u.mobile")}`;
  return (p ?? fail(404, "That patient was not found.")) as { id: number; name: string };
}

adminRoutes.post("/admin/patients/:id/hide", async (c) => {
  const me = await requireAdmin(c);
  const p = await markable(me, intParam(c.req.param("id"), "patient"));
  await sql.begin(async (tx) => {
    const [u] = await tx`update users set hidden_at = now(), hidden_by = ${me.id} where id = ${p.id} and hidden_at is null returning id`;
    if (!u) return; // off already
    // nothing about them stays on a salesperson's list
    const [was] = await tx`select salesperson from patient_profiles where user_id = ${p.id}`;
    await tx`update patient_profiles set salesperson_id = null, salesperson = null where user_id = ${p.id}`;
    await tx`insert into audit_log (patient_id, actor_id, action)
             values (${p.id}, ${me.id}, ${`Taken off the dashboards${was?.salesperson ? `, and off ${was.salesperson}'s leads` : ""}`})`;
  });
  return ok(c, null, `${p.name} is off the dashboards. They can still sign in.`);
});

adminRoutes.delete("/admin/patients/:id/hide", async (c) => {
  const me = await requireAdmin(c);
  const p = await markable(me, intParam(c.req.param("id"), "patient"));
  await sql`with u as (update users set hidden_at = null, hidden_by = null where id = ${p.id} and hidden_at is not null returning id)
            insert into audit_log (patient_id, actor_id, action) select id, ${me.id}, 'Back on the dashboards' from u`;
  return ok(c, null, `${p.name} is back on the dashboards, with no salesperson.`);
});

adminRoutes.get("/admin/hidden", async (c) => {
  const me = await requireAdmin(c);
  const rows = await sql`
    select u.id, u.mobile, u.hidden_at, hb.full_name as hidden_by,
      coalesce(nullif(trim(concat_ws(' ', pp.first_name, pp.last_name)), ''), u.full_name) as name
    from users u left join patient_profiles pp on pp.user_id = u.id left join users hb on hb.id = u.hidden_by
    where u.role = 'PATIENT' and u.hidden_at is not null ${noTests(me, "u.mobile")}
    order by u.hidden_at desc`;
  return ok(c, rows.map((r) => ({ id: String(r.id), name: r.name ?? null, mobile: r.mobile, hiddenAt: ist(r.hidden_at), hiddenBy: r.hidden_by ?? null })));
});

// ---------- doctors ----------

type DoctorInput = Partial<{
  mobile: string; fullName: string; specialization: string; qualification: string; registrationNo: string;
  council: string; experience: string; languages: string[]; about: string; consultationFeeRupees: number | null;
  active: boolean; email: string; homeAddress: string; clinicName: string; clinicAddress: string; clinicPincode: string;
  photoUrl: string; signatureUrl: string; socials: string; patientsTreated: string;
}>;

const text = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
/** An optional detail: empty clears it. */
const optional = (v: unknown, max: number) => {
  const t = text(v, max);
  return t === undefined ? undefined : t || null;
};

/**
 * A photo drawn on the cards sent to patients: an absolute https link (an upload here gives one), or a site path
 * starting with "/" (a portrait already on the site). Anything else is refused. Shared with the sales team (routes/ops.ts).
 */
export function photoLink(v: unknown): string | null | undefined {
  const link = optional(v, 500);
  if (link && !/^https:\/\/\S+$/.test(link) && !/^\/[^/\s]\S*$/.test(link))
    fail(400, "The photo needs a link starting with https://, or a site path starting with /.");
  return link;
}

function doctorFields(input: DoctorInput, creating: boolean) {
  const f = {
    full_name: text(input.fullName, 120),
    specialization: text(input.specialization, 120),
    qualification: text(input.qualification, 200),
    registration_no: text(input.registrationNo, 60),
    council: optional(input.council, 120),
    experience: text(input.experience, 60),
    about: text(input.about, 1000),
    languages: Array.isArray(input.languages) ? input.languages.map((l) => String(l).trim()).filter(Boolean).slice(0, 8) : undefined,
    consultation_fee_rupees: input.consultationFeeRupees === null ? null
      : input.consultationFeeRupees === undefined ? undefined : Number(input.consultationFeeRupees),
    active: typeof input.active === "boolean" ? input.active : undefined,
    // 3 Dec 2026 call, the client's doctor onboarding form. Email, home address and signature are the team's only.
    email: typeof input.email === "string" ? optional(input.email.toLowerCase(), 120) : undefined,
    home_address: optional(input.homeAddress, 300),
    clinic_name: optional(input.clinicName, 120),
    practice_address: optional(input.clinicAddress, 300),
    clinic_pincode: optional(input.clinicPincode, 6),
    photo_url: photoLink(input.photoUrl),
    // only a path POST /admin/uploads gave, never a link from elsewhere; sent only with a new picture
    signature_url: text(input.signatureUrl, 60) || undefined,
    socials: optional(input.socials, 500),
    patients_treated: optional(input.patientsTreated, 40),
  };
  if (f.consultation_fee_rupees != null && (!Number.isInteger(f.consultation_fee_rupees) || f.consultation_fee_rupees < 0))
    fail(400, "The fee is a whole number of rupees.");
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email)) fail(400, "That email does not look right.");
  if (f.clinic_pincode && !/^[1-9]\d{5}$/.test(f.clinic_pincode)) fail(400, "The clinic pincode is 6 digits.");
  if (f.signature_url && !/^[0-9a-f-]{36}\.(png|jpg)$/.test(f.signature_url)) fail(400, "Upload the signature again.");
  if (creating) {
    if (!f.full_name) fail(400, "Add the doctor's full name.");
    if (!f.registration_no) fail(400, "Add the medical council registration number.");
    if (!f.specialization) fail(400, "Add the specialisation.");
  }
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));
}

const doctorSelect = (me: AuthUser) => sql`
  select d.id, u.mobile, d.full_name, d.specialization, d.qualification, d.registration_no, d.council, d.experience,
    d.languages, d.about, d.consultation_fee_rupees, d.active, d.email, d.home_address, d.clinic_name, d.practice_address,
    d.clinic_pincode, d.photo_url, d.signature_url is not null as has_signature, d.socials, d.patients_treated,
    not exists (select 1 from doctor_hours h where h.doctor_id = d.id) as uses_default_hours,
    (select count(*)::int from appointments a join doctor_slots s on s.id = a.slot_id
      where a.doctor_id = d.id and a.status in ('Booked', 'InProgress') and s.slot_date >= ${todayIST()}::date
        ${livePatient(me, "a.patient_id")}) as upcoming
  from doctors d join users u on u.id = d.id`;

const toDoctor = (d: Record<string, unknown>) => ({
  id: d.id, mobile: d.mobile, fullName: d.full_name, specialization: d.specialization ?? "",
  qualification: d.qualification ?? "", registrationNo: d.registration_no ?? "", council: d.council ?? "",
  experience: d.experience ?? "", languages: d.languages ?? [], about: d.about ?? "",
  consultationFeeRupees: d.consultation_fee_rupees ?? null, active: d.active, usesDefaultHours: d.uses_default_hours,
  upcomingConsultations: d.upcoming, email: d.email ?? "", homeAddress: d.home_address ?? "", clinicName: d.clinic_name ?? "",
  clinicAddress: d.practice_address ?? "", clinicPincode: d.clinic_pincode ?? "", photoUrl: d.photo_url ?? "",
  hasSignature: Boolean(d.has_signature), socials: d.socials ?? "", patientsTreated: d.patients_treated ?? "",
});

adminRoutes.get("/admin/doctors", async (c) => {
  // the consultations desk books with any doctor, so it reads the list too
  const me = await requireDesk(c, "CONSULTATIONS");
  // real data only: the test doctors (TEST_MOBILES) are left out
  const rows = await sql`${doctorSelect(me)} where true ${liveOnly(me, "u.mobile")} order by d.active desc, d.full_name`;
  return ok(c, rows.map(toDoctor));
});

adminRoutes.post("/admin/doctors", async (c) => {
  const me = await requireAdmin(c);
  const input = await body<DoctorInput>(c);
  const mobile = String(input.mobile ?? "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  if (!/^[6-9]\d{9}$/.test(mobile)) fail(400, "Enter the doctor's 10-digit mobile number.");
  const fields = doctorFields(input, true);
  const id = await sql.begin(async (tx) => {
    const [existing] = await tx`
      select u.id, u.role, exists (select 1 from patient_profiles p where p.user_id = u.id) as has_profile
      from users u where u.mobile = ${mobile} for update`;
    if (existing?.role === "ADMIN") fail(409, "This number belongs to an admin.");
    if (existing?.role === "DOCTOR") fail(409, "This number is already a doctor.");
    if (existing?.role === "COACH") fail(409, "This number belongs to a health coach.");
    if (existing?.role === "SALES") fail(409, "This number belongs to a salesperson.");
    if (existing?.role === "OPS") fail(409, "This number belongs to someone on the operations team.");
    if (existing?.has_profile) fail(409, "This number already belongs to a patient. Use another number for the doctor.");
    const [u] = existing
      ? await tx`update users set role = 'DOCTOR', full_name = ${fields.full_name as string}, onboarding_completed = true
                 where id = ${existing.id} returning id`
      : await tx`insert into users (mobile, role, full_name, onboarding_completed)
                 values (${mobile}, 'DOCTOR', ${fields.full_name as string}, true) returning id`;
    await tx`insert into doctors ${tx({ id: u.id, ...fields })}`;
    return u.id as number;
  });
  const [d] = await sql`${doctorSelect(me)} where d.id = ${id}`;
  return ok(c, toDoctor(d), "Doctor added");
});

adminRoutes.patch("/admin/doctors/:doctorId", async (c) => {
  const me = await requireAdmin(c);
  const id = intParam(c.req.param("doctorId"), "doctor");
  const fields = doctorFields(await body<DoctorInput>(c), false);
  const [exists] = await sql`select id from doctors where id = ${id}`;
  if (!exists) fail(404, "That doctor was not found.");
  if (Object.keys(fields).length) {
    await sql`update doctors set ${sql(fields)} where id = ${id}`;
    if (fields.full_name) await sql`update users set full_name = ${fields.full_name as string} where id = ${id}`;
    // a doctor taken off the rota keeps their booked consultations; their open times go (not one a cancelled
    // consultation still points to: appointments.slot_id has no cascade)
    if (fields.active === false)
      await sql`delete from doctor_slots s where s.doctor_id = ${id} and s.status = 'Available' and s.slot_date >= ${todayIST()}::date
                and not exists (select 1 from appointments a where a.slot_id = s.id)`;
  }
  const [d] = await sql`${doctorSelect(me)} where d.id = ${id}`;
  return ok(c, toDoctor(d), "Saved");
});

adminRoutes.get("/admin/doctors/:doctorId/signature", async (c) => {
  await requireAdmin(c);
  const [d] = await sql`select signature_url from doctors where id = ${intParam(c.req.param("doctorId"), "doctor")}`;
  const file = d?.signature_url ? await downloadFile("staff-signatures", d.signature_url) : null;
  if (!file) return fail(404, "There is no signature on file.");
  return c.body(file.body!, 200, {
    "Content-Type": String(d.signature_url).endsWith(".png") ? "image/png" : "image/jpeg",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
});

const MAX_PICTURE_BYTES = 5 * 1024 * 1024;

/**
 * A picture for a staff profile (3 Dec 2026 call): a photo for a doctor or a salesperson, drawn on cards sent to
 * patients, so it lands in the public-read staff-photos bucket and its link is its address; or a doctor's signature,
 * which lands in the private staff-signatures bucket and is answered as a path, never a link. JPEG or PNG only, read
 * from the file's own bytes.
 */
adminRoutes.post("/admin/uploads", async (c) => {
  await requireAdmin(c);
  let form: Record<string, string | File>;
  try {
    form = (await c.req.parseBody()) as Record<string, string | File>;
  } catch {
    return fail(422, "Send the picture as a file upload.");
  }
  const file = form.file;
  if (!(file instanceof File)) return fail(422, "Choose a picture.");
  if (file.size > MAX_PICTURE_BYTES) fail(422, "The picture is over 5 MB. Choose a smaller one.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (kind !== "png" && kind !== "jpg") return fail(422, "Choose a JPEG or PNG picture.");
  const signature = form.kind === "signature";
  const bucket = signature ? "staff-signatures" : "staff-photos";
  const path = `${crypto.randomUUID()}.${kind}`;
  await uploadFile(bucket, path, new Blob([bytes as Uint8Array<ArrayBuffer>], { type: MIME[kind] }), MIME[kind]);
  return ok(c, { url: signature ? path : `${env.supabaseUrl}/storage/v1/object/public/${bucket}/${path}` }, "Uploaded");
});
