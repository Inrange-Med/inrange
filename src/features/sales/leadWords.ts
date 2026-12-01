/** The words the sales screens share: where a lead stands, and how a call went. */

import { clockTime, relativeDayName, shortDate } from "@/lib/format/dateTime";
import type { Lead, LeadStage, LeadStatus, LostReason } from "@/types/sales";

export const STAGE_WORDS: Record<LeadStage, string> = {
  NEW: "Signed up, not paid",
  PAID: "Paid, blood test to book",
  TEST_BOOKED: "Blood test booked",
  REPORT_IN: "Report in, consultation to book",
  CONSULT_BOOKED: "Consultation booked",
  CONSULTED: "Consultation done, no plan yet",
  LINK_SENT: "Payment link sent",
  ON_PLAN: "On a plan",
};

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

/** The status filter beside the search. */
export const STATUS_FILTERS = [
  { value: "", label: "Any status" },
  { value: "NONE", label: "Not called" },
  { value: "FOLLOW_UP", label: "Follow up" },
  { value: "NO_RESPONSE", label: "No response" },
  { value: "HOLD", label: "On hold" },
  { value: "WON", label: "Won" },
  { value: "LOST", label: "Lost" },
] as const;
export const hasStatus = (lead: Lead, filter: string) =>
  !filter || (filter === "NONE" ? !lead.status : lead.status === filter);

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

/** The lists a salesperson works from. */
export const VIEWS = [
  { value: "todo", label: "To do" },
  { value: "calls", label: "Calls" },
  { value: "close", label: "To close" },
  { value: "plan", label: "On a plan" },
  { value: "all", label: "All" },
] as const;
export type View = (typeof VIEWS)[number]["value"];

export function inView(lead: Lead, view: View) {
  if (view === "all") return true;
  if (view === "calls") return Boolean(lead.nextCallAt);
  if (view === "close")
    return lead.stage === "CONSULTED" || lead.stage === "LINK_SENT";
  if (view === "plan") return lead.stage === "ON_PLAN";
  // a lead marked lost or on hold is out of the way until someone changes it
  if (lead.status === "LOST" || lead.status === "HOLD") return lead.formDue;
  // to do: a new lead to call, a follow-up that is due, a call today or tomorrow, a sale to close, a sales form
  return (
    Boolean(lead.callBy) ||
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
