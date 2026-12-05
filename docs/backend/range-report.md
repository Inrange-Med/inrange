# The range report

## Purpose

A patient's blood test explained in plain words, with the programme their counsellor (the salesperson)
recommends. The salesperson makes it on the sales call, talks the patient through it, and shares it: it
opens in the patient's app, and a WhatsApp message links to it. Client call, 3 Dec 2026; the client's own
sample ("Range Report.pdf", 2 Dec 2026) is the design.

- Backend: `lib/rangeReport.ts` (the markers, the maths and every sentence), `lib/labRead.ts` (reads a
  report file into values), `routes/rangeReport.ts` (who may do what), `integrations/redcliffe.ts`
  `reportValues` (the lab's own values). Schema: `migrations/20261204000300_range_report.sql`.
- App: `src/features/range-report/RangeReportForm.tsx` (the salesperson's form, at
  `/sales/leads/<id>/range-report` and `/admin/medicine/leads/<id>/range-report`),
  `RangeReportView.tsx` (the report, at `/range-report/<id>`), the "Range report" panel on the lead page,
  and "Your range report" on the patient's Reports page.

## How one is made

1. **Check their details.** Age, height and weight as typed at sign-up; the salesperson confirms them on the
   call and corrects what is wrong. The corrected figures stay with the report and are logged with the old ones;
   the patient's profile is not changed (the doctor prescribes from it). BMI works itself out.
2. **Blood test values.** "Fill in from the report" fills the table: for a home test booked through us, the
   lab's own values and reference ranges (Redcliffe `get-digital-report`); for any other report, Claude
   reads the PDF or photo (needs `ANTHROPIC_API_KEY`). Without either the values are typed. In every case
   the salesperson checks each line against the report before going on. A value's normal range is the
   one printed on the report; left empty, ours is used.
3. **Programme.** The plan to recommend, and the medicine the doctor named on the call, as a pack of 3 or 6
   months no longer than the programme (5 Dec 2026 call: the counsellor is on the consultation and hears it; a
   prescription is not needed first). Prices are the pricing sheet's customer side only: the programme's MRP
   and price (`plans.mrp_rupees`, `price_rupees`), the pack's printed MRP (one pen a month on the usual
   step-up, `medicines.mrp_paise`) and its price after the pack's discount (`medicine_discounts`: 13%, 14% from
   6 months). The report shows the MRP struck through, what they pay, what they save and about how much a
   month. No cost, floor or margin is read or sent anywhere.
4. **Make the report** stores it and opens it. **Share** lets the patient open it and queues the WhatsApp
   message (`range_report_ready`, whatsapp.md). **Save as PDF** prints it to A4.

## What is worked out, and how

- **In range, borderline, high, low:** against the range on the row. Borderline is in range but within 6% of
  an edge (or above a watch level: fasting insulin above 15).
- **"Up to" ranges** (4 Dec 2026, the first real lab report): the lab sends a lower limit of 0 for one-sided
  ranges (HbA1c 0 to 5.6, cholesterol 0 to 200, SGPT 0 to 50). A lower limit of 0 with an upper limit reads
  "up to 5.6" and has no lower bound for the status or the bar, so a low value is never "close to the edge".
- **No doctor yet** (no consultation so far): the plan lines name none ("4 doctor reviews, one every month"),
  the care team section shows the counsellor alone, and the plan card says "Your programme".
- **HOMA-IR** when the lab did not print it: fasting sugar x fasting insulin / 405.
- **Hidden markers:** triglyceride : HDL ratio; atherogenic index log10(TG/HDL, both in mmol/L); TyG index
  ln(TG x fasting sugar / 2); remnant cholesterol (total - LDL - HDL).
- **What it adds up to:** fixed wording per group (sugar, heart, liver, nutrients, thyroid, kidney), chosen
  by which values are out. No sentence is written by a model.
- **Targets:** weight 5% down by month 4 and 12% by month 12; each out-of-range marker halfway to its range
  by the end of the programme and in range by month 12. Shown as targets, with "no promise".
- **What is possible** (about 21%, Jastreboff et al., NEJM 2022) shows only when the plan is with a medicine.

`deno run lib/rangeReport.ts` checks all of this against the sample's own figures (26 / 5 / 12 for its
values, HOMA-IR 4.8, TyG 9.18, atherogenic index 0.32, remnant 37, weight targets 79.8 and 73.9), and the
"up to" ranges and the plan lines with no doctor.

## Endpoints

| Method | Path | Who | Used for |
| --- | --- | --- | --- |
| GET | `/api/sales/patients/:id/range-report` | their salesperson, admin | What the form starts from (`getRangeReportDraft`) |
| POST | `/api/sales/patients/:id/range-report/read` | same | `{ reportId }`: the values off one report (`readReportValues`) |
| POST | `/api/sales/patients/:id/range-report` | same | `{ age, heightCm, weightKg, values, planId, medicine }` makes one (`makeRangeReport`) |
| POST | `/api/sales/range-reports/:id/send` | same | Shares it with the patient (`sendRangeReport`) |
| GET | `/api/range-reports/mine` | patient | Their latest shared report, or null (`getMyRangeReport`) |
| GET | `/api/range-reports/:id` | their salesperson, admin, a treating doctor; the patient once shared | The report (`getRangeReport`) |

## Notes

- **Each report is kept as made** (`range_reports.data`), with what it was made from (`input`), so there is a
  record of what a patient was told. A new one never changes an old one.
- **Privacy:** from this call on a salesperson sees their own leads' lab values. Every opening of the form,
  every read of a report and every opening of a report by staff is written to `audit_log`. No lab value goes
  to WhatsApp: the message links to the signed-in app.
- **Layout (5 Dec 2026): the client's PDF, sheet for sheet**, with its numbered sections, "Doctor's note" labels and
  the doctor's line on the care team sheet, as the client asked. These words are fixed text, not written by the
  patient's doctor: counsel and each doctor should agree to them.
- **Superseded:** the notes were first labelled "From your care team", not "Doctor's note". The call asked for the wording to be
  shown as the doctor's. Nothing here is written by the patient's doctor, and telling a patient it was is
  the kind of claim counsel and the NMC rules would strike. It is one label in `RangeReportView.tsx`.
- **To confirm:** the medical lead signs off every sentence and default range in `lib/rangeReport.ts`; counsel
  the "what is possible" page; Redcliffe's `get-digital-report` answer has not been seen on a real booking
  yet (the mapping follows their written type), so the first real one should be checked against the PDF.
