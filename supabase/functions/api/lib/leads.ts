// New leads (1 Dec 2026 call). A new sign-up goes by itself to a salesperson admin switched on for new leads
// (the one with the fewest leads not yet on a plan), and is to be called within 30 minutes of working time.
import { sql } from "./db.ts";
import { isTestMobile } from "./env.ts";
import { nextWorking } from "./hours.ts";
import { leadAssigned, leadGuide } from "./notices.ts";
import { sendNow } from "./notify.ts";

export const CALL_WITHIN_MIN = 30;

/** When a lead signed up at `created` is to be called by: 30 minutes on, counted from when the team is next at work. */
export const callBy = (created: Date) => new Date(nextWorking(created).getTime() + CALL_WITHIN_MIN * 60_000);

/** Gives a patient who has just signed up to a salesperson. Test numbers go only to test salespeople, real to real. */
export async function assignNewLead(userId: number, mobile: string) {
  // the range assessment guide on WhatsApp, 30 minutes on (3 Dec 2026 call), whether or not anyone takes the lead
  await leadGuide(userId).catch((e) => console.error("lead guide", (e as Error).message));
  const test = isTestMobile(mobile);
  const team = await sql`
    select s.id, s.full_name, s.mobile from salespeople s
    where s.active and s.new_leads and s.user_id is not null
    order by (select count(*) from patient_profiles p where p.salesperson_id = s.id and not exists (
        select 1 from subscriptions b where b.user_id = p.user_id and b.status = 'Active' and b.ends_at > now())), s.rank, s.id`;
  const to = team.find((s) => isTestMobile(String(s.mobile ?? "")) === test);
  if (!to) return;
  const [given] = await sql`insert into patient_profiles (user_id, salesperson, salesperson_id) values (${userId}, ${to.full_name}, ${to.id})
            on conflict (user_id) do update set salesperson = excluded.salesperson, salesperson_id = excluded.salesperson_id
            where patient_profiles.salesperson_id is null returning user_id`;
  await sql`insert into audit_log (patient_id, action) values (${userId}, ${`New lead, given to ${to.full_name}`})`;
  // the salesperson hears it on WhatsApp if they turned alerts on, and again if it is not called in time (5 Dec 2026)
  if (given) await leadAssigned(sql, userId, to.id, callBy(new Date())).then(sendNow).catch((e) => console.error("lead alert", (e as Error).message));
}

const str = (v: unknown, max: number) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);
const within = (v: unknown, min: number, max: number) => (typeof v === "number" && v >= min && v <= max ? v : null);

/**
 * The free check's details step (public, before the code): the number becomes a lead at once, with what was
 * answered. Only the listed fields are kept. A number that already belongs to staff, or to a patient who has
 * finished onboarding, is left alone.
 */
export async function captureLead(input: Record<string, unknown>) {
  const mobile = String(input.mobile ?? "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  if (!/^[6-9]\d{9}$/.test(mobile) || input.consent !== true) return;
  const a = (input.answers && typeof input.answers === "object" ? input.answers : {}) as Record<string, unknown>;
  const data = {
    firstName: str(input.firstName, 60), lastName: str(input.lastName, 60),
    email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(str(input.email, 120)) ? str(input.email, 120) : "",
    gender: ["Male", "Female", "Other"].includes(String(a.gender)) ? a.gender : null,
    ageYears: within(a.ageYears, 18, 90), heightCm: within(a.heightCm, 100, 250), weightKg: within(a.weightKg, 30, 400),
    experience: (Array.isArray(a.weightLossExperience) ? a.weightLossExperience : []).slice(0, 8).map((x) => str(x, 20)),
    noConditions: a.noConditions === true,
    conditions: (Array.isArray(a.conditions) ? a.conditions : []).slice(0, 12)
      .map((x) => ({ code: str((x as Record<string, unknown>)?.code, 20), otherText: str((x as Record<string, unknown>)?.otherText, 80) })),
    firstStep: input.firstStep === "LAB" || input.firstStep === "UPLOAD" ? input.firstStep : null,
  };
  let [user] = await sql`select id, role, onboarding_completed from users where mobile = ${mobile}`;
  let fresh = false;
  if (!user) {
    // ponytail: one cap for everyone, 300 new numbers an hour; a per-address limit if this is ever abused
    const [{ n }] = await sql`select count(*)::int as n from lead_captures where created_at > now() - interval '1 hour'`;
    if (n >= 300) return;
    [user] = await sql`insert into users (mobile) values (${mobile}) on conflict (mobile) do nothing returning id, role, onboarding_completed`;
    if (!user) return;
    fresh = true;
  }
  if (user.role !== "PATIENT" || user.onboarding_completed) return;
  await sql`insert into lead_captures (user_id, data) values (${user.id}, ${sql.json(data as never)})
            on conflict (user_id) do update set data = excluded.data, updated_at = now()`;
  if (fresh) await assignNewLead(user.id, mobile);
}

if (import.meta.main) {
  // Saturday 21:00 IST: the team is back Monday 10:00, so the call is due 10:30
  const due = callBy(new Date("2026-12-05T21:00:00+05:30")).toISOString();
  if (due !== new Date("2026-12-07T10:30:00+05:30").toISOString()) throw new Error("callBy over a weekend: " + due);
  const noon = callBy(new Date("2026-12-01T12:00:00+05:30")).toISOString();
  if (noon !== new Date("2026-12-01T12:30:00+05:30").toISOString()) throw new Error("callBy at noon: " + noon);
  console.log("leads: ok");
}
