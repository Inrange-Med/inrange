// Our own sign-in tokens (HS256, signed with APP_JWT_SECRET). Claims: sub/userId, role, name, sid.
// requireUser(c) returns the caller or answers 401. The session row lets logout end a token at once.
import type { Context } from "hono";
import { jwtVerify, SignJWT } from "jose";
import { env } from "./env.ts";
import { sql } from "./db.ts";
import { fail } from "./http.ts";

/**
 * COACH: a health or fitness coach; reaches only their own patients (routes/coach.ts, and the medicine queue).
 * SALES: a salesperson; reaches only the sales panel and the patients assigned to them (routes/sales.ts).
 * OPS: someone on the operations team; reaches the work of their desks only (requireDesk).
 * ADMIN passes every role check below; each route still decides what an admin may do there.
 */
export type Role = "PATIENT" | "DOCTOR" | "ADMIN" | "COACH" | "SALES" | "OPS";
/** BLOOD_TESTS: books and moves blood tests. CONSULTATIONS: books doctors' consultations. MEDICINE: the pharmacy. */
export type Desk = "BLOOD_TESTS" | "CONSULTATIONS" | "MEDICINE";
export const DESKS: Desk[] = ["BLOOD_TESTS", "CONSULTATIONS", "MEDICINE"];
/** `liveOnly`: "real data only" (users.live_only), see liveOnly below. */
export type AuthUser = { id: number; role: Role; mobile: string; fullName: string | null; sid: string; desks: Desk[]; liveOnly: boolean };

const key = () => {
  if (!env.jwtSecret) throw new Error("APP_JWT_SECRET is not set"); // fail closed, never a guessable key
  return new TextEncoder().encode(env.jwtSecret);
};
const TOKEN_DAYS = 14; // pilot: one sign-in lasts two weeks

export async function issueToken(user: { id: number; role: Role; full_name: string | null }, sid: string) {
  return await new SignJWT({ userId: user.id, role: user.role, name: user.full_name ?? "", sid })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setIssuer("inrange-api")
    .setExpirationTime(`${TOKEN_DAYS}d`)
    .sign(key());
}

export async function optionalUser(c: Context): Promise<AuthUser | null> {
  const header = c.req.header("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { issuer: "inrange-api", algorithms: ["HS256"] });
    const [row] = await sql`
      select u.id, u.role, u.mobile, u.full_name, u.desks, u.live_only from auth_sessions s join users u on u.id = s.user_id
      where s.id = ${String(payload.sid)} and s.revoked_at is null and u.id = ${Number(payload.sub)}
        -- staff sessions last one working day; patients keep the token's two weeks
        and (u.role = 'PATIENT' or s.created_at > now() - interval '12 hours')`;
    if (!row) return null;
    return { id: row.id, role: row.role, mobile: row.mobile, fullName: row.full_name, sid: String(payload.sid),
      desks: row.role === "OPS" ? (row.desks ?? []) : [], liveOnly: row.role !== "PATIENT" && Boolean(row.live_only) };
  } catch {
    return null;
  }
}

export async function requireUser(c: Context, ...roles: Role[]): Promise<AuthUser> {
  const user = await optionalUser(c);
  if (!user) return fail(401, "Your session has ended. Please sign in again.", "NOT_AUTHORISED");
  if (roles.length && !roles.includes(user.role) && user.role !== "ADMIN")
    return fail(403, "You do not have access to this.");
  // someone taken off the operations team (no desks left) can still sign in, and reaches nothing
  if (user.role === "OPS" && !user.desks.length) return fail(403, "You do not have access to this.");
  // real data only, and anyone off the dashboards (staff): a patient they may not see named in the address (every
  // /patients/:patientId route, ?patientId=) answers the same 404 as one that does not exist. Rows named by their own
  // id are checked by their routes.
  const pid = user.liveOnly || isStaff(user) ? Number(c.req.param("patientId") ?? c.req.query("patientId")) || 0 : 0;
  if (pid && (await hidden(user, pid)))
    fail(404, c.req.path.startsWith("/api/sales/") ? "That lead was not found." : "That patient was not found.");
  return user;
}

// ---------------------------------------------------------------- real data only (5 Dec 2026)
// Production holds real patients and test accounts side by side. A staff member with users.live_only on sees only
// real data: every list, count and lookup leaves out test numbers (TEST_MOBILES, env.testMobiles: exact numbers and
// prefixes such as 98000*), everything that hangs off a test patient, and test staff in team lists. The rule is
// testNumber; the fragments below apply it to a query. TEST_OTP does not matter here: test data stays hidden after
// test sign-in is switched off. Real patients and test doctors are kept apart by the same rule (lib/booking.ts).

/** SQL: the mobile column `col` holds a test number. Never null; false when TEST_MOBILES is empty. */
export function testNumber(col: string) {
  const exact = env.testMobiles.filter((m) => !m.endsWith("*"));
  const prefixes = env.testMobiles.filter((m) => m.endsWith("*")).map((m) => m.slice(0, -1).replace(/[\\%_]/g, "\\$&") + "%");
  const isExact = exact.length ? sql`${sql(col)} = any(${sql.array(exact)}::text[])` : sql`false`;
  const isPrefix = prefixes.length ? sql`${sql(col)} like any(${sql.array(prefixes)}::text[])` : sql`false`;
  return sql`coalesce(${isExact} or ${isPrefix}, false)`;
}

// ---------------------------------------------------------------- off the dashboards (5 Dec 2026)
// An admin takes a patient off the dashboards (users.hidden_at): team members who signed up with their own numbers to
// try the product. The fragments here leave them out for every staff member, with or without real data only, so every
// list, count and lookup that applies real data only applies this too. Doctors and the patient's own app are not
// staff: nothing changes for them, and the person still signs in. Their users row is reached by a subquery on the
// column each fragment already takes (users.mobile is unique), so no call site has to name it.
const STAFF: Role[] = ["ADMIN", "SALES", "COACH", "OPS"];
const isStaff = (me: AuthUser) => STAFF.includes(me.role);
/** For staff: `and not <a patient off the dashboards>`, the users row found by its mobile or id (`by`) in `col`. */
const notHidden = (me: AuthUser, by: "mobile" | "id", col: string) => isStaff(me)
  ? sql`and not exists (select 1 from users hd where ${sql(`hd.${by}`)} = ${sql(col)} and hd.role = 'PATIENT' and hd.hidden_at is not null)`
  : sql``;

/** Real data only alone: `and <col is not a test number>` for someone with it on. `col`: a mobile column. */
export const noTests = (me: AuthUser, col: string) => (me.liveOnly ? sql`and not ${testNumber(col)}` : sql``);

/** What a staff member may see, by a mobile column: real data only, and nobody off the dashboards. */
export const liveOnly = (me: AuthUser, col: string) => sql`${noTests(me, col)} ${notHidden(me, "mobile", col)}`;

/** The same, for a row that names its patient by id (`idCol`, e.g. "t.patient_id"); a row with no patient stays. */
export const livePatient = (me: AuthUser, idCol: string) => sql`${me.liveOnly
  ? sql`and not exists (select 1 from users lv where lv.id = ${sql(idCol)} and ${testNumber("lv.mobile")})`
  : sql``} ${notHidden(me, "id", idCol)}`;

/**
 * The same, for a salespeople row (alias `s`). Hidden: a test number on the row or on its sign-in, and a row with
 * no sign-in and no real patient (the names typed in by hand for test runs, many with no number at all). Off the
 * dashboards needs nothing here: only a patient is taken off, and that takes them off their salesperson too.
 */
export const liveSellers = (me: AuthUser, s: string) => me.liveOnly ? sql`and not (
    ${testNumber(`${s}.mobile`)}
    or exists (select 1 from users lv where lv.id = ${sql(`${s}.user_id`)} and ${testNumber("lv.mobile")})
    or (${sql(`${s}.user_id`)} is null and not exists (select 1 from patient_profiles lp join users lv on lv.id = lp.user_id
          where lp.salesperson_id = ${sql(`${s}.id`)} and not ${testNumber("lv.mobile")})))` : sql``;

/** Whether this patient is hidden from this staff member (a lookup by another row's id): a test patient under real
 *  data only, or a patient off the dashboards. */
export const hidden = async (me: AuthUser, patientId: number) =>
  (me.liveOnly || isStaff(me)) && (await sql`select 1 from users lv where lv.id = ${patientId}
    and (${me.liveOnly ? testNumber("lv.mobile") : sql`false`}
      or ${isStaff(me) ? sql`(lv.role = 'PATIENT' and lv.hidden_at is not null)` : sql`false`})`).length > 0;

/** An admin, or someone on the operations team who works one of these desks. */
export async function requireDesk(c: Context, ...desks: Desk[]): Promise<AuthUser> {
  const me = await requireUser(c, "OPS");
  if (me.role !== "ADMIN" && !desks.some((d) => me.desks.includes(d))) return fail(403, "You do not have access to this.");
  return me;
}
/** Whether this person may do a desk's work. */
export const works = (me: AuthUser, desk: Desk) => me.role === "ADMIN" || (me.role === "OPS" && me.desks.includes(desk));

export const requirePatient = (c: Context) => requireUser(c, "PATIENT");
export const requireDoctor = (c: Context) => requireUser(c, "DOCTOR");
