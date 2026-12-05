// The people on the cards a WhatsApp message carries as its image (the web app draws them: src/app/card). Public,
// no sign-in, because Meta fetches the card: only what the card shows, only for people still active, 404 otherwise.
// Mounted at /api. docs/backend/whatsapp.md.
//   GET /cards/doctor/:id       the doctor on the consultation booked message
//   GET /cards/counsellor/:id   the salesperson ("counsellor" to patients) on the counsellor's introduction
import { Hono } from "hono";
import { sql } from "../lib/db.ts";
import { fail, ok } from "../lib/http.ts";

export const cardRoutes = new Hono();

/** A positive whole number, else 0: a card that cannot exist answers the same 404 as one that does not. */
const id = (v: string) => (/^\d{1,9}$/.test(v) ? Number(v) : 0);

cardRoutes.get("/cards/doctor/:id", async (c) => {
  const [d] = await sql`
    select full_name as name, qualification, specialization, registration_no as "registrationNo", council, experience,
      languages, about, photo_url as "photoUrl", patients_treated as "patientsTreated"
    from doctors where id = ${id(c.req.param("id"))} and active`;
  return d ? ok(c, d) : fail(404, "That card was not found.");
});

cardRoutes.get("/cards/counsellor/:id", async (c) => {
  const [s] = await sql`
    select full_name as name, photo_url as "photoUrl", title, experience, patients_served as "patientsServed", about,
      helps_with as "helpsWith"
    from salespeople where id = ${id(c.req.param("id"))} and active and coalesce(photo_url, '') <> ''`; // a card is public only once it is made: no listing the team by counting ids
  return s ? ok(c, s) : fail(404, "That card was not found.");
});
