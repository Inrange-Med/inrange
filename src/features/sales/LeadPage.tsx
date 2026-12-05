"use client";

/*
  One lead, on its own page, for their salesperson (and for an admin). In the order the work happens
  (23 Nov 2026 call): the steps the lead has passed, the one thing to do next, then
    Plan         pick the plan, send it. The customer pays in their app or with the link shown here; the
                 page keeps asking Razorpay, and once it is paid the plan starts by itself. A payment made
                 another way is added by its payment ID
    Sales form   after the payment. Customer, number, plan, amount, payment ID, salesperson and doctor come
                 from the system; the salesperson picks the condition and the programme and adds remarks
    After a call the sheet's status (follow up with a day, no response, on hold, lost with a reason) and a
                 remark. Won is never chosen: a payment marks it
    Details      what the team's sheet tracks, all from the system
  Range report a link to the form that makes it (features/range-report), once their report is in
  4 Dec 2026: the consultation is booked by hand whatever stands open (the page says what does); the
  Blood report panel lists their reports with the review in words and Open report (an admin approves or
  declines right there), and books their home blood test once the Nano plan is paid; Sign-up says where
  they came from. Never here: the prescription itself or the doctor's notes. Opening the page is logged.
  5 Dec 2026: an admin can take a team member who signed up to try the product off the dashboards (Team brings back).
*/

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import BackLink from "@/components/ui/BackLink";
import DatePicker from "@/components/ui/DatePicker";
import ErrorNotice from "@/components/ui/ErrorNotice";
import LoadingSkeleton from "@/components/ui/LoadingSkeleton";
import { useToast } from "@/components/ui/ToastProvider";
import PatientLabSection from "@/features/lab-booking/PatientLab";
import { when } from "@/features/medicine-queue/words";
import TakeOffDashboards from "@/features/off-dashboards/TakeOffDashboards";
import BloodReports from "@/features/report-review/BloodReports";
import { useApiResource } from "@/hooks/useApiResource";
import {
  clockTime,
  combineDateAndTime,
  relativeDayName,
  shortDate,
  toApiDate,
  weekdayShort,
} from "@/lib/format/dateTime";
import { formatRupees } from "@/lib/format/money";
import { spacedMobile } from "@/lib/format/phone";
import { errorMessage } from "@/lib/http/apiClient";
import {
  actOnSalesLink,
  addLeadUpdate,
  bookLeadConsultation,
  getLeadSlots,
  getLead,
  getSalesCallLink,
  getSalesMe,
  listPlansOnSale,
  listSalesTeam,
  makeNanoLink,
  makeSalesLink,
  recordSale,
  saveSaleForm,
  setLeadSalesperson,
} from "@/services/salesService";
import type {
  CallStatus,
  LeadDetail,
  LostReason,
  LeadStage,
  PaymentLink,
  PlanOnSale,
  Sale,
} from "@/types/sales";
import {
  bloodTestWords,
  callWhen,
  nextAction,
  REASON_WORDS,
  STATUS_WORDS,
} from "./leadWords";
import surfaceStyles from "@/components/ui/styles/StaffSurfaces.module.css";
import s from "@/components/ui/styles/StaffPanels.module.css";
import p from "./LeadPage.module.css";

const STEPS: { label: string; from: LeadStage }[] = [
  { label: "Signed up", from: "NEW" },
  { label: "Nano plan paid", from: "PAID" },
  { label: "Blood test booked", from: "TEST_BOOKED" },
  { label: "Report in", from: "REPORT_IN" },
  { label: "Consultation", from: "CONSULT_BOOKED" },
  { label: "On a plan", from: "ON_PLAN" },
];
const ORDER: LeadStage[] = [
  "NEW",
  "PAID",
  "TEST_BOOKED",
  "REPORT_IN",
  "CONSULT_BOOKED",
  "CONSULTED",
  "LINK_SENT",
  "ON_PLAN",
];

/** The conditions and programmes inrange treats; the form offers these and nothing typed. */
const CONDITIONS = [
  "Obesity",
  "Type 2 diabetes",
  "Obesity and type 2 diabetes",
  "Other",
];
const PROGRAMMES = ["Weight care", "Diabetes care"];

const CONSULT: Record<LeadDetail["consultations"][number]["status"], string> = {
  Booked: "Booked",
  InProgress: "In progress",
  Completed: "Done",
  NoShow: "No one joined",
};

/** Whether the call is recorded (5 Dec 2026): before it, the patient's answer; after it, what came of it. */
const RECORDING: Record<
  LeadDetail["consultations"][number]["recording"],
  string
> = {
  AGREED: "Recording: they have agreed",
  SAID_NO: "Recording: they said no",
  NOT_ASKED: "Recording: they have not been asked yet",
  RECORDED: "Recorded",
  NOT_RECORDED: "Not recorded",
};

const planLabel = (plan: PlanOnSale) =>
  `${plan.months} months, ${formatRupees(plan.priceRupees)}`;

/** Where the report stands while there is none: "Collection booked for Fri 4 Dec", "No report yet." */
function reportWaiting(lead: LeadDetail["lead"]) {
  if (lead.eligibilityStage === "SAMPLE_COLLECTED")
    return "Sample collected. The report comes from the lab.";
  if (lead.eligibilityStage === "LAB_SCHEDULED" && lead.labOn) {
    const at = combineDateAndTime(lead.labOn, "12:00");
    return `Collection booked for ${weekdayShort(at)} ${shortDate(at)}.`;
  }
  return "No report yet.";
}

/** The Nano plan (the first consultation and the blood tests): the payment link for a lead who has not paid. */
function NanoPanel({
  data,
  onChanged,
}: {
  data: LeadDetail;
  onChanged: () => void;
}) {
  const toast = useToast();
  const { lead, nano, nanoLink } = data;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (work: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      toast(await work());
      onChanged();
    } catch (caught) {
      setProblem(errorMessage(caught, "That did not work. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const copy = (url: string) =>
    navigator.clipboard.writeText(url).then(
      () => true,
      () => false,
    );
  return (
    <section className={surfaceStyles.panel} aria-labelledby="nano-h">
      <h2 id="nano-h" className={surfaceStyles.h2}>
        Nano plan
      </h2>
      {lead.nanoPaid ? (
        <div>
          <p className={p.big}>Paid</p>
          <p className={`${surfaceStyles.muted} num`}>
            {lead.nanoPaidAt ? `${shortDate(lead.nanoPaidAt)}. ` : ""}
            {bloodTestWords(lead)}.
          </p>
        </div>
      ) : nanoLink ? (
        <LinkWaiting
          link={nanoLink}
          mobile={lead.mobile}
          busy={busy}
          onCopy={async () =>
            toast(
              (await copy(nanoLink.url))
                ? "Link copied"
                : "Select the link and copy it.",
            )
          }
          onCheck={() => run(() => actOnSalesLink(nanoLink.id, "check"))}
          onCancel={() => run(() => actOnSalesLink(nanoLink.id, "cancel"))}
        />
      ) : (
        <div className={p.form}>
          <div>
            <p className={`${p.big} num`}>
              Not paid{nano ? `, ${formatRupees(nano.priceRupees)}` : ""}
            </p>
            <p className={surfaceStyles.muted}>
              First consultation and blood tests. They can pay in the app, or on
              a link you send.
            </p>
          </div>
          <div className={p.actions}>
            <button
              type="button"
              className={p.btn}
              disabled={busy || !nano}
              onClick={() =>
                run(async () =>
                  (await copy(await makeNanoLink(lead.id)))
                    ? "Link made and copied."
                    : "Link made. It is below.",
                )
              }
            >
              {busy ? "Making" : "Make payment link"}
            </button>
            {/* the brochure, from the salesperson's own WhatsApp: the same file our number sends a lead who has not paid */}
            <a
              className={p.btnQuiet}
              target="_blank"
              rel="noreferrer"
              href={`https://wa.me/91${lead.mobile}?text=${encodeURIComponent(
                `Hi ${lead.name.split(" ")[0]}, here is what the range assessment at inrange covers: blood tests at home, a video consultation with a doctor and a call with your counsellor. ${typeof window === "undefined" ? "" : window.location.origin}/files/inrange-range-assessment.pdf`,
              )}`}
            >
              Send the brochure
            </a>
          </div>
        </div>
      )}
      {problem && (
        <p className={s.problem} role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}

/** The next 7 days as the day dropdown offers them: "Today", "Tomorrow", "Thu 3 Dec". */
const bookingDays = () =>
  Array.from({ length: 7 }, (_, i) => {
    const iso = toApiDate(new Date(Date.now() + i * 86_400_000));
    const at = combineDateAndTime(iso, "12:00");
    const day = relativeDayName(at);
    return {
      value: iso,
      label:
        day === "Today" || day === "Tomorrow" ? day : `${day} ${shortDate(at)}`,
    };
  });

/**
 * The consultation: the one booked (with a way to change its time), or the booking itself. The salesperson
 * books the first one whenever it suits the lead (4 Dec 2026), with what is still open (the review, the Nano
 * plan) said above the times and never in the way, and any follow-up, with the patient's own doctor. Three
 * choices, all from the system: doctor, day, time; then one button.
 */
function ConsultPanel({
  data,
  onChanged,
}: {
  data: LeadDetail;
  onChanged: () => void;
}) {
  const toast = useToast();
  const { lead } = data;
  const booked = data.consultations.find((a) => a.joinable) ?? null;
  // with none to come, the last one says whether it was recorded
  const last = booked ? null : (data.consultations[0] ?? null);
  const [moving, setMoving] = useState(false);
  const days = bookingDays();
  const [date, setDate] = useState(days[0].value);
  const [doctorId, setDoctorId] = useState("");
  const [slotId, setSlotId] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // a time is moved with the same doctor
  const withDoctor = booked ? booked.doctorId : doctorId;
  const picking = !booked || moving;
  const slots = useApiResource(
    picking ? `lead-slots-${lead.id}-${date}-${withDoctor}` : null,
    () => getLeadSlots(lead.id, date, withDoctor),
  );
  const can = slots.data;
  const chosen = can?.slots.find((x) => x.slotId === slotId) ?? null;

  const book = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      toast(await bookLeadConsultation(lead.id, chosen.slotId, booked?.id));
      setMoving(false);
      setSlotId("");
      onChanged();
    } catch (caught) {
      setProblem(errorMessage(caught, "Not booked. Try again."));
      slots.reload();
    } finally {
      setBusy(false);
    }
  };

  const picker = (
    <div className={p.form}>
      {!booked && can && can.notes.length > 0 && (
        <p className={surfaceStyles.muted}>
          {can.notes.join(" ")} You can still book it.
        </p>
      )}
      {!booked && can && can.doctors.length > 1 && (
        <label className={p.field}>
          Doctor
          <select
            className={s.input}
            value={doctorId}
            onChange={(e) => {
              setDoctorId(e.target.value);
              setSlotId("");
            }}
          >
            <option value="">
              {can.first ? "Any doctor" : "Any of their doctors"}
            </option>
            {can.doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={p.field}>
        Day
        <select
          className={s.input}
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setSlotId("");
          }}
        >
          {days
            .filter(
              (d) =>
                d.value === date || !can?.opensOn || d.value >= can.opensOn,
            )
            .map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
        </select>
      </label>
      {slots.error && !can ? (
        <ErrorNotice message={slots.error} onRetry={slots.reload} />
      ) : !can ? (
        <LoadingSkeleton />
      ) : can.slots.length === 0 ? (
        <p className={surfaceStyles.muted}>No free times this day.</p>
      ) : (
        <span className={s.chips} role="radiogroup" aria-label="Time">
          {can.slots.map((x) => (
            <button
              key={x.slotId}
              type="button"
              role="radio"
              aria-checked={slotId === x.slotId}
              data-on={slotId === x.slotId || undefined}
              className={`${s.chip} num`}
              onClick={() => setSlotId(x.slotId)}
            >
              {clockTime(new Date(combineDateAndTime(date, x.time)))}
            </button>
          ))}
        </span>
      )}
      <div className={p.actions}>
        <button
          type="button"
          className={p.btn}
          disabled={!chosen || busy}
          onClick={book}
        >
          {busy
            ? "Booking"
            : chosen
              ? `${booked ? "Change to" : "Book"} ${callWhen(combineDateAndTime(date, chosen.time)).toLowerCase()}, ${chosen.doctorName}`
              : "Choose a time"}
        </button>
        {moving && (
          <button
            type="button"
            className={surfaceStyles.textBtn}
            onClick={() => setMoving(false)}
          >
            Keep the time
          </button>
        )}
      </div>
    </div>
  );

  return (
    <section className={surfaceStyles.panel} aria-labelledby="consult-h">
      <h2 id="consult-h" className={surfaceStyles.h2}>
        Consultation
      </h2>
      {last?.recording && (
        <p className={surfaceStyles.muted}>
          Last consultation: {RECORDING[last.recording]}
        </p>
      )}
      {booked ? (
        <div className={p.form}>
          <div>
            <p className={`${p.big} num`}>{callWhen(booked.startsAt)}</p>
            <p className={surfaceStyles.muted}>
              {booked.visitType === "FIRST"
                ? "First consultation"
                : "Follow-up"}{" "}
              with {booked.doctorName}. The patient and the doctor were told.
            </p>
            {booked.recording && (
              <p className={surfaceStyles.muted}>
                {RECORDING[booked.recording]}
              </p>
            )}
          </div>
          {moving
            ? picker
            : booked.status === "Booked" && (
                <div className={p.actions}>
                  <button
                    type="button"
                    className={p.btnQuiet}
                    onClick={() => setMoving(true)}
                  >
                    Change time
                  </button>
                </div>
              )}
        </div>
      ) : can?.why ? (
        <p className={surfaceStyles.muted}>{can.why}</p>
      ) : (
        picker
      )}
      {problem && (
        <p className={s.problem} role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}

/** The plan: pick it and send it; then the link, until it is paid. */
function PlanPanel({
  data,
  plans,
  admin,
  onChanged,
}: {
  data: LeadDetail;
  plans: PlanOnSale[];
  admin: boolean;
  onChanged: () => void;
}) {
  const toast = useToast();
  const { lead } = data;
  const link = data.links.find((l) => l.status === "CREATED") ?? null;
  const [planId, setPlanId] = useState("");
  const [busy, setBusy] = useState(false);
  const [paidOpen, setPaidOpen] = useState(false);
  const [paymentId, setPaymentId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const run = async (work: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      toast(await work());
      onChanged();
    } catch (caught) {
      setProblem(errorMessage(caught, "That did not work. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      return false;
    }
  };
  const copyAndSay = async (url: string) =>
    toast((await copy(url)) ? "Link copied" : "Select the link and copy it.");

  const picker = (
    <label className={p.field}>
      Plan
      <select
        className={s.input}
        value={planId}
        onChange={(e) => setPlanId(e.target.value)}
      >
        <option value="">Choose a plan</option>
        {plans.map((plan) => (
          <option key={plan.id} value={plan.id}>
            {planLabel(plan)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section className={surfaceStyles.panel} aria-labelledby="plan-h">
      <h2 id="plan-h" className={surfaceStyles.h2}>
        Plan
      </h2>
      {lead.planName ? (
        <div>
          <p className={p.big}>{lead.planName}</p>
          <p className={`${surfaceStyles.muted} num`}>
            Paid. Started{" "}
            {lead.planStartedAt ? shortDate(lead.planStartedAt) : ""}
            {lead.planEndsAt ? `, ends ${shortDate(lead.planEndsAt)}` : ""}.
          </p>
        </div>
      ) : link ? (
        <LinkWaiting
          link={link}
          mobile={lead.mobile}
          busy={busy}
          onCopy={() => copyAndSay(link.url)}
          onCheck={() => run(() => actOnSalesLink(link.id, "check"))}
          onCancel={() => run(() => actOnSalesLink(link.id, "cancel"))}
        />
      ) : (
        <div className={p.form}>
          {picker}
          <div className={p.actions}>
            <button
              type="button"
              className={p.btn}
              disabled={!planId || busy}
              onClick={() =>
                run(async () => {
                  const made = await makeSalesLink(lead.id, {
                    planId,
                    discountPercent: 0,
                    coachPreference: "",
                    note: "",
                    ...(admin ? { salespersonId: lead.salespersonId } : {}),
                  });
                  return (await copy(made.url))
                    ? "Plan sent. Link copied."
                    : "Plan sent. The link is below.";
                })
              }
            >
              {busy ? "Sending" : "Send plan"}
            </button>
            <button
              type="button"
              className={surfaceStyles.textBtn}
              onClick={() => setPaidOpen(!paidOpen)}
            >
              Already paid
            </button>
          </div>
          {paidOpen && (
            <div className={p.form}>
              <label className={p.field}>
                Razorpay payment ID
                <input
                  className={s.input}
                  value={paymentId}
                  maxLength={40}
                  placeholder="pay_..."
                  onChange={(e) => setPaymentId(e.target.value)}
                />
              </label>
              <div className={p.actions}>
                <button
                  type="button"
                  className={p.btnQuiet}
                  disabled={!planId || !paymentId.trim() || busy}
                  onClick={() => {
                    if (!/^pay_\w{6,}$/.test(paymentId.trim()))
                      return setProblem("A payment ID starts with pay_.");
                    run(() =>
                      recordSale(lead.id, {
                        planId,
                        paymentId: paymentId.trim(),
                        coachPreference: "",
                        note: "",
                      }),
                    );
                  }}
                >
                  Start plan
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {problem && (
        <p className={s.problem} role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}

function LinkWaiting({
  link,
  mobile,
  busy,
  onCopy,
  onCheck,
  onCancel,
}: {
  link: PaymentLink;
  mobile: string;
  busy: boolean;
  onCopy: () => void;
  onCheck: () => void;
  onCancel: () => void;
}) {
  const nano = link.purpose === "CARE_PACKAGE";
  const words = nano
    ? `inrange: your first consultation and blood tests, ${formatRupees(link.amountRupees)}. Pay here: ${link.url}`
    : `Your inrange plan (${link.planName}, ${formatRupees(link.amountRupees)}). Pay here: ${link.url}`;
  return (
    <div className={p.form}>
      <div>
        <p className={`${p.big} num`}>
          {link.planName}, {formatRupees(link.amountRupees)}
        </p>
        <p className={surfaceStyles.muted}>
          {nano
            ? "Waiting for payment. This page updates by itself when they pay."
            : "Waiting for payment. The plan starts when they pay."}
        </p>
      </div>
      <label className={p.field}>
        Payment link
        <input
          className={`${s.input} num`}
          readOnly
          value={link.url}
          onFocus={(e) => e.target.select()}
        />
      </label>
      <div className={p.actions}>
        <button type="button" className={p.btn} onClick={onCopy}>
          Copy link
        </button>
        <a
          className={p.btnQuiet}
          href={`https://wa.me/91${mobile}?text=${encodeURIComponent(words)}`}
          target="_blank"
          rel="noreferrer"
        >
          Send on WhatsApp
        </a>
        <button
          type="button"
          className={p.btnQuiet}
          disabled={busy}
          onClick={onCheck}
        >
          Check payment
        </button>
        <button
          type="button"
          className={surfaceStyles.textBtn}
          disabled={busy}
          onClick={onCancel}
        >
          Cancel link
        </button>
      </div>
    </div>
  );
}

/** The sales form: what the system knows, and the three things the salesperson adds. */
function SaleFormPanel({
  data,
  sale,
  onSaved,
}: {
  data: LeadDetail;
  sale: Sale;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [condition, setCondition] = useState(sale.condition ?? "");
  const [programme, setProgramme] = useState(sale.programme ?? "");
  const [note, setNote] = useState(sale.note ?? "");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await saveSaleForm(data.lead.id, {
        condition,
        programme,
        note: note.trim(),
      });
      toast("Sales form saved");
      onSaved();
    } catch (caught) {
      toast(errorMessage(caught, "Not saved. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const pick = (
    label: string,
    value: string,
    set: (v: string) => void,
    options: string[],
  ) => (
    <label className={p.field}>
      {label}
      <select
        className={s.input}
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        <option value="">Choose</option>
        {/* an older form's own words stay choosable */}
        {value && !options.includes(value) && <option>{value}</option>}
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );

  return (
    <section className={surfaceStyles.panel} aria-labelledby="form-h">
      <div className={p.headRow}>
        <h2 id="form-h" className={surfaceStyles.h2}>
          Sales form
        </h2>
        <span
          className={surfaceStyles.pill}
          data-tone={sale.submittedAt ? "ok" : "new"}
        >
          {sale.submittedAt
            ? `Submitted ${shortDate(sale.submittedAt)}`
            : "To fill in"}
        </span>
      </div>
      <dl className={s.facts}>
        <div>
          <dt>Customer</dt>
          <dd>{data.lead.name}</dd>
        </div>
        <div>
          <dt>Number</dt>
          <dd className="num">{spacedMobile(data.lead.mobile)}</dd>
        </div>
        <div>
          <dt>Plan</dt>
          <dd>{sale.planName}</dd>
        </div>
        <div>
          <dt>Amount received</dt>
          <dd className="num">
            {sale.amountRupees != null
              ? formatRupees(sale.amountRupees)
              : "Not on record"}
          </dd>
        </div>
        <div>
          <dt>Payment ID</dt>
          <dd className="num">{sale.paymentId ?? "Not on record"}</dd>
        </div>
        <div>
          <dt>Salesperson</dt>
          <dd>
            {sale.salesperson ?? data.lead.salesperson ?? "Not on record"}
          </dd>
        </div>
        <div>
          <dt>Doctor</dt>
          <dd>{data.lead.doctors ?? "None yet"}</dd>
        </div>
      </dl>
      <div className={p.form}>
        {pick("Medical condition", condition, setCondition, CONDITIONS)}
        {pick("Programme", programme, setProgramme, PROGRAMMES)}
        <label className={p.field}>
          Remarks
          <textarea
            className={s.textarea}
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <div className={p.actions}>
          <button
            type="button"
            className={p.btn}
            disabled={busy || !condition || !programme}
            onClick={save}
          >
            {busy ? "Saving" : sale.submittedAt ? "Save changes" : "Submit"}
          </button>
        </div>
      </div>
    </section>
  );
}

/** After a call: how it went, a remark, when to call again; every note stays below. */
function CallsPanel({
  data,
  onSaved,
}: {
  data: LeadDetail;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [status, setStatus] = useState<CallStatus | "">("");
  const [reason, setReason] = useState<LostReason | "">("");
  const [remark, setRemark] = useState("");
  const [followUpOn, setFollowUpOn] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await addLeadUpdate(data.lead.id, {
        callStatus: status || null,
        reason: status === "LOST" ? reason || null : null,
        remark: remark.trim(),
        followUpOn: status === "FOLLOW_UP" ? followUpOn || null : null,
      });
      toast("Saved");
      setStatus("");
      setReason("");
      setRemark("");
      setFollowUpOn("");
      onSaved();
    } catch (caught) {
      toast(errorMessage(caught, "Not saved. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={surfaceStyles.panel} aria-labelledby="calls-h">
      <h2 id="calls-h" className={surfaceStyles.h2}>
        After a call
      </h2>
      <div className={p.form}>
        <label className={p.field}>
          Status
          <select
            className={s.input}
            value={status}
            onChange={(e) => setStatus(e.target.value as CallStatus | "")}
          >
            <option value="">Choose a status</option>
            {(["FOLLOW_UP", "NO_RESPONSE", "HOLD", "LOST"] as const).map(
              (value) => (
                <option key={value} value={value}>
                  {STATUS_WORDS[value]}
                </option>
              ),
            )}
          </select>
        </label>
        {status === "LOST" && (
          <label className={p.field}>
            Reason
            <select
              className={s.input}
              value={reason}
              onChange={(e) => setReason(e.target.value as LostReason | "")}
            >
              <option value="">Choose a reason</option>
              {(Object.keys(REASON_WORDS) as LostReason[]).map((value) => (
                <option key={value} value={value}>
                  {REASON_WORDS[value]}
                </option>
              ))}
            </select>
          </label>
        )}
        {status === "FOLLOW_UP" && (
          <DatePicker
            label="Call again on"
            value={followUpOn}
            min={toApiDate(new Date())}
            placeholder="Call again on"
            onChange={setFollowUpOn}
          />
        )}
        <label className={p.field}>
          Remark
          <input
            className={s.input}
            value={remark}
            maxLength={2000}
            placeholder="What they said"
            onChange={(e) => setRemark(e.target.value)}
          />
        </label>
        <div className={p.actions}>
          <button
            type="button"
            className={p.btn}
            disabled={
              busy ||
              (!status && !remark.trim()) ||
              (status === "LOST" && !reason) ||
              (status === "FOLLOW_UP" && !followUpOn)
            }
            onClick={save}
          >
            {busy ? "Saving" : "Save"}
          </button>
        </div>
      </div>
      {data.updates.length > 0 && (
        <ol className={s.timeline}>
          {data.updates.map((u) => (
            <li key={u.id}>
              <time dateTime={u.at}>{when(u.at)}</time>
              <span>
                <strong className={s.pre}>
                  {[
                    u.status && STATUS_WORDS[u.status],
                    u.reason && REASON_WORDS[u.reason],
                    u.remark,
                    u.followUpOn && `Call again ${shortDate(u.followUpOn)}`,
                  ]
                    .filter(Boolean)
                    .join(". ")}
                </strong>
                <span className={s.reply}>{u.by}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default function LeadPage({
  leadId,
  admin = false,
}: {
  leadId: string;
  admin?: boolean;
}) {
  const toast = useToast();
  const router = useRouter();
  const detail = useApiResource(`lead-${leadId}`, () => getLead(leadId));
  const plans = useApiResource("plans-on-sale", listPlansOnSale);
  // an admin, or a sales lead on /sales, gives the lead to someone on the sales team
  const me = useApiResource(admin ? null : "sales-me", getSalesMe);
  const everyone = admin || Boolean(me.data?.admin);
  const team = useApiResource(everyone ? "sales-team" : null, listSalesTeam);
  const data = detail.data?.lead.id === leadId ? detail.data : null;
  const lead = data?.lead;
  const waiting = lead?.stage === "LINK_SENT" || Boolean(data?.nanoLink);
  const reload = detail.reload;

  // a link is waiting: the page asks again every 15 seconds (the server asks Razorpay), so a payment shows by itself
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") reload();
    }, 15000);
    return () => clearInterval(timer);
  }, [waiting, reload]);

  const join = async (callId: string) => {
    // opened before the wait, so the browser treats the new tab as the person's own click
    const tab = window.open("", "_blank");
    try {
      (tab ?? window).location.assign(await getSalesCallLink(callId));
    } catch (caught) {
      tab?.close();
      toast(errorMessage(caught, "The call could not be opened."));
    }
  };

  const back = admin
    ? { href: "/admin/medicine?tab=sales", label: "Leads" }
    : { href: "/sales", label: "Leads" };

  if (detail.error && !data)
    return (
      <main className={surfaceStyles.page}>
        <BackLink {...back} />
        <ErrorNotice message={detail.error} onRetry={detail.reload} />
      </main>
    );
  if (!data || !lead)
    return (
      <main className={surfaceStyles.page}>
        <LoadingSkeleton />
      </main>
    );

  const at = ORDER.indexOf(lead.stage);
  const next = nextAction(lead);
  const sellers = (team.data ?? []).filter((x) => x.active);
  // the Nano plan is paid and the collection is still to book, or booked and still to happen (to move it)
  const bookTest =
    lead.nanoPaid &&
    !lead.planName &&
    (lead.labCredit || lead.eligibilityStage === "LAB_SCHEDULED");

  return (
    <main className={surfaceStyles.page}>
      <div className={surfaceStyles.pageHead}>
        <BackLink {...back} />
        <h1>{lead.name}</h1>
        <p className="num">
          <a href={`tel:+91${lead.mobile}`}>{spacedMobile(lead.mobile)}</a>
          {lead.email ? `, ${lead.email}` : ""}
        </p>
      </div>

      <ol className={p.steps} aria-label="Where they are">
        {STEPS.map((step, i) => {
          const from = ORDER.indexOf(step.from);
          const nextFrom =
            i + 1 < STEPS.length ? ORDER.indexOf(STEPS[i + 1].from) : 99;
          return (
            <li
              key={step.label}
              data-done={at >= from}
              aria-current={at >= from && at < nextFrom ? "step" : undefined}
            >
              {step.label}
            </li>
          );
        })}
      </ol>

      <div className={p.next}>
        <p>
          {next.line}
          {next.small && <small>{next.small}</small>}
        </p>
        {lead.nextCallId && (
          <button
            type="button"
            className={p.btnLight}
            onClick={() => join(lead.nextCallId!)}
          >
            Join the call
          </button>
        )}
      </div>

      <div className={p.cols}>
        <div className={p.col}>
          {!lead.planName && (lead.nanoPaid || lead.stage === "NEW") && (
            <NanoPanel
              key={`nano-${data.nanoLink?.id ?? ""}-${lead.nanoPaid}`}
              data={data}
              onChanged={reload}
            />
          )}
          {(lead.stage !== "NEW" || data.reports.length > 0) && (
            <section className={surfaceStyles.panel} aria-labelledby="br-h">
              <h2 id="br-h" className={surfaceStyles.h2}>
                Blood report
              </h2>
              {/* paid, and the collection not booked (or booked, to move): the salesperson books it on the call
                  (an admin here has the team's whole component, as on the patient's sheet) */}
              {bookTest && (
                <PatientLabSection
                  key={`lab-${lead.id}-${lead.eligibilityStage}`}
                  patientId={lead.id}
                  bookOnly={!admin}
                  onChanged={reload}
                />
              )}
              <BloodReports
                patientId={lead.id}
                reports={data.reports}
                admin={admin}
                none={bookTest ? "No report yet." : reportWaiting(lead)}
                onDecided={reload}
              />
            </section>
          )}
          <ConsultPanel
            key={`consult-${data.consultations[0]?.id ?? ""}-${data.consultations[0]?.startsAt ?? ""}`}
            data={data}
            onChanged={reload}
          />
          {/* the report explains their blood test on the sales call, so it waits for the report */}
          {["REPORT_IN", "CONSULT_BOOKED", "CONSULTED", "LINK_SENT"].includes(
            lead.stage,
          ) && (
            <section className={surfaceStyles.panel} aria-labelledby="rr-h">
              <h2 id="rr-h" className={surfaceStyles.h2}>
                Range report
              </h2>
              <p className={surfaceStyles.muted}>
                Their blood test explained, with the programme you recommend.
                You check the values, then share it with them.
              </p>
              <div className={p.actions}>
                <a
                  className={p.btnQuiet}
                  href={`${admin ? "/admin/medicine" : "/sales"}/leads/${lead.id}/range-report`}
                >
                  Make the range report
                </a>
              </div>
            </section>
          )}
          {/* the plan is sold after the consultation: before the Nano plan is paid there is nothing to send */}
          {lead.stage !== "NEW" && (
            <PlanPanel
              key={`plan-${data.links[0]?.id ?? ""}-${lead.planName ?? ""}`}
              data={data}
              plans={plans.data ?? []}
              admin={admin}
              onChanged={reload}
            />
          )}
          {data.sale && (
            <SaleFormPanel
              key={`form-${data.sale.submittedAt}`}
              data={data}
              sale={data.sale}
              onSaved={reload}
            />
          )}
          <CallsPanel data={data} onSaved={reload} />
        </div>

        <div className={p.col}>
          <section className={surfaceStyles.panel} aria-labelledby="facts-h">
            <h2 id="facts-h" className={surfaceStyles.h2}>
              Details
            </h2>
            <dl className={s.facts}>
              {everyone && (
                <div>
                  <dt>Salesperson</dt>
                  <dd>
                    <select
                      className={s.input}
                      value={lead.salespersonId ?? ""}
                      aria-label="Salesperson"
                      onChange={async (e) => {
                        try {
                          await setLeadSalesperson(
                            lead.id,
                            e.target.value || null,
                          );
                          toast("Saved");
                          reload();
                        } catch (caught) {
                          toast(errorMessage(caught, "Not saved."));
                        }
                      }}
                    >
                      <option value="">Not assigned</option>
                      {lead.salespersonId &&
                        !sellers.some((x) => x.id === lead.salespersonId) && (
                          <option value={lead.salespersonId} disabled>
                            {lead.salesperson} (not on the team)
                          </option>
                        )}
                      {sellers.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.fullName}
                        </option>
                      ))}
                    </select>
                  </dd>
                </div>
              )}
              <div>
                <dt>Status</dt>
                <dd>
                  {lead.status ? STATUS_WORDS[lead.status] : "Not called"}
                  {lead.reason
                    ? `, ${REASON_WORDS[lead.reason].toLowerCase()}`
                    : ""}
                  {lead.status === "FOLLOW_UP" && lead.followUpOn
                    ? `, call ${shortDate(lead.followUpOn)}`
                    : ""}
                </dd>
              </div>
              <div>
                <dt>Payment link</dt>
                <dd className="num">
                  {lead.lastLinkAt
                    ? `Sent ${shortDate(lead.lastLinkAt)}`
                    : "No"}
                </dd>
              </div>
              <div>
                <dt>Doctor</dt>
                <dd>{lead.doctors ?? "None yet"}</dd>
              </div>
              <div>
                <dt>Blood test</dt>
                <dd>{bloodTestWords(lead)}</dd>
              </div>
              <div>
                <dt>Consultation</dt>
                <dd>
                  {data.consultations.length === 0 && "Not booked"}
                  {data.consultations.slice(0, 3).map((a) => (
                    <span key={a.id} className={`${s.lineItem} num`}>
                      {when(a.startsAt)}, {a.doctorName}. {CONSULT[a.status]}
                    </span>
                  ))}
                </dd>
              </div>
              <div>
                <dt>Prescription</dt>
                <dd className="num">
                  {lead.prescriptionSentAt
                    ? `Sent ${shortDate(lead.prescriptionSentAt)}`
                    : "Not sent"}
                </dd>
              </div>
              {lead.prescriptionSentAt && (
                <div>
                  <dt>GLP-1 prescribed</dt>
                  <dd>{lead.glp1Prescribed ? "Yes" : "No"}</dd>
                </div>
              )}
              {data.condition && (
                <div>
                  <dt>Doctor wrote</dt>
                  <dd>{data.condition}</dd>
                </div>
              )}
              <div>
                <dt>Coach</dt>
                <dd>{lead.coachName ?? "After the plan starts"}</dd>
              </div>
              {lead.fitnessCoachName && (
                <div>
                  <dt>Fitness coach</dt>
                  <dd>{lead.fitnessCoachName}</dd>
                </div>
              )}
              <div>
                <dt>Paid so far</dt>
                <dd className="num">
                  {lead.paidRupees ? formatRupees(lead.paidRupees) : "Nothing"}
                </dd>
              </div>
            </dl>
          </section>

          <section className={surfaceStyles.panel} aria-labelledby="signup-h">
            <h2 id="signup-h" className={surfaceStyles.h2}>
              Sign-up
            </h2>
            <dl className={s.facts}>
              <div>
                <dt>Signed up</dt>
                <dd className="num">{when(lead.createdAt)}</dd>
              </div>
              <div>
                <dt>Came from</dt>
                <dd>
                  {lead.source}
                  {lead.campaign ? `, campaign '${lead.campaign}'` : ""}
                </dd>
              </div>
              <div>
                <dt>Got as far as</dt>
                <dd className="num">
                  {lead.onboardingDone
                    ? "Finished sign-up"
                    : !lead.verified
                      ? "Gave their number. Did not enter the code"
                      : `Signed in. Step ${lead.onboardingStep} of 8`}
                </dd>
              </div>
              {(
                [
                  ["Age", lead.age],
                  ["Gender", lead.gender],
                  ["Height", lead.heightCm && `${lead.heightCm} cm`],
                  ["Weight", lead.weightKg && `${lead.weightKg} kg`],
                  ["BMI", lead.bmi],
                  ["Conditions", lead.conditions],
                  ["Tried before", lead.triedBefore],
                  [
                    "Wanted",
                    lead.firstStep === "LAB"
                      ? "Home blood tests"
                      : lead.firstStep === "UPLOAD"
                        ? "To upload their own report"
                        : null,
                  ],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className="num">{value || "Not given"}</dd>
                </div>
              ))}
            </dl>
          </section>

          {data.payments.length > 0 && (
            <section className={surfaceStyles.panel} aria-labelledby="pay-h">
              <h2 id="pay-h" className={surfaceStyles.h2}>
                Payments
              </h2>
              <ol className={s.timeline}>
                {data.payments.map((pay, i) => (
                  <li key={i}>
                    <time dateTime={pay.paidAt}>{shortDate(pay.paidAt)}</time>
                    <span>
                      <strong className="num">
                        {formatRupees(pay.amountRupees)}, {pay.title}
                      </strong>
                      {pay.paymentId && (
                        <span className={`${s.reply} num`}>
                          {pay.paymentId}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {admin && (
            <section className={surfaceStyles.panel} aria-labelledby="off-h">
              <h2 id="off-h" className={surfaceStyles.h2}>
                Off the dashboards
              </h2>
              <TakeOffDashboards
                patientId={lead.id}
                onDone={() => router.push(back.href)}
              />
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
