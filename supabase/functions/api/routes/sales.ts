// The sales panel (23 and 24 Nov 2026 calls): a salesperson's own place. Mounted at /api.
// A salesperson (role SALES, active on the sales team) reaches only the leads assigned to them. An admin reaches every
// lead through the same routes (admin's Sales tab), with ?salespersonId= to narrow the list; so does a sales lead
// (salespeople.manager, 5 Dec 2026), who also gives a lead to another salesperson. Nobody else gets in. Someone with
// "real data only" on (lib/auth.ts liveOnly) never sees a test lead.
// What a salesperson sees of a lead is what the team's own sheet tracks: contact, BMI, what they paid, where their
// blood test and report stand, the consultation and its doctor, whether a prescription was sent and whether it has
// a GLP-1 medicine, the plan, where the lead came from, and their own call notes. Since 3 Dec 2026 (the range
// report) their lab values, and since 4 Dec 2026 their blood reports (opened through /files, logged). Never the
// prescription's PDF or the doctor's notes.
//   GET  /sales/me                              who I am, my place on the team and my numbers
//   GET  /sales/plans                           the plans on sale: price, what each includes, the discount I may give
//   GET  /sales/patients?q=&salespersonId=      the leads, the ones to act on first; each with `source` and `campaign`
//   GET  /sales/patients/:patientId             one lead, end to end, with `reports` (their blood reports)
//   GET  /sales/numbers                         the last 7 days: new leads (and how many from ads), calls, links sent,
//                                               payments
//   POST /sales/patients/:patientId/updates     { callStatus?, reason?, remark?, followUpOn? } a note after a call:
//                                               FOLLOW_UP needs followUpOn, LOST needs reason
//   PUT  /sales/patients/:patientId/sale-form   { condition, programme, note } the sales form, after the payment
//   POST /sales/patients/:patientId/payment-links  { planId, discountPercent?, coachPreference?, note? } makes the link;
//                                               when it is paid the plan starts by itself
//   POST /sales/patients/:patientId/nano-link   a payment link for the Nano plan (the first consultation and the
//                                               blood tests), for a lead who has not paid; paid, they hold the credit
//   POST /sales/payment-links/:id/check         asks Razorpay whether it was paid
//   POST /sales/payment-links/:id/cancel        withdraws one nobody paid
//   POST /sales/patients/:patientId/sale        { planId, paymentId, coachPreference?, note? }: a Razorpay payment
//                                               already made another way; the plan starts once Razorpay confirms it
//   GET  /sales/patients/:patientId/slots?date=&doctorId=   with whom a consultation can be booked for them, the free
//                                               times that day, `notes` (what is still open, in words); opensOn: a
//                                               follow-up's first day
//   POST /sales/patients/:patientId/consultations   { slotId } books it: the first one at any time, or a follow-up with
//                                               their doctor
//   POST /sales/consultations/:id/move          { slotId } another time with the same doctor
//   GET  /sales/consultations/:id/join          my link into a lead's video call (the salesperson joins after the doctor)
//   GET  /sales/team                            the sales team, to give a lead to (an admin or a sales lead)
//   PATCH /sales/patients/:patientId/salesperson  { salespersonId | null } gives the lead to them (an admin or a sales lead)
//   GET  /sales/whatsapp, PUT { on }            my WhatsApp alerts for new leads (a recorded opt-in, off by default)
import { Hono } from "hono";
import type { Context } from "hono";
import { sql } from "../lib/db.ts";
import { body, fail, intParam, ok, todayIST } from "../lib/http.ts";
import { type AuthUser, liveOnly, livePatient, liveSellers, requireUser } from "../lib/auth.ts";
import { giveToSalesperson, recordingState } from "./ops.ts";
import { onPlan, startPlan } from "../lib/pharmacy.ts";
import * as links from "../lib/paymentLinks.ts";
import { callLink } from "../lib/callLinks.ts";
import * as notices from "../lib/notices.ts";
import { sendNow, setWhatsAppAlerts, whatsappOptedIn } from "../lib/notify.ts";
import { callBy, sourceLabel } from "../lib/leads.ts";
import { CONDITIONS, EXPERIENCES, recordingAnswer, reportsOf } from "./patient.ts";
import { bookableDate, prepareSlots } from "./care.ts";
import { refreshAtLab } from "./labs.ts";
import { bookForPatient, checkFollowUp, followUpFrom, followUpWords, sameSide } from "../lib/booking.ts";
import { addDays } from "../lib/hours.ts";

export const salesRoutes = new Hono();

// the name they gave: on the profile, else on the free check before the code (lead_captures)
const name = sql`coalesce(nullif(trim(concat_ws(' ', pp.first_name, pp.last_name)), ''), pu.full_name,
  (select nullif(trim(concat_ws(' ', c.data->>'firstName', c.data->>'lastName')), '') from lead_captures c where c.user_id = pu.id), 'No name yet')`;
const iso = (col: string) => sql`to_char(${sql(col)} at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"')`;
const starts = sql`to_char((s.slot_date + s.start_time), 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"')`;
const ahead = sql`(s.slot_date + s.start_time) > (now() at time zone 'Asia/Kolkata') - interval '2 hours'`;
const words = (v: unknown, max: number) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max) || null;
const GLP1 = "tirzepatide|semaglutide|dulaglutide|liraglutide|mounjaro|wegovy|ozempic|rybelsus|trulicity|victoza";

type Seller = { id: number; full_name: string };
/**
 * Who is asking: a salesperson (`s`, their own leads), a sales lead (`s` and `all`: every lead, their own row for
 * their rank and the sales they make), or an admin (`all`, no `s`). Only an admin gives admin's discounts.
 */
export type Ctx = { me: AuthUser; s: Seller | null; all: boolean };

export async function seller(c: Context): Promise<Ctx> {
  const me = await requireUser(c, "SALES");
  if (me.role === "ADMIN") return { me, s: null, all: true };
  const [s] = await sql`select id, full_name, manager from salespeople where user_id = ${me.id} and active`;
  if (!s) fail(403, "You do not have access to this.");
  return { me, s: s as Seller, all: Boolean(s.manager) };
}
const mine = (x: Ctx) => (x.all ? sql`` : sql`and pp.salesperson_id = ${x.s!.id}`);
const isAdmin = (x: Ctx) => x.me.role === "ADMIN";

/** One of my leads (any patient, for an admin), or a 404 that says nothing about anyone else's. */
export async function customer(x: Ctx, patientId: number) {
  const [p] = await sql`
    select pu.id, pu.mobile, ${name} as name, pp.salesperson_id
    from users pu left join patient_profiles pp on pp.user_id = pu.id
    where pu.id = ${patientId} and pu.role = 'PATIENT' and pu.deleted_at is null ${mine(x)} ${liveOnly(x.me, "pu.mobile")}`;
  return p ?? fail(404, "That lead was not found.");
}

/** Where a lead stands, from what has happened to them: the one word the list sorts and filters by. */
// deno-lint-ignore no-explicit-any
function stageOf(r: Record<string, any>) {
  if (r.planName) return "ON_PLAN";
  if (r.linkRupees != null) return "LINK_SENT";
  if (r.lastConsultAt) return "CONSULTED";
  if (r.nextCallAt) return "CONSULT_BOOKED";
  if (["UNDER_REVIEW", "APPROVED", "NOT_APPROVED"].includes(r.eligibilityStage)) return "REPORT_IN";
  if (["LAB_SCHEDULED", "SAMPLE_COLLECTED"].includes(r.eligibilityStage)) return "TEST_BOOKED";
  if (r.labCredit || r.nanoPaid) return "PAID";
  return "NEW";
}

/** The leads as the sheet tracks them. `only`: one patient (the lead's own page). */
async function leads(x: Ctx, opts: { q?: string; only?: number; salespersonId?: string }) {
  const q = (opts.q ?? "").trim().toLowerCase().slice(0, 40);
  const by = x.all && opts.salespersonId
    ? opts.salespersonId === "none" ? sql`and pp.salesperson_id is null` : sql`and pp.salesperson_id = ${Number(opts.salespersonId) || 0}`
    : sql``;
  const rows = await sql`
    select pu.id::text as id, ${name} as name, pu.mobile, coalesce(pu.email, nullif(cap.data->>'email', '')) as email, ${iso("pu.created_at")} as "createdAt",
      -- how far they got: the number proven with the code, the onboarding step reached, and what they answered
      -- (the profile once they are in; before that, what the free check kept)
      exists (select 1 from auth_sessions a where a.user_id = pu.id) as verified,
      pu.onboarding_completed as "onboardingDone", coalesce(pp.last_completed_step, 0) as "onboardingStep",
      coalesce(pp.age_years, (cap.data->>'ageYears')::int) as age, coalesce(pp.gender, cap.data->>'gender') as gender,
      coalesce(pp.height_cm, (cap.data->>'heightCm')::numeric)::float as "heightCm", coalesce(pp.weight_kg, (cap.data->>'weightKg')::numeric)::float as "weightKg",
      case when pp.conditions is not null or pp.no_conditions then pp.conditions else cap.data->'conditions' end as "conditionList",
      pp.conditions_text as "conditionsText", (pp.no_conditions or coalesce((cap.data->>'noConditions')::boolean, false)) as "noConditions",
      case when cardinality(coalesce(pp.weight_loss_experience, '{}')) > 0 then to_jsonb(pp.weight_loss_experience) else cap.data->'experience' end as "experienceList",
      cap.data->>'firstStep' as "firstStep", cap.data->'source' as "sourceData",
      -- the Nano plan: the first payment (the consultation and the blood tests), and a link sent for it
      (coalesce(e.lab_credit, false) or coalesce(e.consultation_paid, false) or np.at is not null) as "nanoPaid", ${iso("np.at")} as "nanoPaidAt",
      nl.amount_paise / 100 as "nanoLinkRupees", ${iso("nl.created_at")} as "nanoLinkAt",
      to_char(lb.slot_date, 'YYYY-MM-DD') as "labOn",
      pp.salesperson, pp.salesperson_id::text as "salespersonId",
      (select string_agg(d.full_name, ', ' order by t.added_at, t.doctor_id) from care_team_doctors t
        join doctors d on d.id = t.doctor_id where t.patient_id = pu.id) as doctors,
      (select cu.full_name from users cu where cu.id = pp.coach_id) as "coachName",
      (select fu.full_name from users fu where fu.id = pp.fitness_coach_id) as "fitnessCoachName",
      coalesce(e.stage, 'NOT_STARTED') as "eligibilityStage", coalesce(e.lab_credit, false) as "labCredit", e.path as "reportPath",
      pay.rupees as "paidRupees", pay.last as "lastPaidAt", pay.what as "paidFor",
      pl.name as "planName", ${iso("pl.starts_at")} as "planStartedAt", ${iso("pl.ends_at")} as "planEndsAt",
      pl.form_due as "formDue",
      lk.amount_paise / 100 as "linkRupees", ${iso("lk.created_at")} as "linkSentAt",
      nx.id::text as "nextCallId", nx.starts as "nextCallAt", nx.doctor as "nextCallDoctor", nx.status as "nextCallStatus",
      to_char(lc.at, 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') as "lastConsultAt", lc.doctor as "lastConsultDoctor",
      rx.sent as "prescriptionSentAt", rx.glp as "glp1Prescribed",
      ${iso("lo.placed_at")} as "lastOrderAt",
      ls.call_status as "callStatus", ls.reason, to_char(ls.follow_up_on, 'YYYY-MM-DD') as "followUpOn", ${iso("ls.created_at")} as "statusAt",
      lu.remark, ${iso("lu.created_at")} as "lastNoteAt", lu.notes::int as notes,
      (select to_char(max(l.created_at) at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') from payment_links l
        where l.patient_id = pu.id and l.purpose in ('PLAN', 'CARE_PACKAGE')) as "lastLinkAt"
    from users pu
    left join patient_profiles pp on pp.user_id = pu.id
    left join eligibility e on e.user_id = pu.id
    left join lead_captures cap on cap.user_id = pu.id
    left join lab_bookings lb on lb.id = e.lab_booking_id
    left join lateral (select min(o.paid_at) as at from payment_orders o where o.user_id = pu.id and o.status = 'PAID'
      and o.purpose in ('CARE_PACKAGE', 'LAB_BOOKING', 'CONSULTATION_FEE')) np on true
    left join lateral (select l.amount_paise, l.created_at from payment_links l
      where l.patient_id = pu.id and l.status = 'CREATED' and l.purpose = 'CARE_PACKAGE' limit 1) nl on true
    left join lateral (select (sum(o.amount_paise) / 100)::int as rupees, to_char(max(o.paid_at) at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') as last,
        (array_agg(o.title order by o.paid_at desc))[1] as what
      from payment_orders o where o.user_id = pu.id and o.status = 'PAID') pay on true
    left join lateral (select p.name, sb.starts_at, sb.ends_at,
        not exists (select 1 from plan_recommendations r where r.patient_id = pu.id and r.plan_id = sb.plan_id
          and r.created_at <= sb.created_at and r.form_submitted_at is not null) as form_due
      from subscriptions sb join plans p on p.id = sb.plan_id
      where sb.user_id = pu.id and sb.status = 'Active' and sb.ends_at > now() order by sb.ends_at desc limit 1) pl on true
    left join lateral (select l.amount_paise, l.created_at from payment_links l
      where l.patient_id = pu.id and l.status = 'CREATED' and l.purpose = 'PLAN' limit 1) lk on true
    left join lateral (select a.id, ${starts} as starts, d.full_name as doctor, a.status from appointments a
      join doctor_slots s on s.id = a.slot_id join doctors d on d.id = a.doctor_id
      where a.patient_id = pu.id and a.status in ('Booked', 'InProgress') and ${ahead}
      order by s.slot_date, s.start_time limit 1) nx on true
    left join lateral (select (s.slot_date + s.start_time) as at, d.full_name as doctor from appointments a
      join doctor_slots s on s.id = a.slot_id join doctors d on d.id = a.doctor_id
      where a.patient_id = pu.id and a.status = 'Completed' order by s.slot_date desc, s.start_time desc limit 1) lc on true
    left join lateral (select to_char(coalesce(x.sent_at, x.signed_at) at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') as sent,
        x.items::text ~* ${GLP1} as glp
      from prescriptions x where x.patient_id = pu.id and x.status = 'SIGNED' order by coalesce(x.sent_at, x.signed_at) desc limit 1) rx on true
    left join lateral (select o.placed_at from medicine_orders o where o.patient_id = pu.id order by o.id desc limit 1) lo on true
    left join lateral (select (array_agg(u.remark order by u.created_at desc) filter (where u.remark is not null))[1] as remark,
        max(u.created_at) as created_at, count(*) as notes from lead_updates u where u.patient_id = pu.id) lu on true
    -- the status is the last one marked; a remark alone does not change it
    left join lateral (select u.call_status, u.reason, u.follow_up_on, u.created_at from lead_updates u
      where u.patient_id = pu.id and u.call_status is not null order by u.created_at desc limit 1) ls on true
    where pu.role = 'PATIENT' and pu.deleted_at is null ${mine(x)} ${by} ${liveOnly(x.me, "pu.mobile")}
      ${opts.only ? sql`and pu.id = ${opts.only}` : sql``}
      ${q ? sql`and (lower(${name}) like ${`%${q}%`} or pu.mobile like ${`%${q}%`})` : sql``}
    -- a follow-up that is due first, then a call coming up, then the newest
    order by (ls.follow_up_on is not null and ls.follow_up_on <= ${todayIST()}::date) desc, nx.starts nulls last, pu.created_at desc
    limit 400`;
  const out = rows.map((r) => {
    // won: a payment came in after the last status was marked (or with none marked). Nobody types it in.
    const won = Boolean(r.lastPaidAt && (!r.statusAt || r.statusAt < r.lastPaidAt));
    // not called and not paid, signed up in the last 7 days: to be called within 30 minutes of working time
    const fresh = !r.notes && !r.lastPaidAt && Date.now() - new Date(r.createdAt).getTime() < 7 * 86_400_000;
    const bmi = r.heightCm > 0 && r.weightKg > 0 ? Math.round(r.weightKg / (r.heightCm / 100) ** 2 * 10) / 10 : null;
    // in words, never codes
    const conditions = r.conditionsText || (r.noConditions ? "None"
      : ((r.conditionList ?? []) as { code: string; otherText?: string }[])
        .map((k) => (k.code === "OTHER" ? k.otherText || "Other" : CONDITIONS.find((x) => x.code === k.code)?.label ?? k.code)).join(", ")) || null;
    const triedBefore = ((r.experienceList ?? []) as string[]).map((k) => EXPERIENCES.find((x) => x.code === k)?.label ?? k).join(", ") || null;
    // where they came from, as one label ("Meta ad", "Direct", "Not recorded"), and the ad's campaign
    const { source, campaign } = sourceLabel(r.sourceData);
    return { ...r, bmi, conditions, triedBefore, source, campaign, sourceData: undefined,
      conditionList: undefined, experienceList: undefined, conditionsText: undefined, noConditions: undefined,
      stage: stageOf(r), formDue: Boolean(r.formDue), glp1Prescribed: r.glp1Prescribed ?? null,
      status: won ? "WON" : r.callStatus ?? null, reason: won ? null : r.reason ?? null, followUpOn: won ? null : r.followUpOn,
      callBy: fresh ? callBy(new Date(r.createdAt)).toISOString() : null, callStatus: undefined, statusAt: undefined };
  });
  // the leads still to be called come first, the one waiting longest on top
  return out.sort((a, b) => Number(Boolean(b.callBy)) - Number(Boolean(a.callBy)) || String(a.callBy ?? "").localeCompare(String(b.callBy ?? "")));
}

salesRoutes.get("/sales/me", async (c) => {
  const x = await seller(c);
  const who = sql`${x.all ? sql`true` : sql`l.salesperson_id = ${x.s!.id}`} ${livePatient(x.me, "l.patient_id")}`;
  const [n] = await sql`
    select (select count(*) from patient_profiles p join users u on u.id = p.user_id and u.role = 'PATIENT'
        where ${x.all ? sql`true` : sql`p.salesperson_id = ${x.s!.id}`} ${liveOnly(x.me, "u.mobile")})::int as patients,
      (select count(*) from plan_recommendations l where ${who} and exists (
        select 1 from subscriptions b where b.user_id = l.patient_id and b.plan_id = l.plan_id and b.created_at >= l.created_at))::int as sold,
      (select count(*) from payment_links l where ${who} and l.status = 'CREATED' and l.purpose = 'PLAN')::int as waiting,
      ${!x.s ? sql`null::int` : sql`(select count(*) from salespeople o where o.active ${liveSellers(x.me, "o")}
        and (o.rank, o.id) <= (select rank, id from salespeople where id = ${x.s.id}))::int`} as rank`;
  // admin: sees every lead (an admin, or a sales lead), with whose each one is and how to give it to someone else
  return ok(c, { name: x.s?.full_name ?? "Everyone's leads", rank: n.rank, patients: n.patients, plansSold: n.sold, linksWaiting: n.waiting, admin: x.all });
});

/** The sheet's daily count (1 Dec 2026 call): how many links went out and how many payments came in, day by day. */
salesRoutes.get("/sales/numbers", async (c) => {
  const x = await seller(c);
  const own = sql`${x.all ? sql`true` : sql`exists (select 1 from patient_profiles pp where pp.user_id = t.pid and pp.salesperson_id = ${x.s!.id})`}
    ${livePatient(x.me, "t.pid")}`;
  const day = (col: string) => sql`(${sql(col)} at time zone 'Asia/Kolkata')::date`;
  const rows = await sql`
    select to_char(d.day, 'YYYY-MM-DD') as day,
      (select count(*) from (select id as pid, created_at from users where role = 'PATIENT') t where ${day("created_at")} = d.day and ${own})::int as leads,
      (select count(*) from (select patient_id as pid, created_at from lead_updates) t where ${day("created_at")} = d.day and ${own})::int as calls,
      (select count(*) from (select patient_id as pid, created_at from payment_links) t where ${day("created_at")} = d.day and ${own})::int as links,
      (select count(*) from (select user_id as pid, paid_at from payment_orders where status = 'PAID') t where ${day("paid_at")} = d.day and ${own})::int as payments,
      (select coalesce(sum(amount_paise), 0) / 100 from (select user_id as pid, paid_at, amount_paise from payment_orders where status = 'PAID') t
        where ${day("paid_at")} = d.day and ${own})::int as rupees
    from generate_series(${todayIST()}::date - 6, ${todayIST()}::date, interval '1 day') as g(ts), lateral (select g.ts::date as day) d
    order by d.day desc`;
  // the week's new leads with where each came from: how many of each day's came from ads (4 Dec 2026, ads starting)
  const came = await sql`
    select to_char(${day("t.created_at")}, 'YYYY-MM-DD') as day, cap.data->'source' as source
    from (select id as pid, created_at from users where role = 'PATIENT') t left join lead_captures cap on cap.user_id = t.pid
    where ${day("t.created_at")} >= ${todayIST()}::date - 6 and ${own}`;
  return ok(c, rows.map((r) => ({ ...r, fromAds: came.filter((x) => x.day === r.day && sourceLabel(x.source).ad).length })));
});

salesRoutes.get("/sales/plans", async (c) => {
  const x = await seller(c);
  const rows = await sql`select id::text as id, name, duration_months as months, price_rupees as "priceRupees",
      ${isAdmin(x) ? sql`90` : sql`max_sales_discount_percent`} as "maxDiscountPercent", doctor_consults as "doctorConsults", coach_calls as "coachCalls",
      fitness_calls as "fitnessCalls"
    from plans where active and price_rupees > 0 order by sort_order, duration_months`;
  return ok(c, rows);
});

salesRoutes.get("/sales/patients", async (c) => {
  const x = await seller(c);
  return ok(c, await leads(x, { q: c.req.query("q"), salespersonId: c.req.query("salespersonId") }));
});

salesRoutes.get("/sales/patients/:patientId", async (c) => {
  const x = await seller(c);
  const p = await customer(x, intParam(c.req.param("patientId"), "lead"));
  // a payment link still waiting: Razorpay is asked now (at most every 10 seconds), so a payment shows on the page,
  // the plan starts and the sale is recorded with nobody pressing anything. The page asks again while it is open.
  // Stamped before asking and given 4 seconds, so a slow Razorpay never holds the page.
  const open = await sql`update payment_links set checked_at = now() where patient_id = ${p.id} and status = 'CREATED' and purpose in ('PLAN', 'CARE_PACKAGE')
                         and coalesce(checked_at, created_at) < now() - interval '10 seconds' returning id`;
  // the lab is asked too (at most every 3 minutes), so a report that is ready shows here without waiting for a webhook
  await Promise.race([Promise.all([...open.map((l) => links.check(l.id)), refreshAtLab(p.id, 1)]), new Promise((done) => setTimeout(done, 4000))])
    .catch((e) => console.error("lead refresh", (e as Error).message));
  // a view is logged once in ten minutes: the page reloading itself is not someone opening the lead again
  await sql`insert into audit_log (patient_id, actor_id, action) select ${p.id}, ${x.me.id}, 'Viewed the lead (sales)'
            where not exists (select 1 from audit_log where patient_id = ${p.id} and actor_id = ${x.me.id}
              and action = 'Viewed the lead (sales)' and at > now() - interval '10 minutes')`;
  const [[lead], calls, [rx], mine, updates, payments, [sale], nano, reports, answer] = await Promise.all([
    leads(x, { only: p.id }),
    sql`select a.id::text as id, ${starts} as "startsAt", d.full_name as "doctorName", d.id::text as "doctorId", a.status,
          case when a.visit_type = 'FOLLOW_UP' then 'FOLLOW_UP' else 'FIRST' end as "visitType",
          (a.status in ('Booked', 'InProgress') and ${ahead}) as joinable,
          a.recording_consent_at, a.recording_id, a.recording_error, a.patient_joined_at
        from appointments a join doctor_slots s on s.id = a.slot_id join doctors d on d.id = a.doctor_id
        where a.patient_id = ${p.id} and a.status <> 'Cancelled' order by s.slot_date desc, s.start_time desc limit 8`,
    // the condition the doctor wrote, so the plan can be explained against it; never the medicines' doses, the PDF,
    // the reports or the doctor's notes
    sql`select x.diagnosis, d.full_name as doctor from prescriptions x left join doctors d on d.id = x.doctor_id
        where x.patient_id = ${p.id} and x.status = 'SIGNED' order by coalesce(x.sent_at, x.signed_at) desc limit 1`,
    links.linksFor(p.id),
    sql`select id::text as id, author_name as by, call_status as status, reason, remark, to_char(follow_up_on, 'YYYY-MM-DD') as "followUpOn",
          ${iso("created_at")} as at from lead_updates where patient_id = ${p.id} order by created_at desc limit 40`,
    sql`select title, amount_paise / 100 as "amountRupees", ${iso("paid_at")} as "paidAt", provider_payment_id as "paymentId"
        from payment_orders where user_id = ${p.id} and status = 'PAID' order by paid_at desc limit 12`,
    // the sale behind the plan they are on: what the payment recorded, and what the sales form added
    sql`select pl.name as "planName", ${iso("sb.starts_at")} as "startedAt",
          coalesce(po.amount_paise, r.amount_paise) / 100 as "amountRupees", coalesce(po.provider_payment_id, r.payment_ref) as "paymentId",
          r.salesperson, r.coach_preference as "coachPreference", r.note, r.form_condition as condition, r.form_programme as programme,
          ${iso("r.form_submitted_at")} as "submittedAt", r.form_by as "submittedBy"
        from subscriptions sb join plans pl on pl.id = sb.plan_id
        left join payment_orders po on po.id = sb.payment_order_id
        left join lateral (select * from plan_recommendations r where r.patient_id = sb.user_id and r.plan_id = sb.plan_id
          and r.created_at <= sb.created_at order by r.created_at desc limit 1) r on true
        where sb.user_id = ${p.id} and sb.status = 'Active' and sb.ends_at > now() order by sb.ends_at desc limit 1`,
    links.nanoPlan(),
    // their blood reports with the medical team's review, each opened through /files (4 Dec 2026)
    reportsOf(p.id),
    recordingAnswer(p.id),
  ]);
  return ok(c, {
    lead,
    condition: rx?.diagnosis ?? null,
    // whether each call is recorded (5 Dec 2026), from admin's own rule (recordingState): still to come, their yes on
    // the Join screen, a no there (they joined without it), else their sign-up answer; after it, recorded or not
    consultations: calls.map(({ recording_consent_at, recording_id, recording_error, patient_joined_at, ...a }) => {
      const state = recordingState({ recording_consent_at, recording_id, recording_error });
      return { ...a, recording: !a.joinable ? (state === "RECORDED" ? "RECORDED" : "NOT_RECORDED")
        : state !== "NOT_AGREED" ? "AGREED" : patient_joined_at ? "SAID_NO" : answer };
    }),
    // a salesperson's links are for plans; a blood test's link is the team's
    links: mine.filter((l) => l.purpose === "PLAN"),
    // the Nano plan on sale, and the link sent for it (waiting, or the last one)
    nano: nano ? { name: nano.name, priceRupees: nano.price_rupees } : null,
    nanoLink: mine.find((l) => l.purpose === "CARE_PACKAGE" && l.status === "CREATED") ?? null,
    updates,
    payments,
    sale: sale ?? null,
    reports,
  });
});

const CALL_STATUSES = ["FOLLOW_UP", "NO_RESPONSE", "HOLD", "LOST"];
const LOST_REASONS = ["NOT_INTERESTED", "MONEY", "LATER", "OTHER"];

salesRoutes.post("/sales/patients/:patientId/updates", async (c) => {
  const x = await seller(c);
  const p = await customer(x, intParam(c.req.param("patientId"), "lead"));
  const b = await body<{ callStatus?: unknown; reason?: unknown; remark?: unknown; followUpOn?: unknown }>(c);
  const callStatus = CALL_STATUSES.includes(String(b.callStatus)) ? String(b.callStatus) : null;
  const remark = String(b.remark ?? "").trim().slice(0, 2000) || null;
  // a day to call again belongs to "follow up", a reason to "lost"; neither is kept with anything else
  const followUpOn = callStatus === "FOLLOW_UP" && typeof b.followUpOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.followUpOn) ? b.followUpOn : null;
  const reason = callStatus === "LOST" && LOST_REASONS.includes(String(b.reason)) ? String(b.reason) : null;
  if (!callStatus && !remark) fail(400, "Choose a status or add a remark.");
  if (callStatus === "FOLLOW_UP" && !followUpOn) fail(400, "Choose the day to call again.");
  if (callStatus === "LOST" && !reason) fail(400, "Choose the reason.");
  if (followUpOn && followUpOn < todayIST()) fail(400, "Choose today or a later day to call again.");
  const by = x.me.fullName?.trim() || (x.s?.full_name ?? "Care team");
  await sql`insert into lead_updates (patient_id, author_id, author_name, call_status, reason, remark, follow_up_on)
            values (${p.id}, ${x.me.id}, ${by}, ${callStatus}, ${reason}, ${remark}, ${followUpOn})`;
  return ok(c, null, "Saved");
});

/**
 * The sales form (23 Nov 2026 call): filled in once the payment is in. The customer, the plan, the amount, the
 * payment ID and the salesperson come from the payment by themselves; the salesperson adds the customer's condition
 * and programme in their own words, the coach they asked for and any remarks. It can be opened and corrected later.
 */
salesRoutes.put("/sales/patients/:patientId/sale-form", async (c) => {
  const x = await seller(c);
  const p = await customer(x, intParam(c.req.param("patientId"), "lead"));
  const b = await body<{ condition?: unknown; programme?: unknown; coachPreference?: unknown; note?: unknown }>(c);
  const [sb] = await sql`select id, plan_id, created_at from subscriptions where user_id = ${p.id} and status = 'Active' and ends_at > now()
                         order by ends_at desc limit 1`;
  if (!sb) fail(409, "The sales form is filled in once the plan is paid for.");
  const by = x.me.fullName?.trim() || x.s?.full_name || "Care team";
  // the coach asked for is no longer on the form (25 Nov 2026): what an older sale recorded stays as it is
  const form = { form_condition: words(b.condition, 300), form_programme: words(b.programme, 120),
    note: words(b.note, 1000), form_submitted_at: new Date(), form_by: by };
  const [r] = await sql`select id, salesperson_id from plan_recommendations where patient_id = ${p.id} and plan_id = ${sb.plan_id}
                        and created_at <= (select created_at from subscriptions where id = ${sb.id}) order by created_at desc limit 1`;
  // a salesperson's own lead is their sale; an admin or a sales lead filling it in names nobody
  const who = x.s && !x.all ? { salesperson: x.s.full_name, salesperson_id: x.s.id } : {};
  if (r) await sql`update plan_recommendations set ${sql({ ...form, ...(r.salesperson_id ? {} : who) })} where id = ${r.id}`;
  // a plan bought with no sale on record (straight from the app): the form becomes its record, dated with the plan
  else await sql`insert into plan_recommendations ${sql({ patient_id: p.id, plan_id: sb.plan_id, assigned_by: x.me.id, created_at: sb.created_at, ...who, ...form })}`;
  await sql`insert into audit_log (patient_id, actor_id, action) values (${p.id}, ${x.me.id}, 'Filled in the sales form')`;
  return ok(c, null, "Sales form saved");
});

salesRoutes.post("/sales/patients/:patientId/payment-links", async (c) => {
  const x = await seller(c);
  const p = await customer(x, intParam(c.req.param("patientId"), "lead"));
  const b = await body<links.LinkInput & { salespersonId?: unknown }>(c);
  // an admin or a sales lead names who sold it (else the lead's own salesperson, else the sales lead); a salesperson's
  // links are their own
  const [named] = x.all ? await sql`select id, full_name from salespeople where id = ${Number(b.salespersonId) || p.salesperson_id || x.s?.id || 0} and active` : [x.s];
  const made = await links.createLink(p as never, b, { userId: x.me.id, seller: (named as Seller) ?? null, isAdmin: isAdmin(x) });
  return ok(c, made, made.texted ? "Link made. Razorpay has texted it to the customer; you can send it too."
    : "Link made. Copy it and send it to the customer.");
});

salesRoutes.post("/sales/patients/:patientId/nano-link", async (c) => {
  const x = await seller(c);
  const p = await customer(x, intParam(c.req.param("patientId"), "lead"));
  const [named] = x.all ? await sql`select id, full_name from salespeople where id = ${p.salesperson_id ?? x.s?.id ?? 0} and active` : [x.s];
  const made = await links.createCareLink(p as never, { userId: x.me.id, seller: (named as Seller) ?? null, isAdmin: isAdmin(x) });
  return ok(c, made, "Link made. Send it to them on WhatsApp.");
});

/** A link of one of my customers. */
async function myLink(x: Ctx, id: string) {
  const [l] = await sql`select l.id, l.status, l.patient_id, l.purpose from payment_links l left join patient_profiles pp on pp.user_id = l.patient_id
                        where l.id = ${id.slice(0, 40)} and l.purpose in ('PLAN', 'CARE_PACKAGE') ${mine(x)} ${livePatient(x.me, "l.patient_id")}`;
  return l ?? fail(404, "That payment link was not found.");
}

salesRoutes.post("/sales/payment-links/:id/check", async (c) => {
  const x = await seller(c);
  const l = await myLink(x, c.req.param("id"));
  const status = await links.check(l.id).catch(() => fail(502, "Razorpay could not be reached. Try again in a moment."));
  return ok(c, { status }, status === "PAID" ? (l.purpose === "PLAN" ? "Paid. The plan has started." : "Paid.") : status === "CREATED" ? "Not paid yet." : "This link has ended.");
});

salesRoutes.post("/sales/payment-links/:id/cancel", async (c) => {
  const x = await seller(c);
  const { me } = x;
  const l = await myLink(x, c.req.param("id"));
  if (l.status !== "CREATED") fail(409, "Only a link still waiting can be withdrawn.");
  await links.cancelOpen(sql, l.patient_id, l.purpose);
  await sql`insert into audit_log (patient_id, actor_id, action) values (${l.patient_id}, ${me.id}, 'Withdrew a payment link')`;
  return ok(c, null, "Link withdrawn");
});

salesRoutes.post("/sales/patients/:patientId/sale", async (c) => {
  const x = await seller(c);
  const { me } = x;
  const p = await customer(x, intParam(c.req.param("patientId"), "lead"));
  // a salesperson's own sale; for an admin or a sales lead, the lead's salesperson (else the sales lead)
  const [s] = !x.all ? [x.s] : await sql`select id, full_name from salespeople where id = ${p.salesperson_id ?? x.s?.id ?? 0}`;
  const b = await body<{ planId?: unknown; paymentId?: unknown; coachPreference?: unknown; note?: unknown }>(c);
  const [plan] = await sql`select id, name, price_rupees, max_sales_discount_percent from plans
                           where id = ${Number(b.planId) || 0} and active and price_rupees > 0`;
  if (!plan) fail(400, "That plan is not available.");
  if (await onPlan(sql, p.id)) fail(409, "This customer is already on a plan.");
  const paymentId = String(b.paymentId ?? "").trim();
  // the least this plan can be sold for by a salesperson; Razorpay, never the form, says what was paid
  const amountPaise = await links.provePayment(paymentId, Math.round(plan.price_rupees * (100 - (isAdmin(x) ? 90 : plan.max_sales_discount_percent)) / 100) * 100);
  const messages = await sql.begin(async (tx) => {
    await tx`delete from plan_recommendations where patient_id = ${p.id}
             and created_at > coalesce((select max(sb.created_at) from subscriptions sb where sb.user_id = ${p.id}), '-infinity')`;
    // the unique payment ID is the last word on "used once": a second form with it fails here
    await tx`insert into plan_recommendations (patient_id, plan_id, assigned_by, salesperson, salesperson_id, coach_preference, note, amount_paise, payment_ref)
             values (${p.id}, ${plan.id}, ${me.id}, ${s?.full_name ?? null}, ${s?.id ?? null}, ${words(b.coachPreference, 200)}, ${words(b.note, 1000)}, ${amountPaise}, ${paymentId})`;
    await startPlan(tx, p.id, plan.id, null);
    await tx`update received_payments set used_for_patient = ${p.id}, used_at = now() where id = ${paymentId}`;
    await tx`insert into audit_log (patient_id, actor_id, action) values (${p.id}, ${me.id},
               ${`Started ${plan.name}: Razorpay payment ${paymentId} (Rs ${amountPaise / 100})${s ? `, sold by ${s.full_name}` : ""}`})`;
    return await notices.within(tx, (sp) => notices.planStarted(sp, p.id, plan.name, paymentId));
  });
  await links.cancelOpen(sql, p.id);
  await sendNow(messages);
  return ok(c, { amountRupees: amountPaise / 100 }, `${plan.name} started`);
});

// ---------- booking a consultation for a lead (1 Dec 2026) ----------
// The salesperson books for their lead, on their behalf: the first consultation whatever stands open (4 Dec 2026:
// the founder and the head of sales could not book a real lead whose report waited for a review nobody could find;
// "the sales person should be able to just do it manually"), the page saying what is still open; and any follow-up,
// with the doctors on the patient's care team (any doctor while they have none), for a day 25 days or more after
// the last consultation (lib/booking.ts, 3 Dec 2026 call). One consultation waits at a time. Nothing is charged
// here; a first consultation booked before the review or the payment is written to audit_log as such.

/** The days the lead's page offers to book on (today and the six after it). */
const WEEK = 7;

/** What the medical team's review has not settled yet, in words; null once the report is approved. */
const reportNote = (stage: string | undefined) =>
  stage === "APPROVED" ? null
    : stage === "UNDER_REVIEW" ? "Their blood report has not been reviewed yet."
    : stage === "NOT_APPROVED" ? "The medical team did not approve their blood report."
    : "Their blood report is not in yet.";

/**
 * With which doctors a consultation can be booked for this patient now. `notes`: what is still open for a first
 * consultation, in words, never a block. `stop`: a reason no booking can be made at all (one is already booked).
 * `opensOn`: the first day a follow-up may be booked for, while it is still to come; `why` says it in words when no
 * day of the coming week can be booked.
 */
async function bookable(patientId: number) {
  const [[el], [{ past }], [next], team, from] = await Promise.all([
    sql`select stage, path, consultation_paid, consultation_used from eligibility where user_id = ${patientId}`,
    sql`select count(*)::int as past from appointments where patient_id = ${patientId} and status <> 'Cancelled'`,
    sql`select 1 from appointments a join doctor_slots s on s.id = a.slot_id
        where a.patient_id = ${patientId} and a.status in ('Booked', 'InProgress') and ${ahead} limit 1`,
    sql`select d.id::text as id, d.full_name as name from care_team_doctors t join doctors d on d.id = t.doctor_id and d.active
        where t.patient_id = ${patientId} and ${sameSide("d.id", patientId)} order by t.added_at, t.doctor_id`,
    followUpFrom(sql, patientId),
  ]);
  const first = past === 0;
  const unreviewed = first ? reportNote(el?.stage) : null;
  const unpaid = first && !(el?.consultation_paid && !el.consultation_used);
  // someone who sent their own report pays for the consultation alone; everyone else, the Nano plan
  const unpaidWords = el?.path === "OWN_REPORT" ? "The first consultation is not paid yet." : "The Nano plan is not paid yet.";
  const notes = [unreviewed, unpaid && unpaidWords].filter((n): n is string => Boolean(n));
  const stop = next ? "A consultation is already booked. Change its time instead." : null;
  const opensOn = from && from > todayIST() ? from : null;
  const why = stop ?? (opensOn && opensOn >= addDays(todayIST(), WEEK) ? followUpWords(opensOn) : null);
  // real patients meet real doctors only, test patients test doctors (lib/booking.ts sameSide)
  const doctors = team.length ? team : await sql`select d.id::text as id, d.full_name as name from doctors d where d.active and ${sameSide("d.id", patientId)} order by d.full_name`;
  // for the audit line: what this booking goes ahead of
  const early = [unreviewed && (el?.stage === "NOT_APPROVED" ? "with the report not approved" : "before the report was reviewed"),
    unpaid && "before payment"].filter(Boolean).join(" and ");
  return { first, why, stop, notes, early, opensOn, doctors: doctors as unknown as { id: string; name: string }[] };
}

/** The free times on a day with these doctors, one per start time (the first doctor listed wins a tie). */
const freeSlots = async (date: string, doctorIds: number[]) => {
  await prepareSlots(date);
  return await sql`
    select distinct on (s.start_time) s.id::text as "slotId", to_char(s.start_time, 'HH24:MI') as time, d.full_name as "doctorName"
    from doctor_slots s join doctors d on d.id = s.doctor_id and d.active
    where s.slot_date = ${date}::date and s.doctor_id in ${sql(doctorIds)}
      and (s.status = 'Available' or (s.status = 'Held' and s.held_until < now()))
      and (s.slot_date + s.start_time) > (now() at time zone 'Asia/Kolkata')
    order by s.start_time, array_position(${sql.array(doctorIds)}::int[], s.doctor_id)`;
};

salesRoutes.get("/sales/patients/:patientId/slots", async (c) => {
  const x = await seller(c);
  const p = await customer(x, intParam(c.req.param("patientId"), "lead"));
  const { stop: _, early: __, ...can } = await bookable(p.id);
  const date = bookableDate(c.req.query("date") ?? todayIST());
  // one doctor when asked for (and theirs to book with), else any of them; no times on a day before a follow-up opens
  const asked = c.req.query("doctorId");
  const ids = can.doctors.filter((d) => !asked || d.id === asked).map((d) => Number(d.id));
  const open = ids.length && !(can.opensOn && date < can.opensOn);
  return ok(c, { ...can, date, slots: open ? await freeSlots(date, ids) : [] });
});

salesRoutes.post("/sales/patients/:patientId/consultations", async (c) => {
  const x = await seller(c);
  const p = await customer(x, intParam(c.req.param("patientId"), "lead"));
  const slotId = intParam(String((await body<{ slotId?: unknown }>(c)).slotId ?? ""), "time");
  const can = await bookable(p.id);
  if (can.stop) fail(409, can.stop);
  const { appointmentId, messages } = await sql.begin(async (tx) => {
    const [slot] = await tx`select s.doctor_id, d.full_name from doctor_slots s join doctors d on d.id = s.doctor_id and d.active where s.id = ${slotId}`;
    if (!slot || !can.doctors.some((d) => Number(d.id) === slot.doctor_id)) fail(400, "Choose one of their doctor's times.");
    await checkFollowUp(tx, p.id, slotId);
    // exactly as admin's booking (routes/ops.ts): a paid first consultation is now used, the care team keeps its doctor
    const booked = await bookForPatient(tx, { patientId: p.id, slotId, doctorId: slot.doctor_id, by: x.me.id });
    await tx`insert into audit_log (patient_id, actor_id, action) values (${p.id}, ${x.me.id},
               ${`Booked a consultation with ${slot.full_name} for the patient (sales)${can.early ? `, ${can.early}` : ""}`})`;
    return { appointmentId: booked.appointmentId, messages: await notices.within(tx, (sp) => notices.appointmentBooked(sp, booked.appointmentId)) };
  });
  await sendNow(messages);
  return ok(c, { appointmentId: String(appointmentId), notes: can.notes },
    ["Consultation booked. The patient and the doctor were told.", ...can.notes].join(" "));
});

salesRoutes.post("/sales/consultations/:id/move", async (c) => {
  const x = await seller(c);
  const id = intParam(c.req.param("id"), "consultation");
  const slotId = intParam(String((await body<{ slotId?: unknown }>(c)).slotId ?? ""), "time");
  const messages = await sql.begin(async (tx) => {
    const [a] = await tx`select a.* from appointments a left join patient_profiles pp on pp.user_id = a.patient_id
                         where a.id = ${id} ${mine(x)} ${livePatient(x.me, "a.patient_id")} for update of a`;
    if (!a) fail(404, "That consultation was not found.");
    if (a.status !== "Booked") fail(409, "Only a booked consultation that has not started can be moved.");
    const [from] = await tx`select to_char(slot_date, 'YYYY-MM-DD') as "slotDate", to_char(start_time, 'HH24:MI') as "startTime" from doctor_slots where id = ${a.slot_id}`;
    await checkFollowUp(tx, a.patient_id, slotId, id);
    const [taken] = await tx`
      update doctor_slots s set status = 'Booked', held_by = null, held_until = null
      where s.id = ${slotId} and s.doctor_id = ${a.doctor_id} and (s.status = 'Available' or (s.status = 'Held' and s.held_until < now()))
        and (s.slot_date + s.start_time) > (now() at time zone 'Asia/Kolkata') returning s.id`;
    if (!taken) fail(409, "That time was just taken, or is not the same doctor's. Choose another.");
    await tx`update doctor_slots set status = 'Available', held_by = null, held_until = null where id = ${a.slot_id}`;
    await tx`update appointments set slot_id = ${slotId} where id = ${id}`;
    await tx`insert into audit_log (patient_id, actor_id, action) values (${a.patient_id}, ${x.me.id}, 'Moved a consultation (sales)')`;
    const moved = from as { slotDate: string; startTime: string } | undefined;
    return moved ? await notices.within(tx, (sp) => notices.appointmentMoved(sp, id, moved)) : [];
  });
  await sendNow(messages);
  return ok(c, null, "Time changed. The patient and the doctor were told.");
});

salesRoutes.get("/sales/consultations/:id/join", async (c) => {
  const x = await seller(c);
  const { me } = x;
  const [a] = await sql`
    select a.id, a.video_room_id, a.status, a.patient_id from appointments a left join patient_profiles pp on pp.user_id = a.patient_id
    where a.id = ${intParam(c.req.param("id"), "consultation")} ${mine(x)} ${livePatient(x.me, "a.patient_id")}`;
  if (!a) fail(404, "That consultation was not found.");
  if (a.status !== "Booked" && a.status !== "InProgress") fail(409, "This consultation is not open to join.");
  // joins with a guest's rights (the patient's room role): cannot end the call or remove anyone
  const url = await callLink(a as never, "patient", `${x.s?.full_name ?? me.fullName ?? "Care team"} (inrange)`, me.id)
    .catch(() => fail(502, "The video room could not be opened. Please try again in a moment."));
  await sql`insert into audit_log (patient_id, actor_id, action) values (${a.patient_id}, ${me.id}, 'Joined the consultation (sales)')`;
  return ok(c, { url });
});

// ---------- the sales lead: whose lead it is (5 Dec 2026) ----------

/** An admin or a sales lead; a salesperson is refused. */
async function everyLead(c: Context) {
  const x = await seller(c);
  if (!x.all) fail(403, "You do not have access to this.");
  return x;
}

salesRoutes.get("/sales/team", async (c) => {
  const x = await everyLead(c);
  return ok(c, await sql`select s.id::text as id, s.full_name as "fullName", s.active from salespeople s
    where true ${liveSellers(x.me, "s")} order by s.active desc, s.rank, s.id`);
});

salesRoutes.patch("/sales/patients/:patientId/salesperson", async (c) => {
  const x = await everyLead(c);
  const p = await customer(x, intParam(c.req.param("patientId"), "lead"));
  const s = await giveToSalesperson(x.me, p.id, (await body<{ salespersonId?: unknown }>(c)).salespersonId);
  return ok(c, { salespersonId: s ? String(s.id) : null, salesperson: s?.full_name ?? null }, s ? `Given to ${s.full_name}` : "Salesperson removed");
});

// ---------- WhatsApp alerts (5 Dec 2026: the salesperson's own opt-in, like the doctor's) ----------

/** A lead given to me, and a lead of mine not called by its time, each with a link to the lead. Never the lead's name. */
salesRoutes.get("/sales/whatsapp", async (c) => {
  const { me, s } = await seller(c);
  if (!s) fail(403, "WhatsApp alerts are for the sales team.");
  return ok(c, { on: await whatsappOptedIn(me.id), mobile: me.mobile });
});

salesRoutes.put("/sales/whatsapp", async (c) => {
  const { me, s } = await seller(c);
  if (!s) fail(403, "WhatsApp alerts are for the sales team.");
  const b = await body<{ on?: unknown }>(c);
  if (typeof b.on !== "boolean") fail(400, "Turn WhatsApp alerts on or off.");
  await setWhatsAppAlerts(me.id, b.on as boolean, "sales-2026-12");
  return ok(c, { on: b.on }, b.on ? "WhatsApp alerts on" : "WhatsApp alerts off");
});
