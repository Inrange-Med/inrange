# WhatsApp: every notice, to patients, doctors and salespeople

## Purpose

Everything important that happens in inrange reaches the person on WhatsApp, with a button that opens the
exact page in the app: a booking opens the consultation (the 100ms video room is one tap from there), a
prescription opens the prescription, an order opens that order, a new lead opens the lead. Patients, doctors
and salespeople each opt in. The app
always shows everything too; WhatsApp only tells people there is something to see or do. Since the client's
call of 3 Dec 2026 some messages also carry an image (the doctor's or the counsellor's card) or a PDF (the
blood test guide, the range assessment brochure).

- Backend: `lib/messages.ts` (every template: name, category, wording, samples, image or PDF, buttons, deep
  links), `lib/notify.ts` (the queue: claim, re-check, send, retry), `lib/notices.ts` (consultations, the
  counsellor's introduction, blood tests, the review, the range report, chat, failed payments, the guide for a
  new lead, the salesperson's alerts about their leads), `lib/medicineFlow.ts` (the medicine flow, [medicine-flow.md](medicine-flow.md)), `lib/replies.ts`
  (taps and messages back), `integrations/whatsapp.ts` (Meta's Cloud API, Graph v26.0), `routes/jobs.ts` (the
  tick and the webhook), `routes/cards.ts` (the public card data). Schema:
  `migrations/20261117000100_medicine_flow.sql` (`patient_messages`, which holds doctors' notices too),
  `20261117000200_tick_schedule.sql` (the tick), `20261204000400` (the card columns on `doctors` and
  `salespeople`, from the card change). No migration of its own: a message's image or PDF link sits in
  `patient_messages.vars.header`.
- Web app: the cards (`src/app/card/[kind]/[id]/route.tsx`, data from `src/services/cardService.ts`), the files
  (`public/files/`), the fonts the cards are drawn in (`public/fonts/`), the patient's consent (onboarding, the
  free check, Profile > Updates on WhatsApp), the doctor's WhatsApp alerts (Hours), the salesperson's (the sales
  panel, `src/app/sales/components/WhatsAppAlertsSwitch.tsx`), the deep links, the admin's Medicine > Messages
  (every message, sent or not and why).

## What is sent, and when

| Event | Patient | Doctor | Opens |
| --- | --- | --- | --- |
| Consultation booked (paid, prepaid with the blood tests, or booked by the team or a salesperson) | Booked, with the doctor and time, under the doctor's card | New booking, first or follow-up, and time | `/consultation/<id>` |
| The patient's first consultation is booked and their salesperson is active with a photo on their card | The counsellor's introduction, under the counsellor's card (once per patient, ever) | | |
| A day before (booked more than a day ahead) | Reminder | | `/consultation/<id>` |
| 15 minutes before | Starting soon | Starting soon | `/consultation/<id>` |
| The doctor opens the room first (from 15 minutes before the start; an earlier look says nothing) | The doctor is ready | | `/consultation/<id>` |
| The patient opens the room first (the same window) | | The patient is waiting | `/consultation/<id>` |
| The patient moves it | Moved to the new time | Moved, from and to | `/consultation/<id>` |
| The call ends | | An hour later, if the prescription has not gone yet | the consultation |
| A chat message (at most once an hour per conversation; the words stay in the app) | The doctor replied | A patient wrote | the conversation |
| Home blood test booked, however it happened: paid in the app, booked on the credit (by the patient or by the team on a call), paid on a payment link, or marked paid by the team | Booked, with the lab's name and the time, with the blood test guide (PDF) | | `/patient-dashboard/lab-tests/<id>` |
| The collection is moved (by the patient in the app or by the team) | The new time, with the guide again, and new reminders | | the booking |
| The evening before the collection (6 pm, when still ahead) | Reminder | | the booking |
| An hour before the collection window opens (at any hour: collections start early) | Reminder | | the booking |
| The lab cancels, or the report is ready | Needs a new time (the team calls), or Report ready | | Lab tests, Reports |
| The medical team's review | Book your consultation, or Read the note | | Book, Reports |
| A counsellor's range report is published (`rangeReport()`, called by the report's own code) | Your range report from the counsellor is ready | | `/range-report/<id>` |
| A doctor writes up next steps (plan recommendation) | Next steps are in the app | | Plans |
| A plan paid for on a payment link | Payment received, the coach will call | | Home |
| A payment fails (any purpose; not final, so 15 minutes later and only if still unpaid) | Did not go through | | Home |
| The prescription is signed | Ready, linked to it (the prescription PDF never goes to WhatsApp) | | the prescription |
| The medicine flow: check-ins, orders, deliveries, supply, doses | [medicine-flow.md](medicine-flow.md) | | the order, the prescription |
| Someone becomes a lead: the free check's details step, or a first sign-in | 30 minutes later, in daytime: the range assessment guide (PDF; the one Marketing message), unless they have paid anything by then | | |
| The lead taps "Call me back" on the guide | A short acknowledgement, and a follow-up due for their salesperson | | |

To the salesperson (5 Dec 2026, the head of sales asked for an alert on new leads and on leads going late; the
company has no mailbox, so WhatsApp):

| Event | Salesperson | Opens |
| --- | --- | --- |
| A lead is given to them: by itself at sign-up (`assignNewLead`), or by hand on the lead's page by an admin or the consultations desk (`PATCH /admin/medicine/patients/:id/salesperson`, only when the salesperson changes). Never for a lead taken away; there is no bulk move | New lead, with the time to call it by (30 minutes of working time from then, `callBy`) | `/sales/leads/<id>` |
| That time comes and no call has been noted on the lead since it was given (`lead_updates`) | Not called yet, once per lead given, in daytime | `/sales/leads/<id>` |

The late alert is queued with the first, for the time to call by (`notices.leadAssigned`); the tick sends it then
and checks again just before: called since (any call note), paid anything, given to someone else or taken away, or
the salesperson off the team, and it is skipped with the reason.

Reminders queue with their send time when the booking is made, and each one is checked again just before
it goes: a consultation that moved, was cancelled or has started, a patient already in the room, a
prescription already sent, a collection that moved, was cancelled, has started or was collected early: the
message is skipped and the reason recorded. The guide for a lead is checked the same way: anyone who has paid
anything (the Nano plan, a blood test, a consultation, a plan, a credit recorded by the team) by then is
skipped as "Paid already".

**"Call me back"** writes a `lead_updates` row for the lead: status `FOLLOW_UP`, follow-up on the day the call
is due (within 30 minutes of working time, like a new lead, so the next working day when tapped at night),
author "WhatsApp", remark `Tapped "Call me back" on the range assessment guide`. The sales list puts due
follow-ups first, so it sits at the top of their salesperson's list (or among the unassigned leads for an
admin). Side effects of using the salesperson's own record: it counts in that day's "calls" on the sales
numbers, and the lead loses its "call within 30 minutes" clock (the follow-up replaces it).

## The templates

Every template is **Utility** except `range_assessment_guide`, which is **Marketing** (the rules below say
why). All are English (`en`), created from `lib/messages.ts` by `POST /api/admin/whatsapp/templates/sync`, so
what Meta approves is exactly what the code sends. URL buttons are `APP_URL` + the path; `{id}` is appended
(percent-encoded) for the dynamic ones. The sync only ever creates templates Meta does not have: a template
whose wording changes needs a new name (or an edit in WhatsApp Manager), and after changing `APP_URL` (the
domain is part of each template) delete the old ones in WhatsApp Manager and sync again.
`deno run lib/messages.ts` checks every template against the rules below.

| Template (kind) | Category | Body | Samples | Image or PDF; buttons | When |
| --- | --- | --- | --- | --- | --- |
| `appointment_booked` (APPT_BOOKED) | Utility | Hi {{1}}, your video consultation with {{2}} is booked for {{3}}. You can join from the inrange app at that time. | Asha, Dr. Govind Singh, Wed, 18 Nov, 10:30 am | Image: the doctor's card; URL: See the booking (/consultation/{id}) | at once |
| `appointment_moved` (APPT_MOVED) | Utility | Hi {{1}}, your video consultation with {{2}} has moved to {{3}}. The link to join stays the same. | Asha, Dr. Govind Singh, Thu, 19 Nov, 4:00 pm | URL: See the booking (/consultation/{id}) | at once |
| `appointment_reminder` (APPT_REMINDER) | Utility | Hi {{1}}, a reminder that your video consultation with {{2}} is on {{3}}. You join from the inrange app. | Asha, Dr. Govind Singh, Wed, 18 Nov, 10:30 am | URL: See the booking (/consultation/{id}) | 9 am to 9 pm, reminder, expires 6 h |
| `appointment_starting` (APPT_SOON) | Utility | Hi {{1}}, your video consultation with {{2}} starts at {{3}}. Join a few minutes early from a quiet place. | Asha, Dr. Govind Singh, 10:30 am | URL: Join the call (/consultation/{id}) | reminder, expires 1 h |
| `counsellor_intro` (COUNSELLOR_INTRO) | Utility | Hi {{1}}, {{2}} is your counsellor at inrange. After your video consultation with the doctor, they will call you to explain your results. | Asha, Sahista Nair | Image: the counsellor's card; no button | at once, once per patient |
| `doctor_waiting` (DOCTOR_WAITING) | Utility | Hi {{1}}, {{2}} is ready for your video consultation. Tap below to join the call. | Asha, Dr. Govind Singh | URL: Join the call (/consultation/{id}) | expires 1 h |
| `care_plan_ready` (CARE_PLAN) | Utility | Hi {{1}}, {{2}} has written up your next steps after your consultation. You can read them in the inrange app. | Asha, Dr. Govind Singh | URL: Read them (/patient-dashboard/plans) | at once |
| `doctor_replied` (DOCTOR_REPLIED) | Utility | Hi {{1}}, {{2}} has replied to your message in the inrange app. | Asha, Dr. Govind Singh | URL: Read the reply (/patient-dashboard/messages/{id}) | at once |
| `blood_test_booked` (LAB_BOOKED) | Utility | Hi {{1}}, your home blood test with {{2}} is booked for {{3}}. The attached guide says how to prepare and lists what is tested. | Asha, Redcliffe Labs, Thu, 19 Nov, 7:00 am to 8:00 am | PDF: the blood test guide; URL: See the booking (/patient-dashboard/lab-tests/{id}) | at once |
| `blood_test_soon` (LAB_SOON) | Utility | Hi {{1}}, your home blood test collection starts at {{2}}, in about an hour. The preparation notes are in the inrange app. | Asha, 7:00 am | URL: See the booking (/patient-dashboard/lab-tests/{id}) | an hour before, reminder, expires 1 h |
| `blood_test_tomorrow` (LAB_TOMORROW) | Utility | Hi {{1}}, your home blood test collection is tomorrow, {{2}}. Please read the preparation notes in the inrange app tonight. | Asha, 7:00 am to 8:00 am | URL: See the notes (/patient-dashboard/lab-tests/{id}) | 9 am to 9 pm, reminder, expires 12 h |
| `blood_test_cancelled` (LAB_CANCELLED) | Utility | Hi {{1}}, your home blood test on {{2}} needs a new time. Someone from our team will call you to arrange it. | Asha, Thu, 19 Nov | URL: Open the app (/patient-dashboard/lab-tests) | at once |
| `blood_test_report_ready` (REPORT_READY) | Utility | Hi {{1}}, your blood test report is ready. You can see it in the inrange app. Someone from our team will call you to book your video consultation with a doctor. | Asha | URL: See the report (/patient-dashboard/reports) | at once |
| `range_report_ready` (RANGE_REPORT) | Utility | Hi {{1}}, your range report from {{2}} is ready in the inrange app. It explains your blood test results and what comes next. | Asha, Sahista Nair | URL: See your report (/range-report/{id}) | at once, once per report |
| `review_done_book` (REVIEW_APPROVED) | Utility | Hi {{1}}, the medical team has reviewed your blood tests. You can now book your video consultation with a doctor in the inrange app. | Asha | URL: Book a time (/patient-dashboard/appointments/book) | at once |
| `review_done_note` (REVIEW_NOTE) | Utility | Hi {{1}}, the medical team has reviewed your report and left you a note in the inrange app. | Asha | URL: See the note (/patient-dashboard/reports) | at once |
| `plan_payment_received` (PLAN_STARTED) | Utility | Hi {{1}}, we have received your payment for {{2}}. Your plan has started, and your health coach will call you soon. | Asha, the 3 month plan | URL: Open the app (/patient-dashboard) | at once |
| `payment_not_completed` (PAYMENT_FAILED) | Utility | Hi {{1}}, your payment for {{2}} did not go through. If any amount left your account, your bank returns it. | Asha, your consultation | URL: Open the app (/patient-dashboard) | at once |
| `prescription_ready` (RX_READY) | Utility | Hi {{1}}, your prescription from {{2}} is ready. You can see it in the inrange app. | Asha, Dr. Govind Singh | URL: See the prescription (/patient-dashboard/prescriptions?rx={id}) | at once |
| `prescription_check_in` (CHECK_IN) | Utility | Hi {{1}}, checking in about the prescription from {{2}}. Your doctor's plan is in the inrange app. Is anything unclear? | Asha, Dr. Govind Singh | Quick: All clear; Quick: I have questions; Quick: Remind me later; Quick: I have them already; URL: See the prescription (/patient-dashboard/care?rx={id}) | 9 am to 9 pm, reminder |
| `care_team_link` (CARE_LINK) | Utility | Hi {{1}}, as we discussed on the call, your prescription and what comes next are in the inrange app. | Asha | URL: Open the app (/patient-dashboard/care/cart) | at once |
| `supply_running_low` (SUPPLY_LOW) | Utility | Hi {{1}}, by our records your current supply lasts until about {{2}}. Your next supply is in the inrange app when you need it. | Asha, 18 Dec | Quick: I have enough; URL: Open the app (/patient-dashboard/care/cart) | 9 am to 9 pm, reminder |
| `prescription_review_due` (RENEWAL_DUE) | Utility | Hi {{1}}, by our records your current supply lasts until about {{2}}. Your doctor reviews your prescription before the next one, and your care team will call to set it up. | Asha, 18 Dec | none | 9 am to 9 pm |
| `dose_reminder` (DOSE_REMINDER) | Utility | Hi {{1}}, it is time for your dose. Tap below once it is done. | Asha | Quick: Taken; Quick: Remind me in 1 hour; Quick: Skip this one | reminder, expires 2 h |
| `order_confirmed` (ORDER_CONFIRMED) | Utility | Hi {{1}}, we have your order {{2}}. We expect it to reach you by {{3}}, and we will message you when it leaves our pharmacy. | Asha, MED-00042, 20 Nov | URL: See your order (/patient-dashboard/care?order={id}) | at once |
| `order_packed` (ORDER_PACKED) | Utility | Your order {{1}} is packed and sealed, and leaves our pharmacy soon. | MED-00042 | none | at once |
| `order_dispatched` (ORDER_DISPATCHED) | Utility | Your order {{1}} is on its way with {{2}}, and we expect it by {{3}}. The tracking details are in the inrange app. | MED-00042, Delhivery, 20 Nov | URL: Track your order (/patient-dashboard/care?order={id}) | at once |
| `order_out_for_delivery` (ORDER_OUT_FOR_DELIVERY) | Utility | Your order {{1}} is out for delivery today. Please keep your phone close for the courier. | MED-00042 | none | at once |
| `order_delivered` (ORDER_DELIVERED) | Utility | Your order {{1}} has been delivered. Scan the seal on the pack to check where it came from. | MED-00042 | none | at once |
| `order_feedback` (ORDER_FEEDBACK) | Utility | Did your order {{1}} arrive as it should? | MED-00042 | Quick: All good; Quick: Something is wrong | 9 am to 9 pm |
| `order_delayed` (ORDER_DELAYED) | Utility | Your order {{1}} is running late, sorry. We now expect it by {{2}}. Reply here if you need it sooner and someone from your care team will call. | MED-00042, 21 Nov | none | at once |
| `order_cancelled` (ORDER_CANCELLED) | Utility | Your order {{1}} has been cancelled, and your payment is on its way back to how you paid. Refunds take 5 to 7 working days to show. | MED-00042 | none | at once |
| `range_assessment_guide` (RANGE_GUIDE) | **Marketing** | Hi {{1}}, thank you for your interest in inrange. Here is our guide to the range assessment, which starts with a blood test at home. Tap below if you would like a call from our team. | Asha | PDF: the range assessment brochure; Quick: Call me back | 30 minutes after becoming a lead, 9 am to 9 pm, once per person |
| `doctor_new_booking` (DR_BOOKED) | Utility | A new {{1}} is booked with you for {{2}}. Open it from the link below. | first consultation, Wed, 18 Nov, 10:30 am | URL: See the consultation (/doctor-dashboard/consultations/{id}) | at once |
| `doctor_booking_moved` (DR_MOVED) | Utility | A video consultation with you has moved from {{1}} to {{2}}. The link below stays the same. | Wed, 18 Nov, 10:30 am, Thu, 19 Nov, 4:00 pm | URL: See the consultation (/doctor-dashboard/consultations/{id}) | at once |
| `doctor_call_starting` (DR_SOON) | Utility | Your video consultation at {{1}} starts soon. Open it from the link below to see the reports and join. | 10:30 am | URL: Open consultation (/doctor-dashboard/consultations/{id}) | expires 1 h |
| `doctor_patient_waiting` (DR_PATIENT_WAITING) | Utility | Your patient for the {{1}} consultation has joined and is waiting. Open it from the link below to join. | 10:30 am | URL: Open consultation (/doctor-dashboard/consultations/{id}) | expires 1 h |
| `doctor_prescription_to_send` (DR_NOTE_TO_SIGN) | Utility | The prescription for your {{1}} consultation has not reached the patient yet. Finish it and send it from the link below. | 10:30 am | URL: Open consultation (/doctor-dashboard/consultations/{id}) | at once |
| `doctor_patient_message` (DR_PATIENT_MESSAGE) | Utility | A patient has sent you a message in the inrange app. You can read it from the link below. | none | URL: Read the message (/doctor-dashboard/messages?p={id}) | at once |
| `team_new_lead` (TEAM_NEW_LEAD) | Utility | You have a new lead to call by {{1}}. Open it from the link below. | Mon, 7 Dec, 10:30 am | URL: Open the lead (/sales/leads/{id}) | at once |
| `team_lead_late` (TEAM_LEAD_LATE) | Utility | A lead of yours was due a call by {{1}} and has not been called yet. Open it from the link below. | Mon, 7 Dec, 10:30 am | URL: Open the lead (/sales/leads/{id}) | at the time to call by, 9 am to 9 pm |

Replies inside WhatsApp's 24-hour window after the person writes or taps are session messages (`ACKS` in
`lib/messages.ts`, "Call me back" included; the skip reasons are an interactive list). Since 1 Oct 2026 Meta
charges for these too.

### Images and PDFs

| Template | Above the body | What each message sends (by link) | The sample Meta reviews (uploaded by the sync) |
| --- | --- | --- | --- |
| `appointment_booked` | Image, the doctor's card | `APP_URL/card/doctor/<doctorId>/` | `public/files/sample-doctor-card.png` |
| `counsellor_intro` | Image, the counsellor's card | `APP_URL/card/counsellor/<salespersonId>/` | `public/files/sample-counsellor-card.png` |
| `blood_test_booked` | PDF, shown as `inrange-blood-test-guide.pdf` | `APP_URL/files/inrange-blood-test-guide.pdf` (the client's preparation guidelines and the list of what is tested) | the same file |
| `range_assessment_guide` | PDF, shown as `inrange-range-assessment.pdf` | `APP_URL/files/inrange-range-assessment.pdf` (the client's brochure) | the same file |

- Each queued message keeps its link in `patient_messages.vars.header`; a message whose template has an image
  or PDF but no link is skipped ("No image or document for this message") rather than refused by Meta.
- Meta fetches the link when it sends, keeps the file for 10 minutes per link, and needs it public over
  https. So `/files/*` and `/card/*` are public, but never indexed (`X-Robots-Tag: noindex, nofollow` from
  `next.config.ts`; no `Disallow` in `robots.ts`, so nothing can stop Meta fetching them), and no page links to them. The brochure shows a price and
  names a medicine class, which the public site must never do: it is only ever sent on WhatsApp.
- **The cards** (`src/app/card/[kind]/[id]/route.tsx`, one route for both): a 1080 x 1350 PNG drawn with
  `ImageResponse` from `next/og`, after the client's counsellor card: the mist background, the outlined
  wordmark top left, an ink pill "01 meet your counsellor" (or "meet your doctor") top right, a white card with
  the round photo, the name in heavy lowercase with a full stop, the role, one line (a counsellor's title, a
  doctor's qualification), up to two stat tiles (years of experience; patients served or treated), "about",
  then "helps with" tags for a counsellor or the registration and languages for a doctor, and "get in range
  now." and inrangemed.com at the foot. Every field but the name is optional and an empty one is left out; a
  sparse card sits centred, a full one runs top to bottom, and a very long one is cut at the card's edge,
  never past it. Jost Regular, Medium and Bold come from `public/fonts/` (OFL, licence beside them). A photo
  is an https address or a site path; one that cannot be loaded leaves the initials showing. The PNG may be
  cached for 10 minutes, like Meta's own copy.
- **The card data** (`routes/cards.ts`, public, no sign-in): `GET /api/cards/doctor/:id` (from `doctors`:
  `full_name, qualification, specialization, registration_no, council, experience, languages, about,
  photo_url, patients_treated`) and `GET /api/cards/counsellor/:id` (from `salespeople`: `full_name, photo_url,
  title, experience, patients_served, about, helps_with`), only for active people, 404 otherwise. The new
  columns come with migration `20261204000400`.
- **The samples** were drawn by the card route itself: Dr. Govind Singh's card from what the site already
  shows of him, and the counsellor card from the client's own example. Redraw and replace them if the layout
  changes, before a template is submitted again.
- The blood test guide lists test names. That is fine inside a booking the patient made; the public site still
  never lists tests as what you buy.

### The rules every template follows

- **Utility, except one.** Each message is about something the person already has or asked for. Utility "must
  be non-promotional"; a template that mixes in promotion is treated as Marketing, and since 9 Apr 2025 Meta
  approves a "utility" template it judges promotional straight away as Marketing. The counsellor's
  introduction and the range report are about the consultation and the report the person has, so they stay
  utility. The sync's answer flags any template Meta put in another category than ours.
- **The brochure is the one Marketing template, and why.** `range_assessment_guide` goes to a lead who has not
  paid, to interest them in the range assessment: that is promotion by Meta's own definition, so it is
  submitted honestly as Marketing rather than as a utility template Meta would recategorise (repeated
  miscategorising can limit the whole account: error 131064). Marketing costs more per message, Meta caps how
  many marketing messages one person gets from all businesses (error 131049), the person can stop marketing
  from inside WhatsApp (error 131050), and a TTL for marketing works only through Meta's separate Marketing
  Messages API, so it carries none here. It goes once per person ever, only with the WhatsApp consent, and is
  dropped if they have paid anything.
- **No purchase prompts for medicine.** Prescription drugs are a Regulated Vertical in WhatsApp's Business
  Messaging Policy and may not be sold in the chat. The check-ins are care follow-ups ("Is anything
  unclear?"), the supply alert says when the supply runs out, and ordering and paying happen in the app.
- **No health details in a body.** No medicine names, molecules, doses, diagnoses, lab values or prices in a
  message, and the prescription PDF is never uploaded: the button opens it in the signed-in app. Doctors' and
  salespeople's notices never name the patient or the lead. A PDF the client supplied may carry more (the brochure: a price, a medicine
  class); see "Open points" below.
- **Variables** never start or end the body; parameters are cleaned of newlines, tabs and runs of spaces
  (Meta refuses them) and never empty. Quick replies come before URL buttons; labels stay within 20
  characters (Meta allows 25). Utility reminders carry an expiry (TTL, 30 seconds to 12 hours) so a late one is
  dropped by Meta rather than delivered late.
- **Images and PDFs** go by link to our own public file or card. Images: JPEG or PNG, at most 5 MB, 8-bit, no
  edge over 4,096 px (the cards are about 100 to 200 KB). Documents: PDF up to 100 MB, sent with a filename
  ending in `.pdf` (WhatsApp picks the icon by it).

## Consent and opt-out

- **Patients:** the optional `WHATSAPP` consent (version `2026-11`): "Updates about my care from inrange on
  WhatsApp: bookings, blood tests, any prescription, orders and reminders." Unticked by default on the free
  check and in onboarding; Profile > Updates on WhatsApp records or revokes it and can always be turned off.
  "Enable reminders" off stops the reminder kinds (the "reminder" ones above); confirmations still go.
- **The brochure** follows the same rule: it goes only to someone with an active `WHATSAPP` consent. A lead
  from the free check has none until they sign in and tick it, so the 30 minutes also give them time to finish
  onboarding; without it by then the guide is skipped for good ("Not opted in to WhatsApp"). See "Open points"
  for the consent's wording.
- **Doctors:** Hours > WhatsApp alerts records the doctor's own `WHATSAPP` consent (`doctor-2026-11`).
- **Salespeople:** the switch "WhatsApp alerts for new leads" under the head of the sales panel (`/sales`) records
  the salesperson's own `WHATSAPP` consent (`sales-2026-12`). Off by default; an admin has none to set.
- **STOP** (also "stop.", "unsubscribe", "band karo", "बंद") from anyone revokes their consent and confirms.
  "Cancel" is not an opt-out: it goes to the care team like any other message. WhatsApp's own "stop
  promotions" in the chat is kept by Meta: a marketing message to that person fails with 131050 and is not
  retried (we do not subscribe to the `user_preferences` webhook; there is only one marketing message, ever).
- Without an active consent nothing is sent; the row is recorded as "Not opted in to WhatsApp".
- Test accounts (`TEST_MOBILES`: the seeded doctors, the `98000…` patients and test salespeople) are never sent a
  real message once WhatsApp is live, the brochure included: their numbers are made up and may belong to someone.

## Sending, retries and the webhook

- **Queue** (`lib/notify.ts`): a message is a `patient_messages` row with a unique `dedupe_key`; queuing the
  same trigger twice does nothing (the counsellor's introduction is keyed per patient, the guide per person,
  the range report per report, each blood test reminder per time it names, a salesperson's alerts per lead,
  salesperson and the minute it was given). `deliver` claims the row (status
  QUEUED and due, pushed 10 minutes on), so a request and the tick can never both send it, and nothing goes
  before its time.
- **Errors:** Meta's code decides. Rate limits and Meta's temporary errors (130429, 131000, 131016, 131056,
  133004, 5xx, timeouts) retry after 2, 4, 8, 16 minutes; anything final fails at once and shows as Not sent in
  Messages: bad number, template missing (132001), paused (132015) or disabled, policy, 190 token, the
  per-person marketing cap (131049: Meta says to wait at least 24 hours, and a retry inside them counts against
  the person again), marketing stopped by the person (131050), and an image or PDF Meta could not fetch or
  read (131053: check the link opens in a browser). A rejected token is logged as `WHATSAPP TOKEN REJECTED`.
- **Statuses** (sent, delivered, read, failed with its error) update the row by Meta's id or by our own
  (`biz_opaque_callback_data` = `pm:<id>`, well inside Meta's 512 characters), so a status that arrives before
  our write still lands, and a timeout after Meta accepted a message never sends it twice. A message Meta could
  not deliver within its TTL is dropped by Meta without a "delivered" status.
- **Webhook** `POST /api/webhooks/whatsapp`: the signature (`X-Hub-Signature-256`, the app secret) over the
  raw body; only our phone number id; only Indian mobiles (`91` and 10 digits), so a foreign number can never
  act for a patient. Taps, list picks and text go to `lib/replies.ts`; photos and voice notes go to the team
  as a note; reactions, edits and system notices are ignored. A database failure answers 500 so Meta sends
  it again; replies are recorded once by Meta's event id, and a button acts once per message.

## Endpoints

| Method | Path | Who | Used for |
| --- | --- | --- | --- |
| POST | `/api/jobs/tick` | `x-jobs-secret` (pg_cron, every 5 minutes) | Everything due, then the queue |
| GET | `/api/webhooks/whatsapp` | Meta | The webhook's one-time verification (`WHATSAPP_VERIFY_TOKEN`) |
| POST | `/api/webhooks/whatsapp` | Meta, signed | Taps, picks, text, statuses |
| POST | `/api/admin/whatsapp/templates/sync` | admin | Uploads the image and PDF samples, submits the missing templates; returns each one's status and category |
| GET | `/api/cards/doctor/:id` | anyone (public) | An active doctor's card fields, else 404 |
| GET | `/api/cards/counsellor/:id` | anyone (public) | An active salesperson's card fields, else 404 |
| GET | `/card/doctor/<id>/`, `/card/counsellor/<id>/` (web app) | anyone (public, noindex) | The card as a PNG, else 404 |
| GET | `/files/inrange-blood-test-guide.pdf`, `/files/inrange-range-assessment.pdf` (web app) | anyone (public, noindex, never linked) | The PDFs messages carry |
| GET | `/api/doctor/whatsapp` | doctor | `{ on, mobile }` (`getWhatsAppAlerts`) |
| PUT | `/api/doctor/whatsapp` | doctor | `{ on }`: the opt-in recorded or revoked (`setWhatsAppAlerts`) |
| GET | `/api/sales/whatsapp` | salesperson (an admin gets 403) | `{ on, mobile }` (`getSalesWhatsApp`) |
| PUT | `/api/sales/whatsapp` | salesperson (an admin gets 403) | `{ on }`: the opt-in recorded or revoked (`setSalesWhatsApp`) |
| PATCH | `/api/patient/reminders` | patient | Only the switches sent change (`whatsappReminders` is the consent) |
| GET | `/api/admin/medicine/messages?patientId=&status=` | admin, coach | Every message, sent or not and why (a patient's list is logged) |
| POST | `/api/admin/medicine/messages/:id/reply` | admin, test mode only | Plays a reply, "Call me back" (`CALLBACK`) included (logged with who played it) |

`rangeReport(patientId, reportId, counsellorName)` in `lib/notices.ts` is what the range report's code calls
when a report is published; it never throws.

## What Meta's documentation says (checked 4 Dec 2026)

- **Graph version.** The versions table lists v26.0 (released 29 Jul 2026, no end date yet) as the newest, so
  the code's v26.0 stays; some pages already show v27.0 in their examples.
  [developers.facebook.com/docs/graph-api/changelog/versions](https://developers.facebook.com/docs/graph-api/changelog/versions)
- **Creating a template with an image or PDF.** The `HEADER` component takes `format` `IMAGE`, `VIDEO`, `GIF`
  (marketing only) or `DOCUMENT`, and `example.header_handle`: an array with the handle of a sample uploaded
  through the Resumable Upload API. The sample is reviewed with the template.
  [templates/template-media](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-media/),
  [templates/components](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/components),
  [templates/overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview)
- **The Resumable Upload API.** `POST /<APP_ID>/uploads?file_name=&file_length=&file_type=` (the Meta app's
  id; types PDF, JPEG, PNG, MP4) answers `{ id: "upload:<session>" }`; then `POST /upload:<session>` with the
  header `Authorization: OAuth <token>` (it fails without it) and `file_offset: 0`, the bytes as the body,
  answers `{ h: "<handle>" }`. It takes a user access token; a system user's token is one, if that system user
  is assigned to the app. The handle (shaped like `4::aW...`) is only for the template's sample, never for
  sending. [docs/graph-api/guides/upload](https://developers.facebook.com/docs/graph-api/guides/upload)
- **Sending one.** A `header` component with one parameter: `{ type: "image", image: { link } }` or
  `{ type: "document", document: { link, filename } }`, by `link` (public, or the send fails) or by an
  uploaded media `id` (Meta recommends ids; we send links, since our files and cards are public and the
  cards change per person). Meta keeps a linked file for 10 minutes. Images JPEG or PNG up to 5 MB, 8-bit,
  edges up to 4,096 px; documents (PDF among them) up to 100 MB; the filename's extension picks the icon.
  [templates/template-media](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-media/),
  [business-phone-numbers/media](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/media),
  [messages/document-messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/document-messages),
  [messages/send-messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages)
- **Categories.** Marketing, Utility, Authentication. Utility must be non-promotional and about something the
  person did or asked for; mixed or vague templates are Marketing. Since 9 Apr 2025 a "utility" template Meta
  judges to be marketing is approved as MARKETING (`allow_category_change` is no longer needed). Approved
  templates are re-checked continually; a change to Marketing comes with a day's notice (none for businesses
  already warned, since 16 Apr 2025) by email, WhatsApp Manager and the `template_category_update` webhook, the
  template stays approved, and there are 60 days to appeal. Repeated miscategorising brings limits (131064).
  [templates/template-categorization](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization),
  [templates/utility-templates](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/utility-templates/utility-templates)
- **Marketing on the Cloud API.** Marketing templates may still be sent through `/messages` unless marketing
  is turned off for the Cloud API (then 131063).
  [marketing-messages/send-marketing-messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/marketing-messages/send-marketing-messages)
- **Per-person marketing caps.** Meta may hold back a marketing template from someone who has had enough
  marketing lately, based on their engagement: the status is failed with 131049; wait at least 24 hours
  before trying again. Marketing sent inside an open 24-hour service window does not count.
  [templates/marketing-templates/per-user-limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/marketing-templates/per-user-limits)
- **Error codes.** 131049 (above; "retrying does not guarantee delivery"), 131050 (the person stopped
  marketing messages: do not retry), 131053 (the media could not be uploaded: check its type), 132001
  (template missing or not approved), 132015 (paused for low quality: edit it, then retry once approved).
  [support/error-codes](https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes)
- **Opt-in.** The opt-in must say the person is agreeing to messages and name the business; it may be general
  (not only for WhatsApp) where local law allows; Meta recommends a separate opt-in per category and clear
  ways to opt out of a category. WhatsApp's own marketing stop and resume arrive on the `user_preferences`
  webhook.
  [getting-opt-in](https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in),
  [webhooks/reference/user_preferences](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/user_preferences)
- **TTL** (`message_send_ttl_seconds`). Utility: 30 seconds to 12 hours (default 30 days); Marketing: 12
  hours to 30 days, but only through the Marketing Messages API; a recategorised template loses its TTL; Meta
  drops what it could not deliver in time without telling us.
  [templates/time-to-live](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/time-to-live),
  [marketing-messages/send-marketing-messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/marketing-messages/send-marketing-messages)
- **`biz_opaque_callback_data`.** Up to 512 characters, returned on the status webhooks when set; nothing about
  it changes for headers or categories.
  [webhooks/reference/messages/status](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/status)

What the code had that the documentation contradicts, fixed on 4 Dec 2026: 131049 and 132015 were retried
every few minutes (now final), and this page said a paused template fails at once while the code retried it.

## Turning it on (in order)

Each step says exactly what to do. `<ref>` is the Supabase project's reference (the part before
`.supabase.co`); run the `supabase` commands from the repository folder, signed in to that project.

1. **Migrations:** `supabase db push`. This applies every migration not yet run, including `20261117000100`
   and `20261117000200` (the queue and the tick) and `20261204000400` (the card columns). The tick does
   nothing until step 4.
2. **The website first:** deploy the web app (Vercel) with this change. Then check in a browser, on the real
   domain, that these open: `https://inrangemed.com/files/inrange-blood-test-guide.pdf`,
   `https://inrangemed.com/files/inrange-range-assessment.pdf`,
   `https://inrangemed.com/files/sample-doctor-card.png`, and `https://inrangemed.com/card/doctor/<a doctor's
   id>/` (the card PNG). Meta reads all of these, so they must open without any sign-in or Vercel protection.
3. **The API:** `supabase functions deploy api`, then make sure it links to the real site:
   `supabase secrets set APP_URL=https://inrangemed.com` (no slash at the end). Every link, card and PDF in a
   message starts with it.
4. **The tick:** `supabase secrets set JOBS_SECRET=<long random>`, then in the SQL editor:
   `select vault.create_secret('<the same value>', 'jobs_secret');` and
   `select vault.create_secret('https://<ref>.supabase.co/functions/v1/api/jobs/tick?forceFunctionRegion=ap-south-1', 'tick_url');`
   The medicine queue then shows "Checked x min ago".
5. **Meta's keys**, from WhatsApp Manager and the Meta app (inrange's verified business number), all in one
   command:
   `supabase secrets set WHATSAPP_TOKEN=... WHATSAPP_PHONE_NUMBER_ID=... WHATSAPP_BUSINESS_ACCOUNT_ID=... WHATSAPP_APP_SECRET=... WHATSAPP_VERIFY_TOKEN=... WHATSAPP_APP_ID=...`
   - `WHATSAPP_TOKEN`: a system user's permanent token with `whatsapp_business_messaging` and
     `whatsapp_business_management`; the system user must be assigned to the Meta app below.
   - `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_BUSINESS_ACCOUNT_ID`: WhatsApp Manager > the number, and the
     account's id.
   - `WHATSAPP_APP_SECRET`: the Meta app's secret (App settings > Basic); it signs the webhook.
   - `WHATSAPP_VERIFY_TOKEN`: any long word you choose; you type the same word in step 6.
   - `WHATSAPP_APP_ID` (new, 4 Dec 2026): the Meta app's id (App settings > Basic > App ID). Only the template
     sync uses it, to upload the image and PDF samples.
   Live needs the token, the number id and the app secret; `https://<ref>.supabase.co/functions/v1/api/health`
   then says `whatsapp: live`.
6. **The webhook:** in the Meta app, WhatsApp > Configuration: callback URL
   `https://<ref>.supabase.co/functions/v1/api/webhooks/whatsapp?forceFunctionRegion=ap-south-1`, verify token
   from step 5, and subscribe to `messages` (taps, replies and delivery statuses all arrive on it).
7. **The cards:** fill in each salesperson's card (photo, title, years, patients served, about, helps with)
   and the doctors' card fields. The counsellor's introduction goes only for a salesperson with a photo; empty
   fields are simply left off a card.
8. **The templates:** sign in to the admin, open Messages (the WhatsApp tab) and press "Send templates to
   WhatsApp for approval" (5 Dec 2026; before WhatsApp is connected the tab says so instead). Or, from the
   browser's console (right click > Inspect > Console):
   `fetch("https://<ref>.supabase.co/functions/v1/api/admin/whatsapp/templates/sync", { method: "POST", headers: { Authorization: "Bearer " + localStorage.getItem("inrange_auth_token") } }).then(r => r.json()).then(r => console.table(r.data))`
   It lists every template with its status and category. PENDING turns APPROVED within minutes (up to 24
   hours); run it again to see. A note says what to fix: "Set WHATSAPP_APP_ID..." (step 5), "the sample ...
   answered 404: deploy the site first" (step 2), or "Meta made it MARKETING" (reword it under a new name).
   Until a template is approved its messages fail as final and show as Not sent.
9. **Try it on your own phone** (a real number, not one in `TEST_MOBILES`): sign up, tick WhatsApp in
   onboarding, and check the guide arrives about 30 minutes later; book a blood test and a consultation and
   check the PDF and the doctor's card arrive.
10. **Before live patients:** unset `TEST_OTP` or drop the pilot doctors from `TEST_MOBILES`.

## Open points (for the client and counsel)

- **The brochure's content.** `inrange-range-assessment.pdf` shows a price (₹1,799), names a medicine class
  ("our GLP-1 programme"), states a consultation length ("20 minutes") and quotes prevalence figures. The
  site's rules ban "GLP-1" in anything public and any consultation length anywhere; the PDF is public by its
  address (Meta must fetch it), though never linked or indexed. Meta reviews it with the template, and
  prescription medicine is a Regulated Vertical in WhatsApp's policy, so the template may be rejected. A
  version without the medicine class and the length would be safer; replace the file under a new name and
  template name to change it.
- **The consent's wording.** The `WHATSAPP` consent speaks of updates about care, not of messages about
  inrange's programmes. Meta accepts a general opt-in naming the business and recommends one per category;
  the DPDP Act wants consent for a stated purpose. CONFIRM with counsel; the cautious fix is to add the
  brochure's purpose to the consent text (a new consent version) or a separate optional consent.
- **The lab's name.** The confirmation now names Redcliffe Labs, as the client asked; elsewhere the app still
  keeps the lab's name out of what patients see.
- **The cards.** The client's card has a green plus on the wordmark; the brand rules keep the wordmark ink
  only (one constant in the card route, `PLUS`). A doctor's card can show "patients treated", which the NMC
  rule on patient counts in this repository's notes forbids in advertising: leave `patients_treated` empty
  until counsel agrees.

## Notes

- **Test mode** (no token): every message is recorded as sent with a `mock-` id and nothing leaves; an
  admin plays replies from Medicine > Messages. The flows, the checks and the timings all run as live.
- **Privacy (DPDP Act 2023):** WhatsApp is a separate optional consent, Meta is a processor for message
  content (names, times, order numbers), and nothing clinical is in a message body. Every look at a
  patient's messages in the admin is logged.
- **Not built:** the WhatsApp authentication template for sign-in codes (Firebase sends them today), BSUIDs
  for people who hide their number behind a username (their replies are dropped until they are mapped),
  the `user_preferences` webhook, a "sync templates" button in the admin, and alerts to the care team for
  critical tasks (the medicine queue shows them).
