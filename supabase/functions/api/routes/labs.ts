// Home blood tests (Redcliffe Labs). Contract: docs/backend/lab-tests-redcliffe.md, shapes src/types/labTest.ts.
//   GET  /labs/packages                         bookable packages
//   GET  /labs/packages/:code                   what a package tests
//   GET  /labs/locations/search?query=&latitude=&longitude=   area search (optional point to rank nearby first)
//   GET  /labs/locations/reverse?latitude&longitude  the place at a point, for Use my current location
//   GET  /labs/locations/:eloc                  a place's coordinates
//   GET  /labs/serviceability?latitude&longitude
//   GET  /labs/slots?date&addressId             collection windows at a saved address
//   POST /labs/bookings                         holds a slot for 30 minutes (PAYMENT_PENDING)
//   GET  /labs/bookings                         the patient's bookings, newest first
//   GET  /labs/bookings/:id                     one booking (live: refreshed from Redcliffe)
//   POST /labs/bookings/:id/reschedule          { collectionDate, slotId }
//   POST /labs/bookings/:id/cancel              { reason }
//   POST /labs/bookings/:id/simulate            MOCK ONLY { event: SAMPLE_COLLECTED | REPORT_READY }, walks the pilot lab path
// A booking that is not the caller's answers 404, as the doc asks.
import { Hono } from "hono";
import type { Sql, TransactionSql } from "postgres";
import { sql } from "../lib/db.ts";
import { body, fail, ok, todayIST } from "../lib/http.ts";
import { requirePatient } from "../lib/auth.ts";
import { decideReview, setEligibility } from "../lib/eligibility.ts";
import { signedUrl, uploadFile } from "../lib/storage.ts";
import { readPdf, sha256, sniff } from "../lib/fileCheck.ts";
import * as rc from "../integrations/redcliffe.ts";
import { env } from "../lib/env.ts";
import * as notices from "../lib/notices.ts";
import { sendNow } from "../lib/notify.ts";
import { openTask } from "../lib/medicineFlow.ts";
import { workingDue } from "../lib/hours.ts";

export const labRoutes = new Hono();

type Db = Sql | TransactionSql;
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const HOLD_MINUTES = 30;
const MAX_RESCHEDULES = 2;
const RANK: Record<string, number> = {
  PAYMENT_PENDING: 0, BOOKED: 1, COLLECTOR_ASSIGNED: 2, SAMPLE_COLLECTED: 3, PROCESSING: 4, REPORT_READY: 5,
};

/**
 * The lab's failures, for a patient: our own checks (a missing field) in our own words, 422. Anything the lab itself
 * said is logged and never shown: the patient reads one calm line, and nothing that names or quotes the lab.
 */
async function lab<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    if (e instanceof rc.RedcliffeError) {
      if (e.httpStatus !== null) console.error("redcliffe", e.httpStatus, e.message, JSON.stringify(e.body)?.slice(0, 500));
      if (e.httpStatus === null || e.ours) return fail(422, e.message);
      return fail(502, "That did not go through just now. Please try again, or message us and we will help.");
    }
    throw e;
  }
}

const at = (date: string | null, time: string | null) => (date && time ? `${date}T${time}:00+05:30` : null);
const isoDate = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ? String(d).slice(0, 10) : null);

export function toLabBooking(r: Row) {
  const date = isoDate(r.slot_date);
  const price = { packagePrice: 0, discount: 0, collectionCharge: 0, total: 0, ...(r.price ?? {}) };
  const left = Math.max(0, MAX_RESCHEDULES - (r.reschedule_count ?? 0));
  const person = r.person ?? {};
  return {
    id: r.id,
    partnerBookingId: r.provider_booking_id ?? null,
    status: r.status,
    packageCode: r.lab_package_code,
    packageName: String(r.package_name ?? r.lab_package_code).replace(/\*+/g, "").trim(),
    fastingNote: r.fasting_note ?? "",
    collectionStartsAt: at(date, r.slot_start) ?? "",
    collectionEndsAt: at(date, r.slot_end),
    addressId: r.address_id,
    // the app saves "street, place, city, state" as line1, so city and state are added only when missing
    address: [r.line1, r.line2, ...[r.city, r.state].filter((part) => part && !String(r.line1 ?? "").includes(part)), r.pincode]
      .filter(Boolean).join(", "),
    patient: { name: person.name ?? "", age: person.age ?? 0, gender: person.gender ?? "Male" },
    price,
    paymentRequired: r.status === "PAYMENT_PENDING" && price.total > 0,
    holdExpiresAt: r.status === "PAYMENT_PENDING" && r.hold_expires_at ? new Date(r.hold_expires_at).toISOString() : null,
    reschedulesLeft: left,
    canReschedule: r.status === "BOOKED" && left > 0,
    canCancel: r.status === "PAYMENT_PENDING" || r.status === "BOOKED",
    // the collector's name and number; never the lab's own tracking page, which carries its name
    collector: r.collector ? { ...r.collector, trackingUrl: null } : null,
    forEligibility: Boolean(r.care_package_code),
    reportFile: r.report_path ? `/api/files/lab-bookings/${r.id}` : null,
    tests: r.tests ?? [],
  };
}

export const bookingQuery = (db: Db, id: string) => db`
  select b.*, a.line1, a.line2, a.city, a.state, a.pincode, a.landmark, a.latitude, a.longitude
  from lab_bookings b left join addresses a on a.id = b.address_id where b.id = ${id}`;

async function ownedBooking(userId: number, id: string): Promise<Row> {
  await expireHolds(userId);
  const [row] = await bookingQuery(sql, id);
  if (!row || row.user_id !== userId) fail(404, "That lab booking was not found.");
  return row;
}

/** Unpaid holds past their 30 minutes become EXPIRED (checked whenever bookings are read). */
export async function expireHolds(userId: number) {
  await sql`update lab_bookings set status = 'EXPIRED', updated_at = now()
    where user_id = ${userId} and status = 'PAYMENT_PENDING' and hold_expires_at < now()`;
  // a hold that ended unpaid is no longer the patient's next step: they are back at the start (pay, then book)
  await sql`update eligibility e set stage = 'NOT_STARTED', lab_booking_id = null, updated_at = now()
    where e.user_id = ${userId} and e.stage = 'AWAITING_PAYMENT' and not exists (
      select 1 from lab_bookings b where b.id = e.lab_booking_id and b.status = 'PAYMENT_PENDING')`;
}

/**
 * A patient books their own blood test for tomorrow or the day after only (23 Nov 2026 call: nobody pays and then
 * waits a week). Any other day, and every change after two days, is arranged by the team on a call (routes/adminLabs.ts).
 */
export function checkPatientDay(date: string) {
  const day = (n: number) => new Date(Date.parse(`${todayIST()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  if (!(date >= day(1) && date <= day(2))) fail(400, "Please choose tomorrow or the day after. For another day, our team will arrange it with you.");
}

async function ownedAddress(userId: number, addressId: unknown): Promise<Row> {
  const id = Number(addressId);
  if (!Number.isInteger(id) || id <= 0) fail(400, "Choose an address.");
  const [a] = await sql`select * from addresses where id = ${id} and user_id = ${userId}`;
  if (!a) fail(404, "That address was not found.");
  return a;
}

function coords(a: Row) {
  if (a.latitude == null || a.longitude == null) fail(400, "Pick this address on the map first. The lab needs its location.");
  return { latitude: Number(a.latitude), longitude: Number(a.longitude) };
}

async function findSlot(date: string, slotId: number, a: Row) {
  const { latitude, longitude } = coords(a);
  const slot = (await lab(rc.slots(date, latitude, longitude))).find((s) => s.slotId === slotId);
  if (!slot) fail(400, "Choose a collection time.");
  if (slot!.available <= 0) fail(409, "That time was just taken. Choose another.");
  return slot!;
}

// ---------------------------------------------------------------- catalogue and places

labRoutes.get("/labs/packages", async (c) => {
  await requirePatient(c);
  return ok(c, await lab(rc.listPackages()));
});

labRoutes.get("/labs/packages/:code", async (c) => {
  await requirePatient(c);
  return ok(c, await lab(rc.packageTests(c.req.param("code"))));
});

labRoutes.get("/labs/locations/search", async (c) => {
  await requirePatient(c);
  const lat = Number(c.req.query("latitude")), lng = Number(c.req.query("longitude"));
  const bias = c.req.query("latitude") && Number.isFinite(lat) && Number.isFinite(lng) ? { latitude: lat, longitude: lng } : null;
  return ok(c, await lab(rc.searchPlaces(c.req.query("query") ?? "", bias)));
});

// registered before /:eloc so that "reverse" is never read as an eloc
labRoutes.get("/labs/locations/reverse", async (c) => {
  await requirePatient(c);
  const place = await lab(rc.reversePlace(Number(c.req.query("latitude")), Number(c.req.query("longitude"))));
  if (!place) fail(422, "We could not find an address here. Search for it instead.");
  return ok(c, place);
});

labRoutes.get("/labs/locations/:eloc", async (c) => {
  await requirePatient(c);
  return ok(c, await lab(rc.coordinates(c.req.param("eloc"))));
});

labRoutes.get("/labs/serviceability", async (c) => {
  await requirePatient(c);
  return ok(c, await lab(rc.serviceability(Number(c.req.query("latitude")), Number(c.req.query("longitude")))));
});

labRoutes.get("/labs/slots", async (c) => {
  const me = await requirePatient(c);
  checkPatientDay(c.req.query("date") ?? "");
  const a = await ownedAddress(me.id, c.req.query("addressId"));
  const { latitude, longitude } = coords(a);
  return ok(c, await lab(rc.slots(c.req.query("date") ?? "", latitude, longitude)));
});

// ---------------------------------------------------------------- bookings

export type HoldInput = {
  packageCode?: string; addressId?: number; collectionDate?: string; slotId?: string | number; carePackageCode?: string;
  addOns?: string[];
  patient?: { name?: string; age?: number; gender?: string; mobile?: string; email?: string };
};

labRoutes.post("/labs/bookings", async (c) => {
  const me = await requirePatient(c);
  const input = await body<HoldInput>(c);
  checkPatientDay(String(input.collectionDate ?? ""));
  const saved = await holdBooking(me.id, input);
  return c.json({ success: true, message: saved.status === "BOOKED" ? "Your home blood test is booked" : "Collection time held for 30 minutes",
    data: toLabBooking(saved) }, 201);
});

/**
 * Holds a collection time for 30 minutes, until it is paid for. The patient's own booking and the team's booking
 * for a patient (routes/adminLabs.ts) both come through here; who may choose which day is checked by the caller.
 */
export async function holdBooking(userId: number, input: HoldInput): Promise<Row> {
  const me = { id: userId };
  const packageCode = String(input.packageCode ?? "").trim();
  if (!packageCode) fail(400, "Choose a test package.");
  const collectionDate = String(input.collectionDate ?? "");
  const slotId = Number(input.slotId);
  const p = input.patient ?? {};
  const patient = {
    name: String(p.name ?? "").trim(), age: Number(p.age), mobile: String(p.mobile ?? "").replace(/\D/g, "").slice(-10),
    email: String(p.email ?? "").trim(), gender: /^f/i.test(String(p.gender ?? "")) ? "Female" : /^m/i.test(String(p.gender ?? "")) ? "Male" : "",
  };
  await lab((async () => { rc.checkCollectionDate(collectionDate); rc.checkPatient(patient); })());

  let care: Row | null = null;
  if (input.carePackageCode) {
    [care = null] = (await sql`select * from care_packages where code = ${input.carePackageCode}`) as Row[];
    if (!care || !care.includes_lab_tests) fail(400, "That care package does not include lab tests.");
    if (care!.lab_package_code !== packageCode) fail(400, "That test package is not part of this care package.");
  }
  // pay first, then book (24 Nov 2026): a care package already paid for (eligibility.lab_credit) books at once, with
  // the optional tests that were paid for with it. Without it this is the older way: hold, then pay.
  const [el] = care ? await sql`select lab_credit, lab_addons from eligibility where user_id = ${me.id}` : [];
  const credit = Boolean(el?.lab_credit);
  // optional tests ticked on the review (the cortisol test): only a care package's own, at today's price
  const wanted = Array.isArray(input.addOns) && !credit ? input.addOns.map(String).slice(0, 5) : [];
  const addOns: Row[] = credit ? (el.lab_addons ?? []).map((a: Row) => ({ code: a.code, name: a.name, price_rupees: a.price }))
    : care && wanted.length
    ? await sql`select code, name, price_rupees from care_addons where active and care_package_code = ${care.code} and code in ${sql(wanted)}`
    : [];
  if (!credit && addOns.length !== wanted.length) fail(400, "That add-on is not available.");
  const a = await ownedAddress(me.id, input.addressId);
  const pkg = await lab(rc.findPackage(packageCode));
  const slot = await findSlot(collectionDate, slotId, a);

  // one unpaid hold at a time: release older ones at the lab first
  const older = await sql`select id, provider_booking_id from lab_bookings where user_id = ${me.id} and status = 'PAYMENT_PENDING'`;
  for (const o of older) {
    if (o.provider_booking_id) await rc.confirmBooking(o.provider_booking_id, false).catch((e) => console.error("release hold", o.id, e.message));
    await sql`update lab_bookings set status = 'CANCELLED', updated_at = now() where id = ${o.id}`;
  }

  const [row] = await sql`
    insert into lab_bookings (user_id, care_package_code, lab_package_code, address_id, slot_date, slot_id, slot_start, slot_end,
      slot_time, status, person, package_name, fasting_note, provider, tests)
    values (${me.id}, ${care?.code ?? null}, ${packageCode}, ${a.id}, ${collectionDate}, ${slotId}, ${slot.startTime}, ${slot.endTime},
      ${slot.startTime}, 'PAYMENT_PENDING', ${sql.json(patient)}, ${pkg.name}, ${pkg.fastingNote},
      ${rc.redcliffeLive() ? "redcliffe" : "mock"}, ${sql.json(rc.redcliffeLive() ? [] : rc.mockTests(packageCode))})
    returning id`;

  let partner: rc.PartnerBooking;
  try {
    partner = await lab(rc.createBooking({
      collectionDate, slotId, packageCode, patient, clientRefId: row.id,
      address: {
        line: a.line1, line2: [a.city, a.state].filter(Boolean).join(", "), landmark: a.landmark ?? "", pincode: a.pincode ?? "",
        latitude: Number(a.latitude), longitude: Number(a.longitude),
      },
    }));
  } catch (e) {
    await sql`delete from lab_bookings where id = ${row.id}`;
    throw e;
  }

  const extra = addOns.reduce((n, a) => n + Number(a.price_rupees), 0);
  const price = care
    ? { packagePrice: care.price_rupees, discount: 0, collectionCharge: 0, total: care.price_rupees + extra,
        addOns: addOns.map((a) => ({ code: a.code, name: a.name, price: Number(a.price_rupees) })) }
    : {
      packagePrice: partner.packagePrice, collectionCharge: partner.collectionCharge, total: partner.total,
      discount: Math.max(0, partner.packagePrice + partner.collectionCharge - partner.total),
    };
  await sql`
    update lab_bookings set provider_booking_id = ${partner.partnerBookingId}, package_name = ${partner.packageName || pkg.name},
      price = ${sql.json(price)}, amount_paise = ${Math.round(price.total * 100)},
      hold_expires_at = now() + make_interval(mins => ${HOLD_MINUTES}), updated_at = now()
    where id = ${row.id}`;
  if (credit) {
    // already paid for: confirmed with the lab now. A time the lab will not confirm leaves the payment untouched.
    const messages = await sql.begin(async (tx) => {
      // the credit is claimed in one step, so two bookings made at the same moment can never both use it
      const [claimed] = await tx`update eligibility set lab_credit = false where user_id = ${me.id} and lab_credit returning user_id`;
      if (!claimed) return null;
      await fulfilLabBooking(tx, row.id, me.id, true);
      const [now] = await tx`select status from lab_bookings where id = ${row.id}`;
      // not confirmed (the lab refused, or another booking replaced this hold): the payment is untouched
      if (now?.status !== "BOOKED") await tx`update eligibility set lab_credit = true where user_id = ${me.id}`;
      return await notices.within(tx, (sp) => notices.labBooked(sp, row.id));
    });
    const [booked] = await bookingQuery(sql, row.id);
    if (booked.status !== "BOOKED") {
      await sql`update lab_bookings set status = 'CANCELLED', updated_at = now() where id = ${row.id} and status = 'PAYMENT_PENDING'`;
      fail(409, messages === null ? "Your blood test is already booked." : "That time is no longer free. Please choose another.");
    }
    await sendNow(messages ?? []);
    return booked;
  }
  if (care) await setEligibility(sql, me.id, { path: "LAB_TEST", stage: "AWAITING_PAYMENT", lab_booking_id: row.id });

  const [saved] = await bookingQuery(sql, row.id);
  return saved;
}

/**
 * A paid care-package collection that will not happen (cancelled by the patient, the team or the lab): the payment
 * goes back to being a credit, so the next booking is not charged again, and the patient is back at "book your test".
 */
export async function giveCreditBack(db: Sql | TransactionSql, userId: number, bookingId: string) {
  await db`update lab_bookings set paid_at = null where id = ${bookingId}`;
  // back to the start only when this booking was their step; a review already under way is never undone
  await db`update eligibility set lab_credit = true, updated_at = now(),
             stage = case when lab_booking_id = ${bookingId} then 'NOT_STARTED' else stage end,
             lab_booking_id = case when lab_booking_id = ${bookingId} then null else lab_booking_id end
           where user_id = ${userId}`;
}

labRoutes.get("/labs/bookings", async (c) => {
  const me = await requirePatient(c);
  await expireHolds(me.id);
  const rows = await sql`
    select b.*, a.line1, a.line2, a.city, a.state, a.pincode from lab_bookings b left join addresses a on a.id = b.address_id
    where b.user_id = ${me.id} order by b.created_at desc`;
  return ok(c, rows.map(toLabBooking));
});

labRoutes.get("/labs/bookings/:id", async (c) => {
  const me = await requirePatient(c);
  const row = await ownedBooking(me.id, c.req.param("id"));
  return ok(c, toLabBooking(await refreshFromLab(row)));
});

/**
 * Webhooks move a booking; this read from Redcliffe is the fallback when one was missed (the patient
 * opening the booking, an admin opening reviews). It also fetches the report once the lab says it is ready.
 */
export async function refreshFromLab(row: Row): Promise<Row> {
  // ponytail: during a dry run (PILOT_LAB_SIMULATION) the QA lab's own status would fight the simulated one
  if (env.pilotLabSimulation || !row.provider_booking_id || !rc.redcliffeLive() || !(RANK[row.status] >= 1)) return row;
  const fresh = await rc.bookingStatus(row.provider_booking_id).catch((e) => (console.error("redcliffe refresh", e.message), null));
  if (!fresh) return row;
  const collector = fresh.collector ? { ...fresh.collector, journey: row.collector?.journey ?? null } : row.collector ?? null;
  await sql`update lab_bookings set collector = ${collector ? sql.json(collector) : null},
    tests = ${sql.json(fresh.tests.length ? fresh.tests : row.tests ?? [])}, updated_at = now() where id = ${row.id}`;
  if (fresh.stage) await applyLabEvent(row.id, fresh.stage).catch((e) => console.error("lab refresh event", row.id, e.message));
  const [saved] = await bookingQuery(sql, row.id);
  return saved;
}

/**
 * Asks the lab about collections whose day has come and that we have not heard about in 3 minutes, so a missed
 * webhook (the pickup, or the report) never leaves a ready report unseen: the scheduler every 5 minutes, admin's
 * Reviews and a lead's page. It once asked only about samples marked collected, so a booking whose pickup webhook
 * never came stayed "booked" and its report never arrived (4 Dec 2026). Bounded; a failure only means older status.
 * Only real lab bookings (never the mock's) collected in the last 14 days: a report comes within days, and an old
 * stale row must not take a place every time.
 * ponytail: the oldest 8 a time; a booking the lab keeps failing on holds a place, raise the bound if that bites
 */
export async function refreshAtLab(patientId: number | null = null, limit = 8) {
  const rows = await sql`
    select b.id from lab_bookings b
    where b.status in ('BOOKED', 'COLLECTOR_ASSIGNED', 'SAMPLE_COLLECTED', 'PROCESSING')
      and b.slot_date between ${todayIST()}::date - 14 and ${todayIST()}::date
      and b.provider_booking_id is not null and b.provider_booking_id not like 'RC-MOCK%'
      and b.updated_at < now() - interval '3 minutes' ${patientId ? sql`and b.user_id = ${patientId}` : sql``}
    order by b.updated_at limit ${limit}`;
  await Promise.allSettled(rows.map(async ({ id }) => {
    const [row] = await bookingQuery(sql, id);
    if (row) await refreshFromLab(row);
  }));
  return rows.length;
}

labRoutes.post("/labs/bookings/:id/reschedule", async (c) => {
  const me = await requirePatient(c);
  const row = await ownedBooking(me.id, c.req.param("id"));
  const input = await body<{ collectionDate?: string; slotId?: string | number }>(c);
  checkPatientDay(String(input.collectionDate ?? ""));
  const saved = await moveBooking(row, String(input.collectionDate ?? ""), Number(input.slotId));
  // the new time, its guide and its reminders, as when the team moves it (the old reminders are dropped as moved)
  await notices.labBooked(sql, row.id, true).then(sendNow).catch((e) => console.error("lab moved notice", (e as Error).message));
  return ok(c, toLabBooking(saved), "Collection moved");
});

/** Moves a booked collection to another time (twice at most). */
export async function moveBooking(row: Row, date: string, slotId: number): Promise<Row> {
  if (row.status !== "BOOKED") fail(400, "This booking can no longer be moved here. Our team can help: message us in the app.");
  if ((row.reschedule_count ?? 0) >= MAX_RESCHEDULES) fail(400, "This booking has been moved twice, which is the most we can do. Our team can help: message us in the app.");
  const slot = await findSlot(date, slotId, row);
  await lab(rc.rescheduleBooking(row.provider_booking_id ?? "", date, slotId));
  await sql`update lab_bookings set slot_date = ${date}, slot_id = ${slotId}, slot_start = ${slot.startTime}, slot_end = ${slot.endTime},
    slot_time = ${slot.startTime}, reschedule_count = reschedule_count + 1, updated_at = now() where id = ${row.id}`;
  const [saved] = await bookingQuery(sql, row.id);
  return saved;
}

labRoutes.post("/labs/bookings/:id/cancel", async (c) => {
  const me = await requirePatient(c);
  const row = await ownedBooking(me.id, c.req.param("id"));
  const { reason } = await body<{ reason?: string }>(c);
  return ok(c, toLabBooking(await cancelBookingFor(row, String(reason ?? ""))), "Booking cancelled");
});

/** Cancels a held or booked collection. A held one that was the patient's first step puts them back at the start. */
export async function cancelBookingFor(row: Row, reason: string): Promise<Row> {
  const me = { id: row.user_id as number };
  if (row.status === "PAYMENT_PENDING") {
    // best effort: the lab drops an unconfirmed hold after 30 minutes anyway
    if (row.provider_booking_id)
      await rc.confirmBooking(row.provider_booking_id, false).catch((e) => console.error("release hold", row.id, e.message));
    const [e] = await sql`select lab_booking_id from eligibility where user_id = ${me.id}`;
    if (e?.lab_booking_id === row.id) await setEligibility(sql, me.id, { stage: "NOT_STARTED", lab_booking_id: null });
  } else if (row.status === "BOOKED") {
    await lab(rc.cancelBooking(row.provider_booking_id ?? "", reason));
    if (row.care_package_code && row.paid_at) await giveCreditBack(sql, me.id, row.id);
  } else {
    fail(400, "This booking can no longer be cancelled here. Our team can help: message us in the app.");
  }
  await sql`update lab_bookings set status = 'CANCELLED', updated_at = now() where id = ${row.id}`;
  const [saved] = await bookingQuery(sql, row.id);
  return saved;
}

// ponytail: kept until the web app that opens /api/files/lab-bookings/:id is live; then delete this route
labRoutes.get("/labs/bookings/:id/report", async (c) => {
  const me = await requirePatient(c);
  const row = await ownedBooking(me.id, c.req.param("id"));
  if (!row.report_path) fail(400, "The report is not ready yet.");
  return ok(c, { url: await signedUrl("reports", row.report_path, 600) });
});

/**
 * Walks a paid booking along the lab path as if Redcliffe had sent each step, ending with the placeholder
 * report: the patient's own simulate (mock mode) and the admin's (PILOT_LAB_SIMULATION) both use it.
 */
export async function simulateLab(row: Row, event: unknown): Promise<Row> {
  if (RANK[row.status] === undefined || row.status === "PAYMENT_PENDING") fail(400, "Pay for the booking first.");
  if (event === "SAMPLE_COLLECTED") {
    await sql`update lab_bookings set collector = ${sql.json({ name: "Ravi Kumar (pilot collector)", phone: "9000000000", trackingUrl: null })}
      where id = ${row.id}`;
    await applyLabEvent(row.id, "SAMPLE_COLLECTED", true);
  } else if (event === "REPORT_READY") {
    if (RANK[row.status] < RANK.SAMPLE_COLLECTED) await simulateLab(row, "SAMPLE_COLLECTED");
    await sql`update lab_bookings set tests = (select coalesce(jsonb_agg(t || '{"status":"COMPLETED"}'), '[]') from jsonb_array_elements(tests) t)
      where id = ${row.id}`;
    await applyLabEvent(row.id, "REPORT_READY", true);
  } else {
    fail(400, "event must be SAMPLE_COLLECTED or REPORT_READY.");
  }
  const [saved] = await bookingQuery(sql, row.id);
  return saved;
}

labRoutes.post("/labs/bookings/:id/simulate", async (c) => {
  if (rc.redcliffeLive()) fail(404, "This feature is not available.");
  const me = await requirePatient(c);
  const row = await ownedBooking(me.id, c.req.param("id"));
  const { event } = await body<{ event?: string }>(c);
  return ok(c, toLabBooking(await simulateLab(row, event)), "Simulated");
});

// ---------------------------------------------------------------- lab events (webhooks, simulation) and payment

export type LabEvent = "BOOKED" | "COLLECTOR_ASSIGNED" | "SAMPLE_COLLECTED" | "PROCESSING" | "REPORT_READY" | "CANCELLED";

/** Moves a booking forward (never backwards; a resample before the lab has the sample changes nothing) and updates eligibility. */
/** `simulated` (pilot dry runs only): the report is the placeholder PDF, never a download from the lab. */
export async function applyLabEvent(bookingId: string, event: LabEvent, simulated = false) {
  const [row] = await bookingQuery(sql, bookingId);
  if (!row) return;
  const current = RANK[row.status];
  if (current === undefined) return; // CANCELLED / EXPIRED stay put
  if (row.status === "PAYMENT_PENDING" && event !== "CANCELLED") return; // only a verified payment books a held time
  if (event !== "CANCELLED" && RANK[event] <= current) return;
  if (event === "BOOKED" && current > RANK.BOOKED && current < RANK.PROCESSING) return; // a resample before the lab has it changes nothing
  const forEligibility = Boolean(row.care_package_code);
  // "report ready" only once the PDF is in hand: until the lab has a real link the booking stays at the lab
  let approved: (number | null)[] = [];
  if (event === "REPORT_READY") {
    try {
      approved = await attachReport(row, forEligibility, simulated);
    } catch (e) {
      console.error("lab report not attached", bookingId, (e as Error).message);
      if (current < RANK.PROCESSING) await sql`update lab_bookings set status = 'PROCESSING', updated_at = now() where id = ${bookingId}`;
      return;
    }
  }
  await sql`update lab_bookings set status = ${event}, updated_at = now() where id = ${bookingId}`;
  if (event === "SAMPLE_COLLECTED" && forEligibility) await setEligibility(sql, row.user_id, { stage: "SAMPLE_COLLECTED" });
  // the report, or a cancelled collection, on WhatsApp (once each: the message is keyed on the booking)
  await notices.labEvent(bookingId, event).then(sendNow).catch((e) => console.error("lab notice", bookingId, (e as Error).message));
  // then, for our own lab's report, the review it approved by itself: book your consultation
  await sendNow(approved);
  // after the message (which is only for a paid booking): the payment goes back to being a credit
  if (event === "CANCELLED" && forEligibility && row.paid_at) await giveCreditBack(sql, row.user_id, bookingId);
}

/** Stores the lab's report; returns the "book your consultation" notice to send when it approved the review. */
async function attachReport(row: Row, forEligibility: boolean, simulated: boolean): Promise<(number | null)[]> {
  if (row.report_path) return [];
  let pdf: Uint8Array<ArrayBuffer>;
  if (!simulated && rc.redcliffeLive() && row.provider_booking_id && !String(row.provider_booking_id).startsWith("RC-MOCK")) {
    const url = await rc.reportUrl(row.provider_booking_id);
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`report download ${res.status}`);
    pdf = new Uint8Array(await res.arrayBuffer());
    // a lab error page can arrive with a 200; only a real PDF becomes the report
    if (sniff(pdf) !== "pdf") throw new Error("the lab's report link did not return a PDF");
  } else {
    pdf = placeholderPdf([
      "InRange pilot: sample lab report",
      `Booking ${row.id}  ·  ${row.package_name ?? row.lab_package_code}`,
      `Collected for ${row.person?.name ?? "the patient"} on ${isoDate(row.slot_date)}`,
      "",
      "This is a placeholder generated in pilot mode. No sample was tested.",
      "When the lab is connected, its own report replaces this file.",
    ]);
  }
  const path = `lab/${row.user_id}/${row.id}.pdf`;
  await uploadFile("reports", path, new Blob([pdf as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), "application/pdf").catch((e) => {
    if (!/exists/i.test(e.message)) throw e;
  });
  const [hash, meta] = [await sha256(pdf), (await readPdf(pdf)).meta];
  // the report, and for a care-package booking its approval, land together: a report is never in without its decision
  const messages = await sql.begin(async (tx) => {
    // a webhook and a refresh arriving together: only the first stores it (and approves it)
    const [first] = await tx`update lab_bookings set report_path = ${path}, updated_at = now() where id = ${row.id} and report_path is null returning id`;
    if (!first) return [];
    await tx`
      insert into reports (user_id, purpose, source, title, file_path, file_name, mime_type, size_bytes, lab_booking_id, review_status,
        report_date, sha256, file_meta)
      values (${row.user_id}, ${forEligibility ? "ELIGIBILITY" : "GENERAL"}, 'LAB', ${row.package_name ?? "Lab report"}, ${path},
        ${`${row.id}.pdf`}, 'application/pdf', ${pdf.byteLength}, ${row.id},
        ${forEligibility ? "UNDER_REVIEW" : null}, ${todayIST()}, ${hash}, ${tx.json(meta)})`;
    if (!forEligibility) return [];
    // Our own lab's report is approved by itself (client, 5 Dec 2026: "this approval process should just be
    // automated"): no admin, no note, the patient told to book exactly as when an admin approves. A report the patient
    // uploads still waits for a person (its date and authenticity need checking).
    await tx`insert into audit_log (patient_id, actor_id, action) values (${row.user_id}, null, 'Lab report approved automatically (our own lab)')`;
    return await decideReview(tx, row.user_id, "APPROVED", { labBookingId: row.id });
  });
  return messages;
}

/**
 * After a verified LAB_BOOKING payment: make the hold permanent at the lab (re-creating it if the hold
 * lapsed), mark it BOOKED and move eligibility to LAB_SCHEDULED with the consultation prepaid.
 * If the lab refuses, the payment stays PAID and the booking is flagged (needs_attention) for the care team.
 */
export async function fulfilLabBooking(tx: TransactionSql, bookingId: string, userId: number, onCredit = false) {
  const [row] = await tx`
    select b.*, a.line1, a.city, a.state, a.pincode, a.landmark, a.latitude, a.longitude
    from lab_bookings b left join addresses a on a.id = b.address_id where b.id = ${bookingId} for update of b`;
  if (!row || row.user_id !== userId) throw new Error(`lab booking ${bookingId} not found for payment`);
  if (RANK[row.status] >= 1) return; // already booked
  if (row.status === "CANCELLED") {
    // a hold that was cancelled meanwhile is never brought back. Money that just came in for it (a late payment)
    // is kept as a credit for the next booking.
    if (row.care_package_code && !onCredit) {
      await setEligibility(tx, userId, { path: "LAB_TEST", consultation_paid: true });
      await tx`update eligibility set lab_credit = true, lab_paid_at = coalesce(lab_paid_at, now()) where user_id = ${userId}`;
    }
    return;
  }
  let partnerId: string = row.provider_booking_id ?? "";
  let problem: string | null = null;
  try {
    await rc.confirmBooking(partnerId, true);
  } catch (first) {
    try {
      const again = await rc.createBooking({
        collectionDate: isoDate(row.slot_date) ?? "", slotId: row.slot_id, packageCode: row.lab_package_code, patient: row.person,
        clientRefId: row.id, address: {
          line: row.line1, line2: [row.city, row.state].filter(Boolean).join(", "), landmark: row.landmark ?? "",
          pincode: row.pincode ?? "", latitude: Number(row.latitude), longitude: Number(row.longitude),
        },
      });
      partnerId = again.partnerBookingId;
      await rc.confirmBooking(partnerId, true);
    } catch (second) {
      problem = `Paid but the lab refused: ${(first as Error).message} / ${(second as Error).message}`;
      console.error("lab confirm", bookingId, problem);
    }
  }
  if (problem && row.care_package_code) {
    // paid, but the lab will not confirm this time: the booking is closed and the payment stays as a credit, so the
    // patient (or the team, on a call) books another time at no charge
    await tx`update lab_bookings set status = 'CANCELLED', hold_expires_at = null, needs_attention = ${problem}, updated_at = now() where id = ${bookingId}`;
    await setEligibility(tx, userId, { path: "LAB_TEST", stage: "NOT_STARTED", lab_booking_id: null, consultation_paid: true });
    await tx`update eligibility set lab_credit = true, lab_paid_at = coalesce(lab_paid_at, now()) where user_id = ${userId}`;
    return;
  }
  await tx`update lab_bookings set status = ${problem ? row.status : "BOOKED"}, provider_booking_id = ${partnerId || null},
    paid_at = now(), hold_expires_at = null, needs_attention = ${problem}, updated_at = now() where id = ${bookingId}`;
  if (row.care_package_code) {
    await setEligibility(tx, userId, {
      path: "LAB_TEST", stage: "LAB_SCHEDULED", lab_booking_id: bookingId, consultation_paid: true,
    });
    // (a booking made on the credit claimed it already, in holdBooking; one paid for by itself leaves any credit alone)
    await tx`update eligibility set lab_paid_at = coalesce(lab_paid_at, now()) where user_id = ${userId}`;
  }
  // ponytail: an add-on (the cortisol test) is added to the lab booking by the team from Redcliffe's dashboard; send its
  // code with the package in createBooking once Redcliffe's production catalogue gives one, and drop this task
  const addOns = ((row.price?.addOns ?? []) as { name: string }[]).map((a) => a.name);
  if (addOns.length)
    await openTask(tx, {
      kind: "LAB_ADD_ON", priority: "HIGH", patientId: userId,
      title: `Add ${addOns.join(" and ")} to Redcliffe booking ${partnerId || bookingId}`,
      detail: `Paid for with the home blood test, collection on ${isoDate(row.slot_date) ?? "the booked day"}. Add it from the Redcliffe dashboard before the collection.`,
      dueAt: workingDue(new Date(), 2), dedupeKey: `lab-addon:${bookingId}`,
    });
}

/** A one-page PDF (Helvetica, ASCII) for pilot placeholder reports. */
function placeholderPdf(lines: string[]): Uint8Array<ArrayBuffer> {
  const esc = (s: string) => s.replace(/[^\x20-\x7e]/g, "-").replace(/[()\\]/g, "\\$&");
  const text = lines.map((l, i) => `BT /F1 ${i === 0 ? 16 : 11} Tf 56 ${780 - i * 24} Td (${esc(l)}) Tj ET`).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
