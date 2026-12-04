// Redcliffe Labs (home blood tests), API v2. LIVE when REDCLIFFE_API_KEY is set (REDCLIFFE_BASE_URL
// picks the host); otherwise MOCK: a fixed Delhi NCR catalogue, places, slots and "RC-MOCK-..." ids, so
// the whole lab flow works in the pilot. Functions answer InRange's shapes (src/types/labTest.ts).
// Field names sent to Redcliffe are exactly theirs (typos included); see src/server/redcliffe/ for the
// annotated reference client this is ported from.
import { env, live } from "../lib/env.ts";
import { sql } from "../lib/db.ts";

export const redcliffeLive = live.redcliffe;

/**
 * httpStatus null = refused before sending (bad input); the route answers 422 then, else 502.
 * `ours`: the message is our own wording (safe to show a patient) although it came after the lab answered.
 */
export class RedcliffeError extends Error {
  constructor(message: string, readonly httpStatus: number | null = null, readonly body: unknown = null, readonly ours = false) {
    super(message);
  }
}

export type LabPackage = {
  code: string; name: string; description: string; testCount: number; fastingNote: string; reportTime: string;
  forGender: "Both" | "Male" | "Female"; ageRange: { min: number; max: number } | null; price: number; listPrice: number;
  coveredByPlan: boolean;
};
export type LabPackageTests = { code: string; name: string; groups: { name: string; tests: string[] }[] };
export type LabPlace = { eloc: string; name: string; address: string; city: string; state: string; pincode: string };
export type LabSlot = { slotId: number; startTime: string; endTime: string; available: number };
export type NewPartnerBooking = {
  collectionDate: string; slotId: number; packageCode: string;
  patient: { name: string; age: number; gender: string; mobile: string; email: string };
  address: { line: string; line2: string; landmark: string; pincode: string; latitude: number; longitude: number };
  clientRefId: string;
};
export type PartnerBooking = { partnerBookingId: string; packageName: string; packagePrice: number; total: number; collectionCharge: number };
export type LabStage = "BOOKED" | "COLLECTOR_ASSIGNED" | "SAMPLE_COLLECTED" | "PROCESSING" | "REPORT_READY" | "CANCELLED";
export type Collector = { name: string; phone: string; trackingUrl: string | null; journey?: "ON_THE_WAY" | "ARRIVED" | null };
export type PartnerStatus = {
  /** where the lab says the booking is (center-get-booking booking_status), null when it says nothing we know */
  stage: LabStage | null;
  collector: Collector | null;
  tests: { code: string; name: string; status: "PENDING" | "COMPLETED" | "REJECTED" | "DISMISSED" }[];
};

// ---------------------------------------------------------------- HTTP (live)

async function call<T>(method: "GET" | "POST", path: string, opts: { query?: Record<string, unknown>; body?: unknown } = {}): Promise<T> {
  const url = new URL(env.redcliffeBaseUrl.replace(/\/+$/, "") + path);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    method,
    headers: { key: env.redcliffeApiKey, "Content-Type": "application/json" },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    signal: AbortSignal.timeout(15_000),
  }).catch((e) => { throw new RedcliffeError(`The lab could not be reached: ${e instanceof Error ? e.message : e}`, 503); });
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch {
    throw new RedcliffeError(`The lab answered HTTP ${res.status} with a non-JSON body`, res.status, text.slice(0, 300));
  }
  const failure = failureMessage(body);
  if (failure) throw new RedcliffeError(failure, res.status, body);
  if (!res.ok) throw new RedcliffeError(`The lab answered HTTP ${res.status}`, res.status, body);
  return body as T;
}

/** Redcliffe's failure shapes: status false/"failure"/"error", {errors}, {error}, {detail}. */
function failureMessage(body: unknown): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const r = body as Record<string, unknown>;
  const said = typeof r.message === "string" && r.message ? r.message : null;
  if (r.status === false || (typeof r.status === "string" && /^(fail|error)/i.test(r.status))) return said ?? "The lab reported a failure";
  if (Array.isArray(r.errors)) return r.errors.join("; ") || "The lab reported a failure";
  if (typeof r.error === "string") return r.error;
  if (typeof r.detail === "string") return r.detail;
  return null;
}

const todayIST = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

// ---------------------------------------------------------------- mock data

type MockPackage = LabPackage & { groups: { name: string; tests: string[] }[] };
const pkg = (code: string, name: string, description: string, price: number, listPrice: number, fasting: string,
  forGender: LabPackage["forGender"], groups: MockPackage["groups"]): MockPackage => ({
  code, name, description, price, listPrice, fastingNote: fasting, reportTime: "Within 24-48 hrs.", forGender,
  ageRange: { min: 18, max: 99 }, coveredByPlan: false, groups,
  testCount: groups.reduce((n, g) => n + g.tests.length, 0),
});

const MOCK_PACKAGES: MockPackage[] = [
  pkg("MD028", "Metabolic Health Panel", "The blood tests a doctor reads before a first metabolic consultation.", 1299, 2499,
    "8-10 Hrs Fasting Required", "Both", [
      { name: "Diabetes", tests: ["HbA1c", "Fasting Blood Sugar", "Estimated Average Glucose"] },
      { name: "Lipid Profile", tests: ["Total Cholesterol", "HDL Cholesterol", "LDL Cholesterol", "Triglycerides", "VLDL Cholesterol"] },
      { name: "Liver Function", tests: ["SGOT (AST)", "SGPT (ALT)", "Bilirubin Total", "Alkaline Phosphatase"] },
      { name: "Kidney Function", tests: ["Creatinine", "Urea", "Uric Acid", "eGFR"] },
      { name: "Thyroid", tests: ["TSH"] },
    ]),
  pkg("MD031", "Diabetes Check", "Blood sugar control over the last three months.", 499, 899, "8-10 Hrs Fasting Required", "Both", [
    { name: "Diabetes", tests: ["HbA1c", "Fasting Blood Sugar", "Estimated Average Glucose"] },
  ]),
  pkg("MD034", "Lipid and Liver Panel", "Cholesterol, triglycerides and liver enzymes.", 799, 1399, "10-12 Hrs Fasting Required", "Both", [
    { name: "Lipid Profile", tests: ["Total Cholesterol", "HDL Cholesterol", "LDL Cholesterol", "Triglycerides"] },
    { name: "Liver Function", tests: ["SGOT (AST)", "SGPT (ALT)", "GGT", "Albumin"] },
  ]),
  pkg("MD040", "Thyroid Profile", "Thyroid hormones (T3, T4 and TSH).", 449, 799, "", "Both", [
    { name: "Thyroid", tests: ["T3 Total", "T4 Total", "TSH"] },
  ]),
  pkg("MD045", "PCOS Panel", "Hormones a doctor checks for PCOS.", 1599, 2899, "", "Female", [
    { name: "Hormones", tests: ["LH", "FSH", "Prolactin", "Testosterone Total", "DHEA-S"] },
    { name: "Diabetes", tests: ["Fasting Blood Sugar", "Fasting Insulin"] },
  ]),
];

const MOCK_PLACES: (LabPlace & { latitude: number; longitude: number })[] = [
  { eloc: "MMI0A1", name: "DLF Phase 3", address: "DLF Phase 3, Gurugram, Haryana", city: "Gurugram", state: "Haryana", pincode: "122002", latitude: 28.4933, longitude: 77.0937 },
  { eloc: "MMI0A2", name: "Sector 56", address: "Sector 56, Gurugram, Haryana", city: "Gurugram", state: "Haryana", pincode: "122011", latitude: 28.4237, longitude: 77.1035 },
  { eloc: "MMI0B1", name: "Hauz Khas", address: "Hauz Khas, New Delhi, Delhi", city: "New Delhi", state: "Delhi", pincode: "110016", latitude: 28.5494, longitude: 77.2001 },
  { eloc: "MMI0B2", name: "Vasant Kunj", address: "Vasant Kunj, New Delhi, Delhi", city: "New Delhi", state: "Delhi", pincode: "110070", latitude: 28.5293, longitude: 77.1530 },
  { eloc: "MMI0B3", name: "Greater Kailash II", address: "Greater Kailash II, New Delhi, Delhi", city: "New Delhi", state: "Delhi", pincode: "110048", latitude: 28.5311, longitude: 77.2420 },
  { eloc: "MMI0B4", name: "Connaught Place", address: "Connaught Place, New Delhi, Delhi", city: "New Delhi", state: "Delhi", pincode: "110001", latitude: 28.6315, longitude: 77.2167 },
  { eloc: "MMI0C1", name: "Sector 62", address: "Sector 62, Noida, Uttar Pradesh", city: "Noida", state: "Uttar Pradesh", pincode: "201309", latitude: 28.6270, longitude: 77.3725 },
  { eloc: "MMI0C2", name: "Indirapuram", address: "Indirapuram, Ghaziabad, Uttar Pradesh", city: "Ghaziabad", state: "Uttar Pradesh", pincode: "201014", latitude: 28.6415, longitude: 77.3711 },
];

// ponytail: a bounding box around Delhi NCR stands in for Redcliffe's serviceability map in mock mode
const inNcr = (lat: number, lng: number) => lat > 28.2 && lat < 28.95 && lng > 76.8 && lng < 77.6;

const mockPackage = (code: string) => {
  const found = MOCK_PACKAGES.find((p) => p.code === code);
  if (!found) throw new RedcliffeError("That test package is not offered.");
  return found;
};

// ---------------------------------------------------------------- input checks (Redcliffe's own limits)

const ensure = (ok: boolean, message: string) => { if (!ok) throw new RedcliffeError(message); };

export function checkCollectionDate(date: string) {
  ensure(/^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)), "Choose a collection day.");
  const today = todayIST();
  const last = new Date(`${today}T00:00:00Z`);
  last.setUTCDate(last.getUTCDate() + 4);
  ensure(date >= today && date <= last.toISOString().slice(0, 10), "Collections can be booked from today up to 4 days ahead. Choose another day.");
}

export function checkPatient(p: NewPartnerBooking["patient"]) {
  ensure(/^[A-Za-z ]{3,30}$/.test(p.name.trim()), "The name must be 3 to 30 letters.");
  ensure(Number.isInteger(p.age) && p.age > 0 && p.age <= 120, "Enter the age in whole years.");
  ensure(/^(male|female)$/i.test(p.gender), "Please choose Male or Female.");
  ensure(/^[6-9]\d{9}$/.test(p.mobile), "Enter a 10-digit mobile number.");
  ensure(/^\S+@\S+\.\S+$/.test(p.email.trim()), "Enter a valid email address.");
}

// ---------------------------------------------------------------- packages

type RcPackagePage = {
  links: { next: string | null };
  data: { name: string; description: string; recommended_gender: string; recommended_age: string; tat_time: string;
    fasting_time: string; code: string | null; parameters?: number; parameter?: number; package_center_prices: { package_price: number; offer_price: number } }[];
};

let packageCache: { at: number; list: LabPackage[] } | null = null;

export async function listPackages(): Promise<LabPackage[]> {
  if (!redcliffeLive()) return MOCK_PACKAGES.map(({ groups: _g, ...p }) => p);
  if (packageCache && Date.now() - packageCache.at < 10 * 60_000) return packageCache.list;
  const list: LabPackage[] = [];
  for (let page = 1; page <= 20; page++) {
    const body = await call<RcPackagePage>("GET", "/api/external/v2/center-package-data/", { query: { search: "", page } });
    for (const p of body.data ?? []) {
      if (!p.code) continue; // staging lists a test with code null; it cannot be booked
      const [min, max] = String(p.recommended_age ?? "").split("-").map(Number);
      const gender = String(p.recommended_gender ?? "").toLowerCase();
      list.push({
        code: p.code, name: p.name, description: p.description ?? "", testCount: p.parameter ?? p.parameters ?? 0, // the API sends "parameter"; the doc says "parameters"
        fastingNote: p.fasting_time ?? "", // the app words it (src/lib/format/labPackage.ts)
        reportTime: p.tat_time ?? "", forGender: gender === "male" ? "Male" : gender === "female" ? "Female" : "Both",
        ageRange: Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null,
        price: p.package_center_prices?.offer_price ?? 0, listPrice: p.package_center_prices?.package_price ?? 0, coveredByPlan: false,
      });
    }
    if (!body.links?.next) break;
  }
  packageCache = { at: Date.now(), list };
  return list;
}

export async function findPackage(code: string): Promise<LabPackage> {
  const found = (await listPackages()).find((p) => p.code === code);
  if (!found) throw new RedcliffeError("That test package is not offered.");
  return found;
}

export async function packageTests(code: string): Promise<LabPackageTests> {
  if (!redcliffeLive()) {
    const p = mockPackage(code);
    return { code: p.code, name: p.name, groups: p.groups };
  }
  const body = await call<{ code: string; name: string; data: { name: string; package_detail: { name: string }[] }[] }>(
    "GET", "/api/external/v2/package-parameter-data/", { query: { code } });
  // names arrive with stray bytes ("ProlactinÊ( Pituitary gland)") and loose spacing
  const clean = (n: string) => String(n ?? "").replace(/[^\x20-\x7E]/g, " ").replace(/\s*\(\s*/g, " (").replace(/\s*\)/g, ")")
    .replace(/\s+,/g, ",").replace(/\*+/g, "").replace(/\s+/g, " ").trim();
  return {
    code: body.code ?? code, name: clean(body.name ?? ""),
    groups: (body.data ?? []).map((g) => ({ name: clean(g.name), tests: (g.package_detail ?? []).map((t) => clean(t.name)).filter(Boolean) })),
  };
}

// ---------------------------------------------------------------- places, serviceability, slots

// ---- mock-mode places: real Indian addresses from Photon (OpenStreetMap), cached so an eloc resolves
// ponytail: Photon's public instance (fair use, no key). Point PHOTON_URL at a self-hosted one if pilot traffic grows.
const PHOTON_URL = "https://photon.komoot.io";
type PhotonFeature = { properties: Record<string, string | undefined>; geometry: { coordinates: [number, number] } };

const uniq = (parts: (string | undefined)[]) => {
  const seen = new Set<string>();
  return parts.map((x) => x?.trim()).filter((x): x is string => {
    if (!x || seen.has(x.toLowerCase())) return false;
    seen.add(x.toLowerCase());
    return true;
  });
};

async function photon(path: string, params: Record<string, string | number>): Promise<PhotonFeature[]> {
  const url = `${PHOTON_URL}${path}?` + new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const res = await fetch(url, { headers: { "User-Agent": "InRange-pilot/0.1" }, signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`Photon ${res.status}`);
  return ((await res.json()).features ?? []).filter((f: PhotonFeature) => f.properties.countrycode === "IN");
}

/** Maps Photon features to places and caches each one's point under a fresh 6-character eloc. */
async function cachePlaces(features: PhotonFeature[]): Promise<LabPlace[]> {
  const places: (LabPlace & { latitude: number; longitude: number })[] = [];
  for (const f of features) {
    const p = f.properties;
    // OSM's "district" in Indian cities is often a sector or ward, so the county comes first
    const city = p.city ?? p.town ?? p.county ?? p.district ?? "";
    const street = p.housenumber && p.street ? `${p.housenumber} ${p.street}` : p.street;
    const name = p.name ?? street ?? city;
    const address = uniq([name, street, p.locality, p.district, city, p.state]).join(", ");
    if (!name || places.some((x) => x.address === address)) continue;
    const eloc = "P" + Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
    places.push({ eloc, name, address, city, state: p.state ?? "", pincode: [p.postcode, p.name].find((x) => /^\d{6}$/.test(x ?? "")) ?? "",
      longitude: f.geometry.coordinates[0], latitude: f.geometry.coordinates[1] });
  }
  if (places.length)
    await sql`insert into place_cache ${sql(places.map(({ eloc, latitude, longitude, ...place }) =>
      ({ eloc, latitude, longitude, place: sql.json({ eloc, ...place }) })))} on conflict (eloc) do nothing`;
  return places.map(({ latitude: _a, longitude: _b, ...p }) => p);
}

// Last resort when Photon is down: what the person typed, in each NCR city ("MQ" + city index + 3 chars).
const MOCK_CITIES = [
  { city: "Gurugram", state: "Haryana", pincode: "122002", latitude: 28.4595, longitude: 77.0266 },
  { city: "New Delhi", state: "Delhi", pincode: "110001", latitude: 28.6139, longitude: 77.2090 },
  { city: "Noida", state: "Uttar Pradesh", pincode: "201301", latitude: 28.5355, longitude: 77.3910 },
  { city: "Ghaziabad", state: "Uttar Pradesh", pincode: "201001", latitude: 28.6692, longitude: 77.4538 },
  { city: "Faridabad", state: "Haryana", pincode: "121001", latitude: 28.4089, longitude: 77.3178 },
];

function typedPlaces(q: string): LabPlace[] {
  const name = q.replace(/\s+/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase()).slice(0, 80);
  const tag = Array.from(name.toLowerCase()).reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 46656, 7).toString(36).padStart(3, "0");
  return MOCK_CITIES.map((c, i) => ({
    eloc: `MQ${i}${tag}`, name, address: `${name}, ${c.city}, ${c.state}`, city: c.city, state: c.state, pincode: c.pincode,
  }));
}

export type Bias = { latitude: number; longitude: number } | null;

export async function searchPlaces(query: string, bias: Bias = null): Promise<LabPlace[]> {
  const q = query.trim();
  if (!q) return [];
  if (!redcliffeLive()) {
    const words = q.toLowerCase().split(/\s+/);
    const known = MOCK_PLACES.filter((p) => words.every((w) => `${p.name} ${p.address} ${p.pincode}`.toLowerCase().includes(w)))
      .map(({ latitude: _a, longitude: _b, ...p }) => p);
    try {
      const found = await cachePlaces(await photon("/api/", {
        q, limit: 10, lang: "en", bbox: "68.1,6.5,97.5,35.7", ...(bias ? { lat: bias.latitude, lon: bias.longitude } : {}),
      }));
      return found.length ? found : known;
    } catch (e) {
      console.error("photon search", e);
      return q.length >= 3 ? [...known, ...typedPlaces(q)] : known;
    }
  }
  try {
    // the doc shows { results: [{ ..., address: {...} }] }; the API answers { data: [{ eloc, placeName, placeAddress }] }
    type RcPlace = { eloc: string; placeName: string; placeAddress: string; address?: Record<string, string> };
    const body = await call<{ data?: RcPlace[]; results?: RcPlace[] }>(
      "GET", "/api/partner/v2/get-partner-location-2-eloc/", { query: { place_query: q } });
    return (body.data ?? body.results ?? []).filter((r) => r.eloc?.trim()).map((r) => {
      // placeAddress reads "Sector 16A, Noida, Uttar Pradesh, 201301": ..., city, state, pincode
      const parts = String(r.placeAddress ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      const pin = parts.at(-1)?.match(/^\d{6}$/) ? parts.pop()! : "";
      return {
        eloc: r.eloc.trim(), name: r.placeName, address: uniq([r.placeName, ...parts, pin]).join(", "),
        city: r.address?.city ?? parts.at(-2) ?? "", state: r.address?.state ?? parts.at(-1) ?? "",
        pincode: r.address?.pincode ?? pin,
      };
    });
  } catch (e) {
    if (e instanceof RedcliffeError && /no record/i.test(e.message)) return [];
    throw e;
  }
}

/** For "Use my current location": the place at a point, from Photon (Redcliffe has no reverse lookup). */
export async function reversePlace(latitude: number, longitude: number): Promise<LabPlace | null> {
  ensure(Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180,
    "That location is not valid.");
  const [place] = await cachePlaces(await photon("/reverse", { lat: latitude, lon: longitude, lang: "en" }));
  if (!place) return null;
  // keep where the person stands, not the street's centre point
  await sql`update place_cache set latitude = ${latitude}, longitude = ${longitude} where eloc = ${place.eloc}`;
  return place;
}

export async function coordinates(eloc: string): Promise<{ latitude: number; longitude: number }> {
  const id = eloc.trim();
  ensure(/^[A-Za-z0-9]{6}$/.test(id), "That place is not valid. Search again.");
  // our own cached places (Photon, "P" + lowercase) resolve locally; Redcliffe's elocs are upper case
  if (!redcliffeLive() || /^P[a-z0-9]{5}$/.test(id)) {
    const [cached] = id.startsWith("P") ? await sql`select latitude, longitude from place_cache where eloc = ${id}` : [];
    const p = cached ?? MOCK_PLACES.find((m) => m.eloc === id) ?? (id.startsWith("MQ") ? MOCK_CITIES[Number(id[2])] : undefined);
    if (!p) throw new RedcliffeError("That place is not valid. Search again.");
    return { latitude: p.latitude, longitude: p.longitude };
  }
  // an unknown eloc answers HTTP 500 {"error": "Server Error (500)"}
  const body = await call<{ latitude: number | string; longitude: number | string }>(
    "GET", "/api/partner/v2/get-partner-loc-2-eloc/", { query: { eloc: id } })
    .catch((e) => { if (e instanceof RedcliffeError && e.httpStatus === 500) throw new RedcliffeError("That place is not valid. Search again."); throw e; });
  if (body.latitude === "" || body.longitude === "") throw new RedcliffeError("That place is not valid. Search again.", 200, body, true);
  return { latitude: Number(body.latitude), longitude: Number(body.longitude) };
}

export async function serviceability(latitude: number, longitude: number): Promise<{ serviceable: boolean; message: string }> {
  ensure(Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180,
    "That location is not valid.");
  if (!redcliffeLive())
    return inNcr(latitude, longitude)
      ? { serviceable: true, message: "Home collection is available here." }
      : { serviceable: false, message: "Home collection is not available here yet. The pilot covers Delhi NCR." };
  try {
    const body = await call<{ message: string }>("GET", "/api/center/v2/is-location-serviceable/", { query: { longitude, latitude } });
    return { serviceable: true, message: body.message ?? "Home collection is available here." };
  } catch (e) {
    // outside coverage: 4xx "Location is non-serviceable", or (staging, far away) HTTP 500 {"error": "Server Error (500)"}
    if (e instanceof RedcliffeError && e.httpStatus !== null && (e.httpStatus < 500 || /server error/i.test(e.message)))
      return { serviceable: false, message: "Home collection is not available here yet." };
    throw e;
  }
}

export async function slots(date: string, latitude: number, longitude: number): Promise<LabSlot[]> {
  checkCollectionDate(date);
  if (!redcliffeLive()) {
    // one-hour windows 06:00 to 18:00; today, anything starting within 2 hours is closed
    const nowHour = date === todayIST() ? new Date(Date.now() + 5.5 * 3600_000).getUTCHours() + 2 : -1;
    return Array.from({ length: 12 }, (_, i) => {
      const h = 6 + i;
      const pad = (n: number) => String(n).padStart(2, "0");
      return { slotId: h, startTime: `${pad(h)}:00`, endTime: `${pad(h + 1)}:00`, available: h > nowHour ? 3 : 0 };
    });
  }
  const body = await call<{ results?: RcSlot[]; data?: RcSlot[] }>("GET", "/api/booking/v2/get-time-slot-list/", {
    query: { collection_date: date, latitude, longitude },
  });
  const list = body.results ?? body.data;
  // a reply without a slot list is the lab's change, not "no times": say so instead of showing an empty day
  if (!Array.isArray(list))
    throw new RedcliffeError(`The lab sent no list of times (it sent ${Object.keys(body ?? {}).join(", ") || "nothing"})`, 502, body);
  return list.map((s) => ({
    slotId: s.id, startTime: s.format_24_hrs.start_time.slice(0, 5), endTime: s.format_24_hrs.end_time.slice(0, 5), available: s.available_slot,
  })).sort((a, b) => a.startTime.localeCompare(b.startTime)); // the lab lists them out of order
}
type RcBooking = Record<string, unknown> & { phlebo_detail?: unknown; phlebo_details?: unknown; phlebo?: unknown };
type RcSlot = { id: number; available_slot: number; format_24_hrs: { start_time: string; end_time: string } };

// ---------------------------------------------------------------- bookings

/** Redcliffe requires a landmark; the patient may leave it out (agreed with Redcliffe), so the address stands in. */
export const landmarkFor = (a: { landmark?: string | null; line: string; line2: string }) =>
  (a.landmark ?? "").trim() || [a.line, a.line2].map((x) => x.trim()).filter(Boolean).join(", ").slice(0, 200);

/** A TEMPORARY booking: Redcliffe locks the slot for 30 minutes until confirmBooking(id, true). */
export async function createBooking(b: NewPartnerBooking): Promise<PartnerBooking> {
  checkCollectionDate(b.collectionDate);
  ensure(Number.isInteger(b.slotId) && b.slotId > 0, "Choose a collection time.");
  checkPatient(b.patient);
  ensure(b.address.line.trim() !== "", "The address needs a street line.");
  ensure(/^\d{6}$/.test(b.address.pincode), "The address needs a 6-digit pincode.");
  ensure(Number.isFinite(b.address.latitude) && Number.isFinite(b.address.longitude), "Pick this address on the map first.");
  if (!redcliffeLive()) {
    const p = mockPackage(b.packageCode);
    return { partnerBookingId: `RC-MOCK-${100000 + Math.floor(Math.random() * 900000)}`, packageName: p.name, packagePrice: p.price, total: p.price, collectionCharge: 0 };
  }
  const gender = b.patient.gender.toLowerCase();
  const body = await call<{
    booking_id?: number; message?: string; packages?: { name: string }[];
    discounted_price?: { total_price_package: number; final_total_price: number; phlebo_cost: number };
  }>("POST", "/api/external/v2/center-create-booking/", {
    body: {
      booking_date: todayIST(), collection_date: b.collectionDate, collection_slot: b.slotId, package_code: [b.packageCode],
      customer_name: b.patient.name.trim(), customer_age: b.patient.age, customer_gender: gender,
      customer_email: b.patient.email.trim(), customer_phonenumber: b.patient.mobile,
      customer_altphonenumber: b.patient.mobile, customer_whatsapppnumber: b.patient.mobile, // sic, three p's
      customer_address: b.address.line, address_line2: b.address.line2, customer_landmark: landmarkFor(b.address),
      pincode: b.address.pincode, customer_latitude: b.address.latitude, customer_longitude: b.address.longitude,
      is_credit: true, client_refid: b.clientRefId, reference_data: b.clientRefId, additional_member: [],
    },
  });
  // a full slot comes back as status "Sucess" with a message and no booking
  // what the lab said is in `body` for the log; the patient reads our own line
  if (typeof body.booking_id !== "number") throw new RedcliffeError("That time is no longer free. Please choose another.", 200, body, true);
  const d = body.discounted_price;
  return {
    partnerBookingId: String(body.booking_id), packageName: body.packages?.[0]?.name ?? b.packageCode,
    packagePrice: d?.total_price_package ?? 0, total: d?.final_total_price ?? 0, collectionCharge: d?.phlebo_cost ?? 0,
  };
}

/**
 * Redcliffe's booking status in words (center-get-booking booking_status, a webhook's customer_status),
 * as seen on staging: order booked, phlebo assigned, sample collected, sample received, reports sent.
 */
export function stageFromWords(words: unknown): LabStage | null {
  const w = String(words ?? "").toLowerCase();
  if (!w) return null;
  if (/cancel/.test(w)) return "CANCELLED";
  if (/report(s)? (sent|ready|generated|consolidated)|consolidat/.test(w)) return "REPORT_READY";
  if (/sample (received|synced|sync)|processing|partial report|in lab|resample collected/.test(w)) return "PROCESSING";
  if (/sample collected|pickup (done|complete)|picked/.test(w)) return "SAMPLE_COLLECTED";
  if (/phlebo (assigned|started|reached|arrived)|assigned/.test(w)) return "COLLECTOR_ASSIGNED";
  if (/order booked|confirmed|booked|rescheduled|resample/.test(w)) return "BOOKED";
  return null;
}

const partnerNumber = (id: string) => {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) throw new RedcliffeError("This booking has no lab reference yet.");
  return n;
};

/** true after payment makes the hold permanent; false releases it. No-op for mock bookings. */
export async function confirmBooking(partnerId: string, isConfirmed: boolean): Promise<void> {
  if (!redcliffeLive() || partnerId.startsWith("RC-MOCK")) return;
  const booking_id = partnerNumber(partnerId);
  if (isConfirmed) {
    await call("POST", "/api/external/v2/center-confirm-booking/", { body: { booking_id, is_confirmed: true } });
    return;
  }
  // releasing a hold: is_confirmed false answers HTTP 500 on staging (Nov 2026, every form tried), while
  // update-booking "cancelled" releases it; the documented call stays as the fallback
  await call("POST", "/api/external/v2/center-update-booking/", { body: { booking_id, booking_status: "cancelled", remark: "Hold released before payment" } })
    .catch(() => call("POST", "/api/external/v2/center-confirm-booking/", { body: { booking_id, is_confirmed: false } }));
}

export async function rescheduleBooking(partnerId: string, date: string, slotId: number): Promise<void> {
  checkCollectionDate(date);
  ensure(Number.isInteger(slotId) && slotId > 0, "Choose a collection time.");
  if (!redcliffeLive() || partnerId.startsWith("RC-MOCK")) return;
  await call("POST", "/api/external/v2/center-update-booking/", {
    body: { booking_id: partnerNumber(partnerId), booking_status: "rescheduled", remark: "Patient asked for a new time", collection_date: date, collection_slot: slotId },
  });
}

export async function cancelBooking(partnerId: string, reason: string): Promise<void> {
  if (!redcliffeLive() || partnerId.startsWith("RC-MOCK")) return;
  await call("POST", "/api/external/v2/center-update-booking/", {
    body: { booking_id: partnerNumber(partnerId), booking_status: "cancelled", remark: reason.trim() || "Cancelled by the patient" },
  });
}

/** Collector and per-test status. Mock bookings keep what the database already has. */
export async function bookingStatus(partnerId: string): Promise<PartnerStatus | null> {
  if (!redcliffeLive() || partnerId.startsWith("RC-MOCK")) return null;
  const id = partnerNumber(partnerId);
  const [bookings, tracking, tests] = await Promise.all([
    // the doc says { data: [...] } at center-get-booking; the API redirects without the slash and answers a bare array
    call<RcBooking[] | { data?: RcBooking[] }>("GET", "/api/external/v2/center-get-booking/", { query: { booking_id: id } }).catch(() => []),
    call<{ data?: { tracking_link?: string } }>("GET", "/api/external/v2/corporate-phlebo-tracking/", { query: { booking_id: id } }).catch(() => ({ data: undefined })),
    call<{ data?: Record<string, string[]> }>("GET", "/api/external/v2/booking-test-status/", { query: { booking_id: id } }).catch(() => ({ data: undefined })),
  ]);
  const b = (Array.isArray(bookings) ? bookings : bookings.data ?? [])[0];
  // staging fills phlebo_details { phlebo_name, phlebo_contact } (and phlebo { name, id }); the doc shows phlebo_detail { name, contact }
  const raw = [b?.phlebo_detail, b?.phlebo_details, b?.phlebo].find((x) => x && typeof x === "object" && Object.keys(x).length) as Record<string, unknown> | undefined;
  const phlebo = raw ? {
    name: String(raw.phlebo_name ?? raw.name ?? raw.fullname ?? "Your collector"),
    contact: String(raw.phlebo_contact ?? raw.contact ?? raw.phonenumber ?? raw.mobile ?? ""),
  } : null;
  const t: Record<string, string[] | undefined> = tests.data ?? {};
  const list = (codes: string[] | undefined, status: PartnerStatus["tests"][number]["status"]) =>
    (codes ?? []).map((code) => ({ code, name: code, status }));
  return {
    stage: stageFromWords(b?.booking_status),
    collector: phlebo ? { name: phlebo.name, phone: phlebo.contact, trackingUrl: tracking.data?.tracking_link ?? null } : null,
    tests: [...list(t.pending_tests, "PENDING"), ...list(t.completed_tests, "COMPLETED"), ...list(t.rejected_tests, "REJECTED"), ...list(t.dismissed_tests, "DISMISSED")],
  };
}

/** A fresh link to the consolidated report PDF (Redcliffe's links expire). */
export async function reportUrl(partnerId: string): Promise<string> {
  // the doc says "Report_url"; the API sends "report_url", and "no report" until it is ready
  const body = await call<{ report_url?: string; Report_url?: string }>("GET", `/api/external/v2/get-consolidated-report/${partnerNumber(partnerId)}/`);
  const url = body.report_url ?? body.Report_url ?? "";
  if (!/^https?:\/\//.test(url)) throw new RedcliffeError("The report is not ready yet.", 200, body, true);
  return url;
}

/** Every value on a finished report with the lab's own reference range (get-digital-report); [] in mock mode. */
export async function reportValues(partnerId: string): Promise<{ name: string; value: string; unit: string; low: string; high: string; lowMale: string; highMale: string }[]> {
  if (!redcliffeLive()) return [];
  type Entry = { test_values?: { value?: string; test_parameter?: Record<string, string> }[] };
  const body = await call<Entry[] | { data?: Entry[] }>("GET", `/api/external/v2/get-digital-report/${partnerNumber(partnerId)}`);
  const entries = Array.isArray(body) ? body : body?.data ?? [];
  return entries.flatMap((e) => e.test_values ?? []).map((t) => ({
    name: String(t.test_parameter?.name ?? ""), value: String(t.value ?? ""), unit: String(t.test_parameter?.unit ?? ""),
    low: String(t.test_parameter?.lower_bound_female ?? ""), high: String(t.test_parameter?.upper_bound_female ?? ""),
    lowMale: String(t.test_parameter?.lower_bound_male ?? ""), highMale: String(t.test_parameter?.upper_bound_male ?? ""),
  }));
}

export function mockTests(code: string): PartnerStatus["tests"] {
  const p = MOCK_PACKAGES.find((m) => m.code === code);
  return (p?.groups ?? []).flatMap((g) => g.tests).map((name, i) => ({ code: `${code}-${i + 1}`, name, status: "PENDING" as const }));
}
