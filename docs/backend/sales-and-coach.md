# Sales panel, coach panel, payment links and calls

Built from the client call of 23 Nov 2026. Code: `supabase/functions/api/routes/sales.ts`, `coach.ts`,
`adminSales.ts`, `lib/paymentLinks.ts`, `lib/callLinks.ts`; migration `20261123000400`. Deployed check:
`supabase/tests/sales_coach_journey.py`.

## Who reaches what

| Role | Signs in to | Reaches |
| --- | --- | --- |
| PATIENT | `/patient-dashboard` | their own data only |
| DOCTOR | `/doctor-dashboard` | patients on whose care team they are |
| SALES | `/sales` | the patients assigned to them (`patient_profiles.salesperson_id`): contact, doctor and coach names, calls, the current prescription's diagnosis and medicine names, the plan, payment links, their lab values for the range report (3 Dec 2026), their blood reports and the booking of their home blood test (4 Dec 2026). Never the doctor's notes, a prescription PDF or other patients |
| COACH | `/coach` | the patients they coach (`coach_id` or `fitness_coach_id`): the plan, the current prescription (read only), the diet chart or exercise plan, calls, remarks, their tasks. Never a sale, a payment or a prescription to write |
| SALES, sales lead | `/sales` | every lead, and gives a lead to another salesperson (`salespeople.manager`, below) |
| ADMIN | `/admin` | everything, from the admin area (with "real data only", no test account: Access, below) |

- The API decides on every call (`requireUser` plus each route's own scope); the web shells (`StaffShell`) only keep
  the screens apart. A patient who is not yours answers 404, never 403, so nothing says they exist.
- A salesperson is a row in `salespeople` with a `users` row of role SALES (`salespeople.user_id`). Admin adds the
  mobile number; it must be nobody else's. Taken off the team: every session ends at once and the panel refuses them.
- Staff sessions last 12 hours. Every look at a patient is written to `audit_log`.

## Payment links

1. The salesperson (or admin) fills in the sales form: plan, discount, the coach asked for, remarks. A salesperson
   may take off up to `plans.max_sales_discount_percent`; admin up to 90%.
2. `createLink` makes a Razorpay Payment Link for that patient and amount (`payment_links`, id `plink_...`), good for
   7 days. Razorpay texts it to the customer (never to a test number); the team also copies and sends it. The
   patient's app shows it on Home (`/patient/next-step`, `payUrl`).
3. One link waits per patient: a new one cancels the last; putting the patient on a plan another way cancels it too.
4. Paid: `settle` starts the plan, writes the sale (who sold it, amount, Razorpay payment ID), adds the patient's
   payment with an invoice number, and queues the WhatsApp message `plan_payment_received`.
5. A payment reaches us three ways, and each only makes us ask Razorpay for the link's state (`check`): the webhook
   (`payment_link.paid`, `.cancelled`, `.expired`), the customer's return (`GET /payments/link-return`), and the
   scheduler every 5 minutes (`checkOpen`). Nothing in a webhook body or a return address is trusted for money.
6. Paid by someone already on a plan: the link is marked paid with `needs_attention` and a critical task opens.

Money that matches no order or link of ours (a link made in the Razorpay dashboard, a QR code) is kept in
`received_payments` from the `payment.captured` webhook and shown in admin's Payments with the patient whose mobile
paid it. Admin records it against a plan ("Paid another way"); a salesperson can enter a Razorpay payment ID, and
the plan starts only if Razorpay says that payment is captured, is at least the plan's lowest sales price, and was
never used before (`provePayment`).

**Razorpay dashboard:** add `payment_link.paid`, `payment_link.cancelled` and `payment_link.expired` to the webhook
that already sends `payment.captured`. Without them a payment is still found within 5 minutes.

Dry runs: `POST /admin/payment-links/:id/simulate-paid` plays the payment of a test patient's link (TEST_MOBILES
only). It stops working when `TEST_OTP` is unset.

## Plans

`plans.doctor_consults`, `coach_calls`, `fitness_calls`: what a plan includes (set to 1, 4 and 4 a month; admin edits
them under Patients, Plans). Admin's patient sheet and the coach's page count consultations done and calls logged
since the plan started against them.

## Coach

`coach_plans` (kind DIET or FITNESS; every save is a new version, the newest is current) and `coach_calls` (one row
per call made). The health coach writes the diet chart, the fitness coach the exercise plan. The patient reads both
on Care (`GET /care/coach-plans`); the doctor reads them, the calls and the remarks on the patient's page and beside
the prescription form (`coach` on the page).

## Calls

- Admin books a consultation and names the salesperson who joins after the doctor (`salespersonId` on the booking).
- `GET /admin/calls`: consultations coming up, and the follow-up sheet (last consultation 25 days ago or more,
  nothing booked).
- `GET /admin/consultations/:id/links`: the 100ms links for the patient, the doctor and the salesperson, to send by
  any means. The salesperson joins with the patient role's rights (cannot end the call). Links work until the doctor
  ends the call.
- A salesperson joins from their customer's page (`GET /sales/consultations/:id/join`).

## Also changed

- Every prescription is for one month, on a plan or not.
- A home blood test is booked for today or the next two days.
- The report-ready WhatsApp message says someone will call to book the consultation (template text changed: sync
  the templates with Meta before WhatsApp goes live).

## Blood tests: the patient's two days, and the team's bookings

Code: `routes/adminLabs.ts`, `routes/labs.ts` (`holdBooking`, `moveBooking`, `cancelBookingFor`, `checkPatientDay`),
migration `20261123000500`.

- A patient books their own test for tomorrow or the day after only. Any other day, and anyone who did not book,
  is handled by the team on a call.
- `GET /admin/pipeline` (admin, To call): who is stuck where: no blood test, a paid test to rebook, a report with
  no consultation, seen with no plan, on a plan with no coach. The follow-up after 25 days is under Calls.
- On the patient's sheet (Blood test) the team holds a time for them (today up to 4 days ahead, at a saved address
  or a new one found by search). The hold lasts 30 minutes and is booked once paid: in the app (Home shows it), on
  a payment link (`payment_links.purpose = 'LAB_BOOKING'`), or by a payment ID admin enters.
- Someone whose paid test was cancelled is rebooked on that payment, never charged again. The team can move a
  booked test (twice, the lab's limit) or cancel it.
- The lab is never named to a patient: its error text is logged and replaced by one calm line, and its tracking
  page is not linked. The report PDF itself is the lab's own file and carries its letterhead.

## Recording a call

The patient ticks "Record this call" on their Join screen, each call; ticked to start with when they agreed to recording at sign-up (3 Dec 2026, below), else not. `startRecording` asks
100ms with no body first and, when 100ms wants a `meeting_url` (composite recording not switched on in the
template), again with the room's own link, where the recorder joins as a guest named "Recording".

## 24 Nov 2026: pay first, coaches by themselves, the team desks, the sales dashboard

Migration `20261124000100`. Code: `routes/sales.ts`, `routes/adminLabs.ts`, `lib/coaches.ts`, `routes/ops.ts` (team).

### Pay first, then book the blood test
- The patient pays for the care package first (payment purpose `CARE_PACKAGE`, referenceId the package code, `+CODE` per
  optional test) with no time chosen. That sets `eligibility.lab_credit`.
- Home then says "Book your home blood test" (`BOOK_BLOOD_TEST`); the booking flow confirms the time at once, with
  nothing to pay (`holdBooking` uses the credit).
- A cancelled or refused collection gives the credit back (`giveCreditBack`), so a rebooking by the patient or the team
  is never charged again. A refund ends the credit.
- Paid and not booked is the team's first list under To call. The team can also record a payment taken outside the app
  before any booking (`POST /admin/patients/:id/lab/credit`).

### Coaches
- A coach is HEALTH, FITNESS or BOTH (`users.coach_kind`). When a plan starts (`startPlan` -> `assignCoaches`) the patient
  gets the health coach with the fewest patients, and a fitness coach who starts 21 days in
  (`patient_profiles.fitness_starts_on`). Each gets a task in their queue (`COACH_FIRST_CALL`, `FITNESS_START`).
- A coach admin already chose is kept. With no coach of a kind, the patient shows under To call, "On a plan, no coach".

### The team desks (role OPS)
| Desk | Sees in Operations | Can do |
| --- | --- | --- |
| BLOOD_TESTS | To call (paid not booked, not paid, needs a new time), Patients | book, move, cancel blood tests; payment link; mark paid |
| CONSULTATIONS | To call (report in, no consultation), Calls, Patients | book, move, cancel consultations; video links; set the doctor and salesperson |
| MEDICINE | Queue, Orders, Patients | pharmacy tasks, dispatch, delay, cancel and refund orders, match medicines |

Admin adds people on the Team page (`/admin/team`): sales team, coaches, operations team. `requireDesk` checks every call.

### Sales dashboard (`/sales`, and admin's Sales tab)
One list of leads with five views (To do, Calls, To close, On a plan, All) and one page per lead. What a salesperson sees
is what the team's sheet tracks: contact, BMI, what was paid, blood test and report status, the consultation and its
doctor with Join, whether a prescription was sent and whether it has a GLP-1 medicine, the condition written on it, the
last medicine order, the plan, the coach. Never the prescription or the doctor's notes (the reports: see 4 Dec 2026 below).
- After a call (1 Dec 2026 call, the team's sheet): status `FOLLOW_UP` (needs a day), `NO_RESPONSE`, `HOLD` or `LOST` (needs a reason: `NOT_INTERESTED`, `MONEY`, `LATER`, `OTHER`), and a remark (`lead_updates`). A lead's `status` is the last one marked, or `WON` once a payment comes in after it. No status: not called.
- New sign-ups go by themselves to a salesperson with `new_leads` on (Team, "Gets new leads"), fewest open leads first; test numbers only to test salespeople (`lib/leads.ts`). A lead not called and not paid carries `callBy`: 30 minutes of working time after sign-up. When it passes the list shows "Late" and the count on top; a salesperson who turned on WhatsApp alerts also hears about it (5 Dec 2026, below).
- A number is a lead the moment it is given: the free check's details step posts to `POST /api/leads` (public; name, email, mobile, consent, the answers) before any code. The answers are kept in `lead_captures`, never on the profile (the number is not proven yet); the sales list reads the profile first, then the capture. Each lead says `verified`, `onboardingStep`, `onboardingDone`, age, gender, height, weight, BMI, conditions, what they tried, and the first step they chose.
- The Nano plan is the first consultation with the blood tests (the cheapest `care_packages` row with lab tests). `nanoPaid`, `nanoPaidAt`, a waiting link (`nanoLinkAt`) and the collection day (`labOn`) are on every lead. `POST /sales/patients/:id/nano-link` makes its payment link (`payment_links.purpose = 'CARE_PACKAGE'`); paid, the patient holds the blood test credit exactly as when they pay in the app.
- The salesperson books consultations for their own leads (1 Dec 2026): `GET /sales/patients/:id/slots?date=&doctorId=` says whether one can be booked (`why` when not), with which doctors (the care team's, or any while there is none) and the day's free times; `POST /sales/patients/:id/consultations { slotId }` books it; `POST /sales/consultations/:id/move { slotId }` changes the time with the same doctor. One consultation waits at a time. Cancelling stays with admin. Since 4 Dec 2026 a first consultation no longer waits for the review or the payment (below).
- `GET /sales/numbers`: the last 7 days of new leads (and, since 4 Dec 2026, `fromAds`), calls, links sent, payments and rupees received.
- Payment link, or a Razorpay payment ID for money already taken.
- Sales form, once the plan is paid: customer, plan, amount, payment ID and salesperson come from the payment; the
  salesperson picks the condition and the programme and adds remarks (`PUT /sales/patients/:id/sale-form`).
- An admin uses the same routes for every lead, filters by salesperson, and assigns the salesperson on the lead's page.

### Drug list
Every order line now carries `productId` (the ERP's Product ID, `medicines.sku`) for the ERP link.

## 3 Dec 2026 call: profiles, 20-minute slots, the 25-day follow-up, lead filters, recording consent

Migration `20261204000400_profiles_slots.sql`. Code: `lib/booking.ts`, `routes/admin.ts`, `routes/ops.ts`,
`routes/care.ts`, `routes/sales.ts`, `routes/consultations.ts`, `routes/patient.ts`. Deployed check: the steps marked
"3 Dec 2026" in `supabase/tests/sales_coach_journey.py`.

### Doctor details (the client's onboarding form)
- `doctors` gains `email`, `clinic_name`, `clinic_pincode`, `home_address`, `signature_url`, `socials`,
  `patients_treated`. The clinic address is `practice_address`, years of experience `experience`, the council
  `council`; all of them are now on admin's form (Doctors, Add doctor or Edit), in four groups: Who they are,
  Registration, Clinic, Shown to patients. `POST/PATCH /api/admin/doctors` take them (camelCase, `clinicAddress` for
  `practice_address`; an empty value clears one).
- Email, home address and signature are the team's only and never reach a patient. The photo is drawn on cards sent
  to patients, so `photo_url` is an absolute https link or a site path starting with "/" (anything else is refused).
- `POST /api/admin/uploads` (admin, multipart `file`, `kind`): `photo` lands in the public-read `staff-photos` bucket
  and answers its public link; `signature` lands in the private `staff-signatures` bucket and answers a path, sent as
  `signatureUrl` with the save. `GET /api/admin/doctors/:id/signature` streams it back, to admin only. JPEG or PNG,
  read from the file's bytes, 5 MB at most.
- A doctor's hours from admin's screens: Doctors, the doctor's Hours (a doctor just added opens on it): which days,
  from, until (`PUT /api/doctor/availability?doctorId=`). Days off and split days stay on the doctor's own page.
  The steps to add a doctor who works 5 pm to 8 pm every day: Doctors, Add doctor, fill in at least the full name,
  mobile, registration number and specialisation, Add doctor; the hours open under their name: Every day, From 5 pm,
  Until 8 pm, Save hours. They sign in with that mobile number.

### The counsellor card (salespeople)
`salespeople` gains `photo_url`, `title`, `experience`, `patients_served`, `about`, `helps_with text[]`, for the
"meet your counsellor" card their patients are sent. Admin fills them on the sales team sheet (Team, Sales team, Add
or Edit: "Card sent to their patients"); `GET /api/admin/salespeople` answers them as `photoUrl`, `title`,
`experience`, `patientsServed`, `about`, `helpsWith`, and `POST`/`PATCH` take them (`helpsWith` as a list or one
comma-separated line). Each row says "Card ready" (photo, title and how they work) or "Card details missing".

### Consultation slots are 20 minutes
- `prepareSlots` builds 20-minute slots (`lib/booking.ts` `SLOT_MINUTES`) from each doctor's hours, and never builds
  one over any part of a slot that exists (booked, held, or a time a cancelled consultation still points to). The
  migration removed the open 30-minute slots still to come; booked ones keep their time.
- The call does not end at the slot's end: the doctor's part is about 20 minutes, then the salesperson (counsellor)
  carries on in the same room, about an hour in all. The room closes only when the doctor presses End (or admin
  cancels). The doctor's page, the patient's Join and Home keep the call open 90 minutes from its start
  (`routes/consultations.ts` `callOpenOf`, `routes/home.ts`, the app's `isCallJoinable`); a salesperson can join up
  to 2 hours from the start, as before.

### A follow-up is booked for 25 days or more after the last consultation
- Plans include one doctor consultation a month; medicine takes 4 to 5 days to deliver. `lib/booking.ts`
  (`FOLLOW_UP_DAYS`, `followUpFrom`, `checkFollowUp`) is the one place: the next consultation is for a day at least
  25 days after the last one that took place (ended, or the doctor came into the room) or is still to come; a missed
  one never counts, and the first consultation is unaffected. Admin's follow-up list (`GET /admin/calls`) counts the
  same 25 days.
- It holds for the patient (`GET /schedule/available-slots` offers no earlier day, `PUT /schedule/book`, the
  reschedule and a `CONSULTATION_FEE` checkout refuse one) and for their salesperson (`GET /sales/patients/:id/slots`
  answers `opensOn` and no times before it, `POST /sales/patients/:id/consultations` and the move refuse one). The
  refusal, and the screens, say it in words: "The next consultation can be booked from 29 Dec." An admin (or the
  consultations desk) can still book earlier; admin's booking form shows the day it opens.
- `GET /api/eligibility` answers `followUpFrom` and the patient's booking page starts its days there with the same
  sentence. The salesperson's slots answer `why` with the sentence when no day of the coming week can be booked;
  the lead's page (`src/features/sales/LeadPage.tsx`) can use `opensOn` to drop the earlier days.

### Lead list filters
Under the search: Nano plan (paid, not paid), Blood test (pending, booked, done), Consultation (pending, booked,
done), Sales call (not called, called, then each status), with the count of leads they leave and one Clear. They
replace the status dropdown and stay in the address. "Added by the team" (put through without the Nano plan) is its
own tab and is out of In progress and On a plan. All of it in the browser (`src/features/sales/leadWords.ts`).

### Call recording consent
The AI scribe consent is gone. `RECORDING` ("Call recording") is the first optional consent, ticked by default on
the free check and in onboarding, and the patient can untick it (consent wording version `2026-12`). Client, 5 Dec
2026 ("automate it, no manual task"): the Join screen's "Record this call" starts ticked for everyone except a patient
who unticked it at sign-up or turned it off in their profile (`GET /api/patient/profile` `recordCalls`); the patient
can untick it for that call, and `?record=1|0` on the join is what counts. Decided against the 5 Dec security
review's advice (a box that arrives ticked is a weak consent under the DPDP Act 2023 s.6); counsel to confirm.

The lead's page (salesperson and admin) says it in one line under the consultation: each entry of `consultations` on
`GET /api/sales/patients/:id` carries `recording`. Before the call: `AGREED` ("Recording: they have agreed", their yes
on the Join screen or the sign-up consent), `SAID_NO` ("they said no", unticked on the Join screen or at sign-up, or
off in the profile), `NOT_ASKED` ("they have not been asked yet", signed up before 4 Dec 2026 and not joined yet).
After it (no longer joinable): `RECORDED` or `NOT_RECORDED`, from the same rule as admin's calls list
(`recordingState`, `routes/ops.ts`).

## Access (5 Dec 2026)

Migrations `20261205000100_access.sql` (`users.live_only`, `salespeople.manager`, both off) and
`20261205000400_hidden.sql` (`users.hidden_at`, `users.hidden_by`, empty). Code: `lib/auth.ts` (the rules),
`lib/booking.ts` (`sameSide`), `routes/ops.ts` (admins, the sales team sheet), `routes/sales.ts`, `routes/admin.ts`
(off the dashboards). Deployed check: the steps marked "5 Dec 2026" in `supabase/tests/sales_coach_journey.py`.

### Real data only
- A staff member with `users.live_only` on sees no test account: a test number is one in `TEST_MOBILES` (exact
  numbers, and prefixes such as `98000*`), whether or not `TEST_OTP` is set. Every list, count and lookup they reach
  leaves out test patients and what hangs off them (leads, reviews, lab bookings, consultations, payments and links,
  orders, messages, tasks, the pipeline, the numbers, coach lists) and test staff in team lists (sales team,
  coaches, operations team, admins, doctors). A salesperson with no sign-in and no real patient counts as test data
  (the names typed in for test runs, many with no number).
- One rule, `testNumber` in `lib/auth.ts`, applied with `liveOnly(me, mobileColumn)`, `livePatient(me, patientIdColumn)`
  and `liveSellers(me, salespeopleAlias)` (the first two also leave out anyone off the dashboards, below). A test
  patient asked for by id answers the same 404 as one that does not exist: `requireUser` checks every `:patientId`
  route and `?patientId=`, and the routes that name a consultation,
  task, message, payment link, range report or file check their row. Not checked: the pharmacy's order actions and
  the blood test booking actions by their own id (changes, reached only from pages that already hide the patient).
- Set for an admin on the Team page (Admins, "Real data only"), for a salesperson on the sales team sheet. It counts
  from their next request.

### Off the dashboards
The founder (5 Dec 2026): team members signed up as patients with their real numbers to try the product (the head of
sales, the founder, placeholder numbers) and showed up as real leads and patients on every staff screen.
- An admin takes a patient off the dashboards: "Take off the dashboards" on the patient's sheet and on the lead's page
  (asks once more: "They stay a patient and can still sign in. Nobody on the team will see them."). Every staff
  member (admins, the sales lead, salespeople, coaches, the operations team, with or without real data only) then
  sees them nowhere: every list, count and lookup that applies real data only, and their id answers the same 404 as a
  missing patient. Hiding also takes them off their salesperson (`patient_profiles.salesperson_id` and `salesperson`
  set to null), so a waiting alert about them is not sent.
- Not affected: doctors (their lists and the patient's page), the patient's own app and sign-in, auto-assign of new
  leads (a new sign-up is never hidden).
- How: `liveOnly(me, mobileColumn)`, `livePatient(me, patientIdColumn)`, `hidden(me, patientId)` and the
  `:patientId` check in `requireUser` add the rule for staff roles, reaching the person's `users` row by a subquery on
  the column they already take (`users.mobile` is unique). `noTests(me, col)` is real data only alone. `liveSellers`
  is unchanged: only patients are hidden.
- Routes (admin only, each change a row in `audit_log` on the patient): `POST /api/admin/patients/:id/hide`,
  `DELETE /api/admin/patients/:id/hide` (brings them back, to no salesperson; give one on their sheet), `GET
  /api/admin/hidden` (`[{ id, name, mobile, hiddenAt, hiddenBy }]`, newest first). The routes name the patient `:id`
  so the `:patientId` check does not answer 404 for someone already hidden. With real data only an admin cannot hide
  or list a test patient. The Team page lists them under "Off the dashboards" with "Bring back".
- To hide someone by id from a terminal: `curl -X POST -H "Authorization: Bearer <admin token>"
  https://<ref>.supabase.co/functions/v1/api/admin/patients/<id>/hide`.

### Real patients and test doctors never meet
A real patient is offered and booked only with doctors whose number is not a test number, a test patient only with
test doctors: the patient's own times and booking (`/schedule/available-slots`, `/schedule/book`, a paid
consultation's hold), the salesperson's (`/sales/patients/:id/slots`, its booking), and admin's booking and move
(refused in words). A care team doctor on the other side is passed over. Consultations booked before stay as they are.

### Admins
On the Team page, Admins: name, mobile, Real data only, Remove. Routes (admin only): `GET /api/admin/admins`,
`POST /api/admin/admins { fullName, mobile, liveOnly? }`, `PATCH /api/admin/admins/:id { liveOnly }`,
`DELETE /api/admin/admins/:id`. A number already a doctor's, a coach's, a salesperson's, someone's on the operations
team or a patient's with any history is refused in words. Nobody removes themselves or the last admin. Removed: every
session ends at once and the number keeps a sign-in that reaches nothing (role OPS with no desks, shown under
Operations as not on the team); it can be made an admin again. Each change is a row in `audit_log` with no patient.

### The sales lead
`salespeople.manager` ("Sees every lead" on the sales team sheet, `PATCH /api/admin/salespeople/:id { manager }`).
A sales lead signs in to `/sales` like any salesperson and reaches every lead (their own "real data only" applies),
sees the salesperson column and filter, and gives a lead to another salesperson: `GET /api/sales/team`,
`PATCH /api/sales/patients/:id/salesperson { salespersonId | null }` (an admin or a sales lead; a salesperson gets
403). Their rank and the sales they make stay theirs; admin's 90% discount stays admin's. A link or a sale they make
for a lead is credited to the lead's salesperson, else to them. "Real data only" for a salesperson:
`PATCH /api/admin/salespeople/:id { liveOnly }` (needs their sign-in).

### Making the accounts after a deploy
- An admin with real data only: `POST /api/admin/admins` with `{ "fullName": "...", "mobile": "98xxxxxxxx", "liveOnly": true }`.
- A sales lead with real data only: `POST /api/admin/salespeople { "fullName": "...", "mobile": "..." }`, then
  `PATCH /api/admin/salespeople/:id { "manager": true, "liveOnly": true }` (`id` from the list it answers).

### WhatsApp templates
Admin's Messages tab has "Send templates to WhatsApp for approval" (`POST /api/admin/whatsapp/templates/sync`) and
lists each template's state. While WhatsApp is not connected the tab says so, and the route answers the same in words.
## 4 Dec 2026: booking by hand, the blood report where people look, the salesperson's blood test, where a lead came from

The founder and the head of sales tried the live product: the salesperson could not book a consultation for a real lead
whose blood report had come back, because booking waited for an admin to approve the report, and the admin could not
find it. Decisions: "the sales person should be able to just do it manually"; see where leads come from as ads start.
Code: `routes/sales.ts`, `lib/booking.ts`, `routes/files.ts`, `routes/adminLabs.ts`, `routes/labs.ts`, `routes/admin.ts`,
`lib/leads.ts`; app: `src/features/sales/`, `src/features/report-review/`, `src/features/lab-booking/PatientLab.tsx`,
`src/app/FirstTouch.tsx`, `src/lib/onboarding/leadSource.ts`. No migration. Deployed check: the steps marked "4 Dec 2026"
in `supabase/tests/sales_coach_journey.py`.

### The first consultation is booked by hand, whatever stands open
- `GET /sales/patients/:id/slots` answers `notes`: what is still open for a first consultation, in words ("Their blood
  report has not been reviewed yet.", "Their blood report is not in yet.", "The medical team did not approve their blood
  report.", "The Nano plan is not paid yet.", or for someone who sent their own report "The first consultation is not
  paid yet."). The lead's page shows them above the times; they never block. `why` is left for what does block: one
  consultation is already booked, or a follow-up's day is more than a week away.
- `POST /sales/patients/:id/consultations` books it and answers the same notes after "Consultation booked."; the
  `audit_log` line says "before the report was reviewed" and/or "before payment" when it went ahead of either.
- The rules that stay: one upcoming consultation at a time; a follow-up only with their own doctors and only from 25
  days after the last (`lib/booking.ts`). The booking itself is `bookForPatient` in `lib/booking.ts`, the same as
  admin's (`routes/ops.ts`): no payment asked, a paid first consultation is marked used, a patient with doctors keeps
  this one on the team. An admin uses the same sales routes.
- Not handled (as with admin's booking before): a first consultation booked unpaid, paid for later, leaves
  `consultation_used` false until a consultation is cancelled or another booking marks it.

### The blood report
- `GET /sales/patients/:id` answers `reports`: every report on the record (`id`, `title`, `source` LAB_BOOKING or
  UPLOADED, `file`, `addedAt`, `reviewStatus`, `reviewNote`), the same shape as the patient's own `GET /api/reports`.
  Opening the lead also asks the lab about a collection whose day has come (at most every 3 minutes).
- `GET /api/files/reports/:id`: the patient's own salesperson may open it now (the sales panel's own check, `customer()`;
  anyone else's answers 404). Every opening is written to `audit_log`.
- `GET /api/admin/patients/:id/review` (admin): `{ review, reports }`, the patient's review exactly as on Reviews (or
  null) and every report. The lead's page (opened by an admin) and admin's patient sheet show the review with Approve and
  Not approved right there (`ReviewItem`, the Reviews component, moved to `src/features/report-review/`); the decision is
  the same `POST /admin/reviews/:patientId`.
- `GET /api/admin/reviews/waiting` (admin): `{ waiting }`, shown as a count beside Reviews in admin's menu.

Why the report could not be found: the review list (`/admin`, Reviews) only holds a report once it is in our records,
and a lab report gets there by Redcliffe's webhook or by a refresh. The refresh ran only when someone opened Reviews,
and only for samples already marked collected: a booking whose pickup webhook never came stayed "booked", was never
asked about, and its report never arrived. Nothing showed reports on the lead's page or the patient's sheet, and
Reviews carried no count. Now `refreshAtLab` (`routes/labs.ts`) asks about every booked collection whose day has come
(in the last 14 days), from the scheduler every 5 minutes, Reviews, a lead's page and the admin patient review; the report shows on the lead's
page and the patient's sheet; the menu counts what waits. Not verified against the live data (no access from here):
check the real lead's `lab_bookings` row (status, `report_path`) and `lab_booking_events` to confirm which webhook was
missed.

### The salesperson books their lead's blood test
The team's routes (`routes/adminLabs.ts`) take the lead's own salesperson too (`booker`: the desk or an admin, or a
salesperson for their own lead, else 404): `GET /admin/patients/:id/lab`, `GET /admin/lab/places`, `POST
/admin/patients/:id/addresses`, `GET /admin/patients/:id/lab/slots`, `POST /admin/patients/:id/lab/bookings` (only on a
payment already made, `eligibility.lab_credit`; otherwise 409 "The Nano plan is not paid yet..."), `POST
/admin/lab-bookings/:id/move`. Payment links, "paid another way", the credit, refunds and cancelling stay with the desk.
The lead's page shows the team's own component (`PatientLab`, `bookOnly`) once the Nano plan is paid and the collection
is still to book, or booked (to move it).

### Where a lead came from
- The public site (`src/app/FirstTouch.tsx` in the root layout, public paths only, `lib/onboarding/leadSource.ts`) keeps
  in sessionStorage, on the first page of a visit and only once: `utm_source`, `utm_medium`, `utm_campaign`,
  `utm_content`, which click id the address carried (`fbclid` or `gclid`, never the id), the referrer's host name and
  the landing path. No cookie, nothing sent to anyone else, nothing about health.
- The free check sends it with the lead (`POST /api/leads`, `source`); `captureLead` cleans it (short plain tags, a bare
  host name, a site path) into `lead_captures.data.source`, and never replaces a source already saved for that person.
- `sourceLabel` (`lib/leads.ts`, checked by `deno run --allow-env lib/leads.ts`) makes one label per lead: "Meta ad"
  (fbclid, or facebook/instagram/meta with a paid medium), "Google ad" (gclid, or google with a paid medium), another
  "<source> ad" for any paid medium, "Instagram", "Facebook", "Google search", "WhatsApp" (referrer or an unpaid tag),
  the tag or the referring site otherwise, "Direct" when the visit carried nothing, "Not recorded" when nothing was kept
  (every lead before this, and anyone who signed in without the free check). Each lead answers `source` and `campaign`.
  Facebook adds `fbclid` to organic posts too; tag the ads' own links with `utm_medium=paid` if the two need telling apart.
- The lead's page says "Came from: Meta ad, campaign 'dec-launch'"; the list has a "Came from" filter built from the
  sources present; the day's count says how many new leads came from ads.

## 5 Dec 2026: WhatsApp alerts to the salesperson

The head of sales asked on the client's calls for the salesperson to be alerted about new leads and about leads
going late. An email was discussed; the company has no mailbox and WhatsApp is being connected, so it is WhatsApp,
in the doctor's pattern (Hours > WhatsApp alerts). Code: `lib/notices.ts` (`leadAssigned`), `lib/notify.ts` (the
re-check), `lib/leads.ts` (`assignNewLead`), `routes/ops.ts` (the salesperson set by hand), `routes/sales.ts`
(`/sales/whatsapp`), `src/app/sales/components/WhatsAppAlertsSwitch.tsx`. No migration. Templates and rules:
[whatsapp.md](whatsapp.md).

- **The switch.** "WhatsApp alerts for new leads", one line under the head of the sales panel, on or off.
  `GET /api/sales/whatsapp` answers `{ on, mobile }`, `PUT { on }` records or revokes the salesperson's own
  `WHATSAPP` consent (`sales-2026-12`). Off by default. An admin opening the panel sees no switch (the API answers
  403). Without it every alert is still recorded in Messages, as "Not opted in to WhatsApp".
- **A new lead** (`team_new_lead`): when a lead is given to a salesperson, by itself at sign-up or by hand on the
  lead's page (admin or the consultations desk, only when the salesperson changes), they hear "You have a new lead
  to call by Mon, 7 Dec, 10:30 am", with "Open the lead" to `/sales/leads/<id>`. The time is 30 minutes of working
  time from when it was given (`callBy`). Nothing for a lead taken away; there is no way to move many at once. A
  salesperson set along with something else (a payment link, the sales form, a consultation booked with them) gets
  no alert.
- **A lead going late** (`team_lead_late`): queued with the first for that time, in daytime, once per lead given:
  "A lead of yours was due a call by ... and has not been called yet." Checked again just before it goes: a call
  note written since it was given, anything paid, the lead given to someone else or taken away, or the salesperson
  off the team, and it is skipped with the reason.
- The list's own "Late" still counts from sign-up; for a lead given by hand later the alert counts from when it was
  given.
- Admin's Medicine > Messages names them "Sales: new lead" and "Sales: lead not called".
