/** The words the sales screens share: where a lead stands, and how a call went. */

import { clockTime, relativeDayName, shortDate } from "@/lib/format/dateTime";
import { formatRupees } from "@/lib/format/money";
import type { Lead, LeadStage, LeadStatus, LostReason } from "@/types/sales";

export const STAGE_WORDS: Record<LeadStage, string> = {
  NEW: "Nano plan not paid",
  PAID: "Nano plan paid, blood test not booked",
  TEST_BOOKED: "Blood test booked",
  REPORT_IN: "Report in, consultation to book",
  CONSULT_BOOKED: "Consultation booked",
  CONSULTED: "Consultation done, no plan yet",
  LINK_SENT: "Plan link sent",
  ON_PLAN: "On a plan",
};

/**
 * The Nano plan in a few words. Not paid is said only of a lead still to pay for it. Someone further along who
 * never paid came another way, and the words say which: their own report, or the team put them through.
 */
export const nanoWords = (lead: Lead) =>
  lead.nanoPaid
    ? "Nano plan paid"
    : lead.stage === "NEW"
      ? "Nano plan not paid"
      : lead.reportPath === "OWN_REPORT"
        ? "Sent own report"
        : "Added by the team";

/** The blood test, in a few words; never the report itself. */
export function bloodTestWords(lead: Lead) {
  if (lead.eligibilityStage === "APPROVED") return "Report reviewed";
  if (lead.eligibilityStage === "UNDER_REVIEW") return "Report in";
  if (lead.eligibilityStage === "NOT_APPROVED") return "New report needed";
  if (lead.eligibilityStage === "SAMPLE_COLLECTED") return "Sample collected";
  if (lead.eligibilityStage === "LAB_SCHEDULED")
    return lead.labOn
      ? `Blood test booked, ${shortDate(lead.labOn)}`
      : "Blood test booked";
  return "Blood test not booked";
}

export const STATUS_WORDS: Record<LeadStatus, string> = {
  FOLLOW_UP: "Follow up",
  NO_RESPONSE: "No response",
  HOLD: "On hold",
  LOST: "Lost",
  WON: "Won",
};

export const REASON_WORDS: Record<LostReason, string> = {
  NOT_INTERESTED: "Not interested",
  MONEY: "Money issue",
  LATER: "Will buy later",
  OTHER: "Other",
};

/** A lead nobody has called yet. Late once 30 minutes of working time have passed since sign-up. */
export function callDue(lead: Lead): { late: boolean } | null {
  if (!lead.callBy) return null;
  return { late: new Date(lead.callBy).getTime() < Date.now() };
}

/** Someone has called them: a status marked, or a remark written (a payment marks Won by itself). */
const called = (lead: Lead) => Boolean(lead.status || lead.lastNoteAt);

/** The sales call filter: done or pending (3 Dec 2026 call), then each status the team marks. */
export const STATUS_FILTERS = [
  { value: "", label: "Any" },
  { value: "NONE", label: "Not called" },
  { value: "CALLED", label: "Called" },
  { value: "FOLLOW_UP", label: "Follow up" },
  { value: "NO_RESPONSE", label: "No response" },
  { value: "HOLD", label: "On hold" },
  { value: "WON", label: "Won" },
  { value: "LOST", label: "Lost" },
] as const;
export const hasStatus = (lead: Lead, filter: string) =>
  !filter ||
  (filter === "NONE"
    ? !called(lead)
    : filter === "CALLED"
      ? called(lead)
      : lead.status === filter);

/** The blood test in one word: pending (not booked), booked (or collected), done (a report is in). */
export function bloodTestPart(lead: Lead): "pending" | "booked" | "done" {
  if (
    ["UNDER_REVIEW", "APPROVED", "NOT_APPROVED"].includes(lead.eligibilityStage)
  )
    return "done";
  if (["LAB_SCHEDULED", "SAMPLE_COLLECTED"].includes(lead.eligibilityStage))
    return "booked";
  return "pending";
}

/** The doctor consultation in one word: booked (one is coming up), done (one took place), pending. */
export const consultPart = (lead: Lead): "pending" | "booked" | "done" =>
  lead.nextCallAt ? "booked" : lead.lastConsultAt ? "done" : "pending";

/**
 * The filters over the lead list (3 Dec 2026 call: "give a filter for every part"), one dropdown each, in the order
 * the list's columns stand. "" is any. Applied in the browser: every lead carries what they need.
 */
export const FILTERS = [
  {
    key: "nano",
    label: "Nano plan",
    options: [
      { value: "paid", label: "Paid" },
      { value: "unpaid", label: "Not paid" },
    ],
    test: (lead: Lead, value: string) => lead.nanoPaid === (value === "paid"),
  },
  {
    key: "test",
    label: "Blood test",
    options: [
      { value: "pending", label: "Pending" },
      { value: "booked", label: "Booked" },
      { value: "done", label: "Done" },
    ],
    test: (lead: Lead, value: string) => bloodTestPart(lead) === value,
  },
  {
    key: "consult",
    label: "Consultation",
    options: [
      { value: "pending", label: "Pending" },
      { value: "booked", label: "Booked" },
      { value: "done", label: "Done" },
    ],
    test: (lead: Lead, value: string) => consultPart(lead) === value,
  },
  {
    key: "status",
    label: "Sales call",
    options: STATUS_FILTERS.slice(1),
    test: hasStatus,
  },
  {
    // where they came from (4 Dec 2026, ads starting): the options are the sources the leads carry (LeadsBoard)
    key: "source",
    label: "Came from",
    options: [] as { value: string; label: string }[],
    test: (lead: Lead, value: string) => lead.source === value,
  },
] as const;
export type FilterKey = (typeof FILTERS)[number]["key"];

/** Whether a lead passes every filter that is set. */
export const passes = (lead: Lead, set: Partial<Record<FilterKey, string>>) =>
  FILTERS.every((f) => !set[f.key] || f.test(lead, set[f.key]!));

/** "Today, 5:30 pm", "Tomorrow, 9 am", "Thu 26 Nov, 5:30 pm" */
export function callWhen(iso: string) {
  const day = relativeDayName(iso);
  return `${day === "Today" || day === "Tomorrow" ? day : `${day} ${shortDate(iso)}`}, ${clockTime(new Date(iso))}`;
}

const todayIso = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );

/** A day to call again that has come. */
export const followUpDue = (lead: Lead) =>
  Boolean(
    lead.status === "FOLLOW_UP" &&
      lead.followUpOn &&
      lead.followUpOn <= todayIso(),
  );

/** The lists a salesperson works from. `help` says what to do with the leads in it. */
export const VIEWS = [
  {
    value: "todo",
    label: "To do",
    help: "Everything that needs you today, most urgent first.",
  },
  {
    value: "unpaid",
    label: "Not paid",
    help: "They have not paid for the Nano plan (first consultation and blood tests). Call them. Send the payment link on WhatsApp.",
  },
  {
    value: "paid",
    label: "In progress",
    help: "They paid for the Nano plan, or sent their own report. Book the blood test if they have not, then the consultation. Join it, then send the plan.",
  },
  {
    value: "plan",
    label: "On a plan",
    help: "They bought a plan. Fill in the sales form.",
  },
  {
    value: "team",
    label: "Added by the team",
    help: "The team put them through without the Nano plan, usually straight onto a plan.",
  },
  { value: "all", label: "All", help: "" },
] as const;
export type View = (typeof VIEWS)[number]["value"];

/** Put through by the team without the Nano plan (3 Dec 2026 call: its own tab, out of the other lists). */
const byTeam = (lead: Lead) => nanoWords(lead) === "Added by the team";

export function inView(lead: Lead, view: View) {
  if (view === "all") return true;
  // a report is in and no consultation yet: the salesperson books it (4 Dec 2026: reviewed and paid or not)
  const toBook = lead.stage === "REPORT_IN";
  if (view === "team") return byTeam(lead);
  if (view === "plan") return lead.stage === "ON_PLAN" && !byTeam(lead);
  if (view === "unpaid") return lead.stage === "NEW";
  if (view === "paid")
    return lead.stage !== "NEW" && lead.stage !== "ON_PLAN" && !byTeam(lead);
  // a lead marked lost or on hold is out of the way until someone changes it
  if (lead.status === "LOST" || lead.status === "HOLD") return lead.formDue;
  // to do: a new lead to call, a follow-up that is due, a call today or tomorrow, a sale to close, a sales form
  return (
    Boolean(lead.callBy) ||
    toBook ||
    followUpDue(lead) ||
    lead.formDue ||
    lead.stage === "CONSULTED" ||
    lead.stage === "LINK_SENT" ||
    Boolean(
      lead.nextCallAt &&
        ["Today", "Tomorrow"].includes(relativeDayName(lead.nextCallAt)),
    )
  );
}

/**
 * The one thing to do next for a lead, and whose turn it is. `words` is the pill on the list; `line` and `small`
 * are the banner on the lead's page. Tone "pending": nothing for the salesperson, someone else moves next.
 */
export function nextAction(lead: Lead): {
  words: string;
  line: string;
  small?: string;
  tone: "new" | "ok" | "pending" | "late";
} {
  if (lead.formDue)
    return {
      words: "Fill in the sales form",
      line: "Fill in the sales form.",
      tone: "new",
    };
  const due = callDue(lead);
  if (due)
    return {
      words: due.late ? "Late. Call now" : "Call now",
      line: due.late ? "Late. Call them now." : "New lead. Call them now.",
      small:
        "Get the Nano plan paid: send the payment link below. A new lead is called within 30 minutes.",
      tone: due.late ? "late" : "new",
    };
  if (lead.status === "LOST")
    return {
      words: "Lost",
      line: "Marked lost.",
      small: lead.reason ? REASON_WORDS[lead.reason] : undefined,
      tone: "pending",
    };
  if (lead.status === "HOLD")
    return { words: "On hold", line: "On hold.", tone: "pending" };
  if (followUpDue(lead))
    return {
      words: "Call again today",
      line: "Call them today.",
      tone: "new",
    };
  switch (lead.stage) {
    case "ON_PLAN":
      return {
        words: lead.planName ?? "On a plan",
        line: "Done. They are on a plan.",
        small: lead.planName ?? undefined,
        tone: "ok",
      };
    case "LINK_SENT":
      return {
        words: "Plan link sent",
        line: `Waiting for payment of ${formatRupees(lead.linkRupees ?? 0)}.`,
        small: "This page updates by itself when they pay.",
        tone: "pending",
      };
    case "CONSULTED":
      return { words: "Send the plan", line: "Send the plan.", tone: "new" };
    case "CONSULT_BOOKED":
      return {
        words: "Join the consultation",
        line: `Join the consultation: ${callWhen(lead.nextCallAt!).toLowerCase()}.`,
        small: `${lead.nextCallDoctor ?? "The doctor"} goes first. Then you explain the plan.`,
        tone: "new",
      };
    case "REPORT_IN": {
      // the salesperson books the first consultation (1 Dec 2026), whatever is still open (4 Dec 2026)
      const open = [
        lead.eligibilityStage === "UNDER_REVIEW" &&
          "The medical team has not reviewed the report yet.",
        lead.eligibilityStage === "NOT_APPROVED" &&
          "The medical team did not approve the report. Their note is below.",
        !lead.nanoPaid &&
          (lead.reportPath === "OWN_REPORT"
            ? "The first consultation is not paid yet."
            : "The Nano plan is not paid yet."),
      ].filter(Boolean);
      return {
        words: "Book the consultation",
        line:
          lead.eligibilityStage === "APPROVED"
            ? "Report reviewed. Book the consultation."
            : "Report in. Book the consultation.",
        small: open.length
          ? `${open.join(" ")} You can still book it below.`
          : "Call them, agree a time, and book it below.",
        tone: "new",
      };
    }
    case "TEST_BOOKED":
      return {
        words: "Waiting for the report",
        line: `${bloodTestWords(lead)}. Waiting for the report.`,
        small: "You can book the consultation below now if a day suits them.",
        tone: "pending",
      };
    case "PAID":
      return {
        words: "Book the blood test",
        line: "Nano plan paid. Blood test not booked yet.",
        small:
          "They can book it in the app. If they have not, call them and book it below.",
        tone: "new",
      };
    default:
      return lead.nanoLinkAt
        ? {
            words: "Nano link sent. Follow up",
            line: `Nano plan link sent ${shortDate(lead.nanoLinkAt)}. Not paid yet.`,
            small: "Call them and get it paid.",
            tone: "new",
          }
        : {
            words: "Call. Get Nano plan paid",
            line: "Not paid for the Nano plan. Call them.",
            small: "Send the payment link below on WhatsApp.",
            tone: "new",
          };
  }
}
