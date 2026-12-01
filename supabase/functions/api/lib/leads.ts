// New leads (1 Dec 2026 call). A new sign-up goes by itself to a salesperson admin switched on for new leads
// (the one with the fewest leads not yet on a plan), and is to be called within 30 minutes of working time.
import { sql } from "./db.ts";
import { isTestMobile } from "./env.ts";
import { nextWorking } from "./hours.ts";

export const CALL_WITHIN_MIN = 30;

/** When a lead signed up at `created` is to be called by: 30 minutes on, counted from when the team is next at work. */
export const callBy = (created: Date) => new Date(nextWorking(created).getTime() + CALL_WITHIN_MIN * 60_000);

/** Gives a patient who has just signed up to a salesperson. Test numbers go only to test salespeople, real to real. */
export async function assignNewLead(userId: number, mobile: string) {
  const test = isTestMobile(mobile);
  const team = await sql`
    select s.id, s.full_name, s.mobile from salespeople s
    where s.active and s.new_leads and s.user_id is not null
    order by (select count(*) from patient_profiles p where p.salesperson_id = s.id and not exists (
        select 1 from subscriptions b where b.user_id = p.user_id and b.status = 'Active' and b.ends_at > now())), s.rank, s.id`;
  const to = team.find((s) => isTestMobile(String(s.mobile ?? "")) === test);
  if (!to) return;
  await sql`insert into patient_profiles (user_id, salesperson, salesperson_id) values (${userId}, ${to.full_name}, ${to.id})
            on conflict (user_id) do update set salesperson = excluded.salesperson, salesperson_id = excluded.salesperson_id
            where patient_profiles.salesperson_id is null`;
  await sql`insert into audit_log (patient_id, action) values (${userId}, ${`New lead, given to ${to.full_name}`})`;
}

if (import.meta.main) {
  // Saturday 21:00 IST: the team is back Monday 10:00, so the call is due 10:30
  const due = callBy(new Date("2026-12-05T21:00:00+05:30")).toISOString();
  if (due !== new Date("2026-12-07T10:30:00+05:30").toISOString()) throw new Error("callBy over a weekend: " + due);
  const noon = callBy(new Date("2026-12-01T12:00:00+05:30")).toISOString();
  if (noon !== new Date("2026-12-01T12:30:00+05:30").toISOString()) throw new Error("callBy at noon: " + noon);
  console.log("leads: ok");
}
