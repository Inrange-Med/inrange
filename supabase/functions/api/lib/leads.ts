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

/** Where a lead first came from (4 Dec 2026, ads starting): what the public site kept on the first page of the visit. */
export type LeadSource = {
  utmSource: string | null; utmMedium: string | null; utmCampaign: string | null; utmContent: string | null;
  /** only which click id the address carried, never the id */
  clickId: "fbclid" | "gclid" | null;
  /** the referring site's host name, never its full address */
  referrer: string | null;
  landing: string | null;
};

/** What the browser sent, never trusted: short plain tags, a bare host name, a site path. null when it sent none. */
export function cleanSource(raw: unknown): LeadSource | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const tag = (v: unknown) => str(v, 80).replace(/[^\w .:+\-/]/g, "") || null;
  const host = str(r.referrer, 100).toLowerCase();
  const landing = str(r.landing, 100);
  return {
    utmSource: tag(r.utmSource), utmMedium: tag(r.utmMedium), utmCampaign: tag(r.utmCampaign), utmContent: tag(r.utmContent),
    clickId: r.clickId === "fbclid" || r.clickId === "gclid" ? r.clickId : null,
    referrer: /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) ? host : null,
    landing: /^\/[\w\-./]*$/.test(landing) ? landing : null,
  };
}

const PAID = /cpc|ppc|paid|\bads?\b|cpm|display|sponsored/;
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * One plain label per lead, worked out here so every screen says the same: "Meta ad", "Google ad", "Instagram",
 * "Google search", "WhatsApp", "Direct", and "Not recorded" for a lead from before this existed (or a browser that
 * kept nothing). `ad`: paid for, for the daily count.
 * ponytail: Facebook adds fbclid to every link out of it, organic posts too, so "Meta ad" also counts those; tag the
 * ads' own addresses with utm_medium=paid and drop the fbclid rule if marketing needs the two apart.
 */
export function sourceLabel(s: LeadSource | null | undefined): { source: string; campaign: string | null; ad: boolean } {
  if (!s) return { source: "Not recorded", campaign: null, ad: false };
  const src = (s.utmSource ?? "").toLowerCase(), paid = PAID.test((s.utmMedium ?? "").toLowerCase()), ref = s.referrer ?? "";
  const meta = /facebook|instagram|^fb$|^ig$|meta/.test(src), google = /google|adwords/.test(src);
  const source = s.clickId === "fbclid" || (meta && paid) ? "Meta ad"
    : s.clickId === "gclid" || (google && paid) ? "Google ad"
    : paid ? (src ? `${titleCase(src)} ad` : "Ad")
    : /instagram|^ig$/.test(src) || /(^|\.)instagram\.com$/.test(ref) ? "Instagram"
    : /facebook|^fb$/.test(src) || /(^|\.)(facebook\.com|fb\.com|fb\.me)$/.test(ref) ? "Facebook"
    : google || /(^|\.)google\.[a-z.]+$/.test(ref) ? "Google search"
    : /whatsapp|^wa$/.test(src) || /(^|\.)whatsapp\.com$|^wa\.me$/.test(ref) ? "WhatsApp"
    : src ? titleCase(src)
    : ref ? ref.replace(/^www\./, "")
    : "Direct";
  return { source, campaign: s.utmCampaign, ad: / ad$|^Ad$/.test(source) };
}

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
    source: cleanSource(input.source),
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
  // the first source saved for a person stays theirs: a later check from another link never changes where they came from
  await sql`insert into lead_captures (user_id, data) values (${user.id}, ${sql.json(data as never)})
            on conflict (user_id) do update set updated_at = now(), data = excluded.data || jsonb_build_object('source',
              coalesce(nullif(lead_captures.data->'source', 'null'::jsonb), excluded.data->'source'))`;
  if (fresh) await assignNewLead(user.id, mobile);
}

if (import.meta.main) {
  // Saturday 21:00 IST: the team is back Monday 10:00, so the call is due 10:30
  const due = callBy(new Date("2026-12-05T21:00:00+05:30")).toISOString();
  if (due !== new Date("2026-12-07T10:30:00+05:30").toISOString()) throw new Error("callBy over a weekend: " + due);
  const noon = callBy(new Date("2026-12-01T12:00:00+05:30")).toISOString();
  if (noon !== new Date("2026-12-01T12:30:00+05:30").toISOString()) throw new Error("callBy at noon: " + noon);
  // where a lead came from: the browser's words cleaned, then one label
  const label = (raw: unknown) => { const l = sourceLabel(cleanSource(raw)); return `${l.source}|${l.campaign ?? ""}|${l.ad}`; };
  const cases: [unknown, string][] = [
    [{ clickId: "fbclid", utmCampaign: "dec-launch", landing: "/" }, "Meta ad|dec-launch|true"],
    [{ utmSource: "instagram", utmMedium: "paid_social" }, "Meta ad||true"],
    [{ clickId: "gclid" }, "Google ad||true"],
    [{ utmSource: "google", utmMedium: "cpc", utmCampaign: "weight" }, "Google ad|weight|true"],
    [{ referrer: "l.instagram.com" }, "Instagram||false"],
    [{ referrer: "www.google.co.in" }, "Google search||false"],
    [{ utmSource: "whatsapp" }, "WhatsApp||false"],
    [{ landing: "/assessment" }, "Direct||false"],
    [null, "Not recorded||false"],
    [{ clickId: "fbclid=IwAR123", referrer: "https://evil.example/path?q=1", landing: "javascript:alert(1)" }, "Direct||false"],
  ];
  for (const [raw, want] of cases) if (label(raw) !== want) throw new Error(`source ${JSON.stringify(raw)}: ${label(raw)}, expected ${want}`);
  if (cleanSource({ utmCampaign: "x".repeat(500) + "<b>" })!.utmCampaign!.length !== 80) throw new Error("source not cut to 80");
  console.log("leads: ok");
}
