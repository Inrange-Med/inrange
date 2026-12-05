// The range report (3 Dec 2026 call): the salesperson (the patient's counsellor) checks the patient's details
// and blood test values, picks the programme, and makes a report that explains the results and the plan; a
// copy goes to the patient. Mounted at /api. lib/rangeReport.ts works the report out; this file is who may
// do what. From this call on a salesperson sees their own leads' lab values (they explain them on the call);
// every look is written to audit_log.
//   GET  /sales/patients/:patientId/range-report        what the form starts from: details, the last values,
//                                                       the report files, the plans, the prescribed medicines
//   POST /sales/patients/:patientId/range-report/read   { reportId } the values off one report: from the lab
//                                                       itself when it was our booking, else read from the file
//   POST /sales/patients/:patientId/range-report        { age, heightCm, weightKg, values, planId, medicineId }
//                                                       makes one -> { id }; the figures stay with the report
//   POST /sales/range-reports/:id/send                  shares it with the patient (app, and WhatsApp)
//   GET  /range-reports/mine                            the patient's own latest shared report, or null
//   GET  /range-reports/:id                             the report: its salesperson (or a sales lead), an admin,
//                                                       a treating doctor, and the patient once it is shared
import { Hono } from "hono";
import { sql } from "../lib/db.ts";
import { body, fail, intParam, ok, todayIST } from "../lib/http.ts";
import { liveOnly, requireUser } from "../lib/auth.ts";
import { downloadFile } from "../lib/storage.ts";
import * as notices from "../lib/notices.ts";
import { buildReport, cleanValues, markerFor, MARKERS, rangeOf, type Sex, type Value } from "../lib/rangeReport.ts";
import { env } from "../lib/env.ts";
import { redcliffeLive, reportValues } from "../integrations/redcliffe.ts";
import { customer, seller } from "./sales.ts";
import { treatedIds } from "./doctor.ts";

export const rangeReportRoutes = new Hono();

/** Claude reads report files once its key is set (lib/labRead.ts). */
const readerLive = () => Boolean(env.anthropicApiKey);

const profile = async (patientId: number) =>
  (await sql`select pp.age_years as age, pp.gender, pp.height_cm::float as "heightCm", pp.weight_kg::float as "weightKg",
      s.full_name as counsellor
    from users u left join patient_profiles pp on pp.user_id = u.id left join salespeople s on s.id = pp.salesperson_id
    where u.id = ${patientId}`)[0] ?? {};

/** Their doctor: whoever they last consulted, else the first on their care team. */
const doctorOf = async (patientId: number) =>
  (await sql`select d.full_name as name, d.qualification, nullif(concat_ws(', ', d.registration_no, d.council), '') as registration
    from doctors d
    where d.id = coalesce(
      (select a.doctor_id from appointments a where a.patient_id = ${patientId} and a.status = 'Completed' order by a.id desc limit 1),
      (select t.doctor_id from care_team_doctors t where t.patient_id = ${patientId} order by t.added_at limit 1))`)[0] ?? null;

// Pricing sheet "With Medication" (5 Dec 2026), Step 2: one pen a month, stepped up month by month.
const SCHEDULES: [brand: string, strengths: number[]][] = [
  ["Wegovy FlexTouch", [0.25, 0.5, 1, 1.7, 2.4, 2.4]],
  ["Ozempic", [0.25, 0.5, 1, 1, 1, 1]],
  ["Mounjaro KwikPen", [2.5, 5, 7.5, 10, 12.5, 15]],
];
/**
 * The medicine packs a report can be made with (Step 3 of the sheet): 3 or 6 months of one medicine, no longer than
 * the programme, at the printed MRP of each month's pen (our pharmacy's list) and at the customer's price after the
 * pack's discount (medicine_discounts: 13%, or 14% from 6 months). Nothing here is a cost or a margin.
 */
async function medicinePacks(planMonths: number) {
  // one query after the other, and before the route's own batch: this ran inside a Promise.all at first and the
  // request never answered on the deployed function (5 Dec 2026), so it stays plain
  const brands = SCHEDULES.map(([brand]) => brand);
  const pens = (await sql`select brand, strength, mrp_paise from medicines where active`)
    .filter((p) => brands.includes(p.brand))
    .map((p) => ({ brand: p.brand as string, strength: p.strength as string, mg: parseFloat(p.strength), paise: Number(p.mrp_paise) }));
  const discounts = (await sql`select min_months, percent from medicine_discounts order by min_months desc`)
    .map((d) => ({ min_months: Number(d.min_months), percent: Number(d.percent) }));
  const packs = [];
  for (const [brand, steps] of SCHEDULES)
    for (const months of [3, 6].filter((m) => m <= planMonths)) {
      const month = steps.slice(0, months).map((mg) => pens.find((p) => p.brand === brand && p.mg === mg));
      if (month.some((p) => !p)) continue; // a strength our pharmacy does not list: no price to show, so no pack
      // summed in paise and rounded once, as the sheet does (6 months of Mounjaro is 122,344, not 122,343)
      const mrpRupees = Math.round(month.reduce((sum, p) => sum + p!.paise, 0) / 100);
      const discountPercent = discounts.find((d) => d.min_months <= months)?.percent ?? 0;
      packs.push({ id: `${brand}|${months}`, name: brand, months, doses: month.map((p) => p!.strength as string), mrpRupees,
        priceRupees: Math.round(mrpRupees * (1 - discountPercent / 100)), discountPercent });
    }
  return packs;
}

const plans = () => sql`select id::text as id, name, duration_months as months, price_rupees as "priceRupees", mrp_rupees as "mrpRupees",
    doctor_consults as "doctorConsults", coach_calls as "coachCalls"
  from plans where active and price_rupees > 0 order by sort_order, duration_months`;

rangeReportRoutes.get("/sales/patients/:patientId/range-report", async (c) => {
  const x = await seller(c);
  const patientId = intParam(c.req.param("patientId"), "lead");
  const p = await customer(x, patientId);
  const medicines = await medicinePacks(12);
  const [me, doctor, planRows, reports, [last]] = await Promise.all([
    profile(patientId), doctorOf(patientId), plans(),
    sql`select id::text as id, coalesce(title, file_name, 'Report') as title, source,
        to_char(uploaded_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as "addedOn"
      from reports where user_id = ${patientId} and file_path is not null order by uploaded_at desc limit 6`,
    sql`select id::text as id, input, to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') as "madeAt",
        sent_at is not null as sent from range_reports where patient_id = ${patientId} order by created_at desc limit 1`,
  ]);
  await sql`insert into audit_log (patient_id, actor_id, action) values (${patientId}, ${x.me.id}, 'Opened the range report form')`;
  return ok(c, {
    name: p.name, age: me.age ?? null, gender: me.gender ?? null, heightCm: me.heightCm ?? null, weightKg: me.weightKg ?? null,
    doctor: doctor?.name ?? null, counsellor: me.counsellor ?? null, medicines, plans: planRows, reports,
    // what was confirmed last time is where the next one starts
    values: (last?.input?.values ?? []) as Value[],
    planId: last?.input?.planId ?? null,
    medicineId: last?.input?.medicineId ?? null,
    last: last ? { id: last.id, madeAt: last.madeAt, sent: last.sent } : null,
    canRead: readerLive() || redcliffeLive(),
    markers: MARKERS.map((m) => { const [low, high] = rangeOf(m, me.gender as Sex); return { code: m.code, name: m.name, unit: m.unit, group: m.group, low, high }; }),
  });
});

rangeReportRoutes.post("/sales/patients/:patientId/range-report/read", async (c) => {
  const x = await seller(c);
  const patientId = intParam(c.req.param("patientId"), "lead");
  await customer(x, patientId);
  const { reportId } = await body<{ reportId?: string }>(c);
  const [r] = await sql`select r.id, r.file_path, r.mime_type, b.provider_booking_id as partner
    from reports r left join lab_bookings b on b.id = r.lab_booking_id
    where r.id = ${intParam(String(reportId), "report")} and r.user_id = ${patientId}`;
  if (!r?.file_path) return fail(404, "That report was not found.");
  const { gender } = await profile(patientId);
  await sql`insert into audit_log (patient_id, actor_id, action) values (${patientId}, ${x.me.id}, ${`Read the values of report ${r.id} for the range report`})`;

  // our own booking: the lab's values and ranges, exactly as the lab holds them
  if (r.partner && redcliffeLive()) {
    const rows = await reportValues(r.partner).catch((e) => { console.error("lab values", r.id, e.message); return []; });
    const male = gender === "Male";
    const values = cleanValues(rows.map((t) => ({ code: markerFor(t.name)?.code ?? "", name: t.name, value: t.value, unit: t.unit,
      low: male ? t.lowMale : t.low, high: male ? t.highMale : t.high })));
    if (values.length) return ok(c, { values, from: "LAB" });
  }
  if (!readerLive()) return fail(422, "Reading a report is not switched on yet. Type the values in from the report.");
  if (!["application/pdf", "image/png", "image/jpeg"].includes(r.mime_type)) return fail(422, "This file cannot be read. Type the values in.");
  const file = await downloadFile("reports", r.file_path);
  if (!file) return fail(404, "That report was not found.");
  const { readLabReport } = await import("../lib/labRead.ts");
  const values = await readLabReport(new Uint8Array(await file.arrayBuffer()), r.mime_type, gender ?? null).catch((e: Error) => fail(422, e.message));
  if (!values.length) return fail(422, "No values could be read from this report. Type them in.");
  return ok(c, { values, from: "FILE" });
});

rangeReportRoutes.post("/sales/patients/:patientId/range-report", async (c) => {
  const x = await seller(c);
  const patientId = intParam(c.req.param("patientId"), "lead");
  const p = await customer(x, patientId);
  const b = await body<{ age?: number; heightCm?: number; weightKg?: number; values?: unknown; planId?: string; medicineId?: string | null }>(c);
  const age = Math.round(Number(b.age)), heightCm = Number(b.heightCm), weightKg = Number(b.weightKg);
  if (!(age >= 18 && age <= 90)) return fail(422, "Check the age: it must be between 18 and 90.");
  if (!(heightCm >= 120 && heightCm <= 220)) return fail(422, "Check the height: it must be between 120 and 220 cm.");
  if (!(weightKg >= 30 && weightKg <= 250)) return fail(422, "Check the weight: it must be between 30 and 250 kg.");
  const values = cleanValues(b.values);
  if (values.length < 3) return fail(422, "Add the blood test values first: at least three.");
  const allPlansEarly = await plans();
  const [plan] = allPlansEarly.filter((pl) => pl.id === String(b.planId));
  if (!plan) return fail(422, "Choose the programme.");
  const allPlans = allPlansEarly;
  const [medicine] = b.medicineId ? (await medicinePacks(plan.months as number)).filter((m) => m.id === String(b.medicineId)) : [null];
  if (b.medicineId && !medicine) return fail(422, "Choose a medicine pack no longer than the programme.");
  const [me, doctor, [lab]] = await Promise.all([profile(patientId), doctorOf(patientId),
    sql`select 1 from reports where user_id = ${patientId} and lab_booking_id is not null limit 1`]);
  const atHome = Boolean(lab);
  const data = buildReport({
    patient: { name: p.name, age, sex: (me.gender ?? null) as Sex, heightCm, weightKg },
    values, plan: plan as never, otherMonths: allPlans.filter((pl) => pl.id !== plan.id).map((pl) => pl.months as number),
    medicine: medicine ? { name: medicine.name, months: medicine.months, doses: medicine.doses, mrpRupees: medicine.mrpRupees,
      priceRupees: medicine.priceRupees, discountPercent: medicine.discountPercent } : null,
    doctor: doctor as never, counsellor: me.counsellor ?? null, atHome, madeOn: todayIST(),
  });
  // The figures confirmed on the call stay with this report (input). They are never written to the patient's profile:
  // the doctor reads age, height and weight from there, prescribes from the BMI and prints it on the prescription,
  // so only the patient or the doctor changes them. A difference is logged with both values for the doctor to see.
  const differs = [me.age !== age ? `age ${me.age ?? "none"} to ${age}` : "", Number(me.heightCm) !== heightCm ? `height ${me.heightCm ?? "none"} to ${heightCm} cm` : "",
    Number(me.weightKg) !== weightKg ? `weight ${me.weightKg ?? "none"} to ${weightKg} kg` : ""].filter(Boolean);
  const [row] = await sql.begin(async (tx) => {
    if (differs.length)
      await tx`insert into audit_log (patient_id, actor_id, action) values (${patientId}, ${x.me.id}, ${`Range report made with figures the patient gave on the call: ${differs.join(", ")}. The profile was not changed.`})`;
    await tx`insert into audit_log (patient_id, actor_id, action) values (${patientId}, ${x.me.id}, 'Made a range report')`;
    return tx`insert into range_reports (patient_id, made_by, input, data)
      values (${patientId}, ${x.me.id}, ${sql.json({ age, heightCm, weightKg, values, planId: plan.id, medicineId: medicine?.id ?? null } as never)}, ${sql.json(data as never)})
      returning id::text as id`;
  });
  return ok(c, { id: row.id }, "Report made");
});

rangeReportRoutes.post("/sales/range-reports/:id/send", async (c) => {
  const x = await seller(c);
  const [r] = await sql`select id::text as id, patient_id, data->>'counsellor' as counsellor from range_reports where id::text = ${String(c.req.param("id")).slice(0, 40)}`;
  if (!r) return fail(404, "That report was not found.");
  await customer(x, r.patient_id);
  await sql`update range_reports set sent_at = coalesce(sent_at, now()) where id::text = ${r.id}`;
  await sql`insert into audit_log (patient_id, actor_id, action) values (${r.patient_id}, ${x.me.id}, 'Shared the range report with the patient')`;
  await notices.rangeReport(r.patient_id, r.id, r.counsellor ?? "your counsellor").catch((e: Error) => console.error("range report message", r.id, e.message));
  return ok(c, null, "Shared. It is in their app, and on WhatsApp if they get our updates there.");
});

// before /range-reports/:id, which would take "mine" for an id
rangeReportRoutes.get("/range-reports/mine", async (c) => {
  const me = await requireUser(c, "PATIENT");
  const [r] = await sql`select id::text as id, data->>'madeOn' as "madeOn" from range_reports
    where patient_id = ${me.id} and sent_at is not null order by sent_at desc limit 1`;
  return ok(c, r ?? null);
});

rangeReportRoutes.get("/range-reports/:id", async (c) => {
  const me = await requireUser(c);
  const missing = () => fail(404, "This report is not available.");
  const [r] = await sql`select r.id::text as id, r.patient_id, r.data, r.sent_at is not null as sent, u.mobile,
      (select s.user_id from patient_profiles pp join salespeople s on s.id = pp.salesperson_id and s.active where pp.user_id = r.patient_id) as seller,
      exists (select 1 from salespeople s where s.user_id = ${me.id} and s.active and s.manager) as lead
    from range_reports r join users u on u.id = r.patient_id where r.id::text = ${String(c.req.param("id")).slice(0, 40)}
      and u.deleted_at is null ${liveOnly(me, "u.mobile")}`;
  if (!r) return missing();
  // its salesperson, or a sales lead (who reaches every lead)
  const staff = me.role === "ADMIN" || (me.role === "SALES" && (r.seller === me.id || r.lead))
    || (me.role === "DOCTOR" && (await sql`select 1 from (${treatedIds(me.id)}) t where t.patient_id = ${r.patient_id}`).length > 0);
  if (!staff && !(me.id === r.patient_id && r.sent)) return missing();
  if (staff) await sql`insert into audit_log (patient_id, actor_id, action) values (${r.patient_id}, ${me.id}, 'Opened the range report')`;
  return ok(c, { id: r.id, report: r.data, sent: r.sent, patientId: String(r.patient_id), canSend: me.role === "ADMIN" || me.role === "SALES", mobile: staff ? r.mobile : null });
});
