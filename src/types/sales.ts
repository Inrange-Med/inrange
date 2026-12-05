/**
 * The sales panel (a salesperson's own customers) and what it shares with admin: payment links and the
 * plans on sale. Docs: docs/backend/sales-and-coach.md.
 */

import type { MedicalReport } from "./report";

/** A plan as it is sold: its price, what it includes, and the most a salesperson may take off it. */
export type PlanOnSale = {
  id: string;
  name: string;
  months: number;
  priceRupees: number;
  maxDiscountPercent: number;
  doctorConsults: number | null;
  coachCalls: number | null;
  fitnessCalls: number | null;
};

/** A payment link made for one patient and one plan. When it is paid the plan starts by itself. */
export type PaymentLink = {
  id: string;
  patientId: string;
  /** null on a link for a blood test */
  planId: string | null;
  /** what it pays for: a plan, or the blood tests the team booked */
  purpose: "PLAN" | "LAB_BOOKING" | "CARE_PACKAGE";
  planName: string;
  status: "CREATED" | "PAID" | "CANCELLED" | "EXPIRED";
  url: string;
  listRupees: number;
  amountRupees: number;
  salesperson: string | null;
  coachPreference: string | null;
  note: string | null;
  /** Razorpay's payment ID, once paid */
  paymentId: string | null;
  /** paid, but the plan could not start (the patient was already on one) */
  needsAttention: string | null;
  /** a link made while payments are in test mode */
  test: boolean;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
  /** admin's list only: who it is for */
  patientName?: string;
  patientMobile?: string;
};

/** What goes on a payment link: the sales form. */
export type LinkForm = {
  planId: string;
  discountPercent: number;
  coachPreference: string;
  note: string;
  /** admin only: who sold it */
  salespersonId?: string | null;
};

export type SalesMe = {
  name: string;
  /** place on the team, 1 the best; null for an admin looking at everyone's leads */
  rank: number | null;
  patients: number;
  plansSold: number;
  linksWaiting: number;
  /** sees every lead (an admin, or a sales lead): whose each one is, and gives a lead to someone else */
  admin: boolean;
};

/** Someone on the sales team, to give a lead to (GET /api/sales/team). */
export type SalesTeamMember = {
  id: string;
  fullName: string;
  active: boolean;
};

/** Where a lead stands, worked out from what has happened to them. */
export type LeadStage =
  | "NEW"
  | "PAID"
  | "TEST_BOOKED"
  | "REPORT_IN"
  | "CONSULT_BOOKED"
  | "CONSULTED"
  | "LINK_SENT"
  | "ON_PLAN";

/** What the salesperson marks after a call (the team's sheet, 1 Dec 2026). */
export type CallStatus = "FOLLOW_UP" | "NO_RESPONSE" | "HOLD" | "LOST";
/** A lead's status: what was last marked, or WON once a payment comes in. null: not called yet. */
export type LeadStatus = CallStatus | "WON";
export type LostReason = "NOT_INTERESTED" | "MONEY" | "LATER" | "OTHER";

/** One day of the team's count. */
export type SalesDay = {
  day: string;
  leads: number;
  /** of the day's new leads, how many came from an ad */
  fromAds: number;
  calls: number;
  links: number;
  payments: number;
  rupees: number;
};

/** One lead as the team's sheet tracks it: enough to follow them from sign-up to a plan, and nothing clinical beyond it. */
export type Lead = {
  id: string;
  name: string;
  mobile: string;
  email: string | null;
  createdAt: string;
  stage: LeadStage;
  status: LeadStatus | null;
  /** why a lead was lost */
  reason: LostReason | null;
  /** not called yet: the time the first call is due (30 minutes of working time after sign-up) */
  callBy: string | null;
  age: number | null;
  gender: string | null;
  /** the number was proven with the code (false: they gave it on the free check and stopped) */
  verified: boolean;
  onboardingDone: boolean;
  /** the onboarding step reached, 0 to 8 */
  onboardingStep: number;
  heightCm: number | null;
  weightKg: number | null;
  /** what they said they have, and what they tried before, in words */
  conditions: string | null;
  triedBefore: string | null;
  /** the first step they chose on the free check */
  firstStep: "LAB" | "UPLOAD" | null;
  /** where they first came from, in one label ("Meta ad", "Instagram", "Direct", "Not recorded") */
  source: string;
  /** the ad campaign's name, when the link carried one */
  campaign: string | null;
  /** the Nano plan (the first consultation and the blood tests) is paid for */
  nanoPaid: boolean;
  nanoPaidAt: string | null;
  /** a Nano plan payment link waiting to be paid */
  nanoLinkRupees: number | null;
  nanoLinkAt: string | null;
  /** the day of the home collection, once booked */
  labOn: string | null;
  /** the last plan payment link made for them, paid or not */
  lastLinkAt: string | null;
  bmi: number | null;
  salesperson: string | null;
  salespersonId: string | null;
  doctors: string | null;
  coachName: string | null;
  fitnessCoachName: string | null;
  eligibilityStage: string;
  /** how they came in: their own report, or the home blood tests; null before either */
  reportPath: "OWN_REPORT" | "LAB_TEST" | null;
  /** paid for the blood tests, collection not booked yet */
  labCredit: boolean;
  /** everything they have paid, what the last payment was for, and when */
  paidRupees: number | null;
  paidFor: string | null;
  lastPaidAt: string | null;
  planName: string | null;
  planStartedAt: string | null;
  planEndsAt: string | null;
  /** on a plan, and the sales form is not filled in yet */
  formDue: boolean;
  /** a payment link waiting to be paid */
  linkRupees: number | null;
  linkSentAt: string | null;
  nextCallId: string | null;
  nextCallAt: string | null;
  nextCallDoctor: string | null;
  nextCallStatus: "Booked" | "InProgress" | null;
  lastConsultAt: string | null;
  lastConsultDoctor: string | null;
  prescriptionSentAt: string | null;
  /** whether the prescription has a GLP-1 medicine; null with no prescription */
  glp1Prescribed: boolean | null;
  lastOrderAt: string | null;
  /** the latest remark, and the day to call again (with status FOLLOW_UP) */
  remark: string | null;
  followUpOn: string | null;
  lastNoteAt: string | null;
};

export type LeadUpdate = {
  id: string;
  by: string;
  status: CallStatus | null;
  reason: LostReason | null;
  remark: string | null;
  followUpOn: string | null;
  at: string;
};

/** The sale behind the plan a lead is on: what the payment recorded, and what the sales form adds. */
export type Sale = {
  planName: string;
  startedAt: string;
  amountRupees: number | null;
  paymentId: string | null;
  salesperson: string | null;
  coachPreference: string | null;
  note: string | null;
  condition: string | null;
  programme: string | null;
  submittedAt: string | null;
  submittedBy: string | null;
};

/** Booking a consultation for a lead: whether it can be booked, with whom, and a day's free times. */
export type LeadSlots = {
  /** their first consultation */
  first: boolean;
  /** why it cannot be booked now, in words; null when it can */
  why: string | null;
  /** what is still open for a first consultation, in words ("The Nano plan is not paid yet."); never a block */
  notes: string[];
  /**
   * The first day a follow-up can be booked for, while it is still to come (25 days after the last consultation,
   * 3 Dec 2026 call); days before it have no times. null when any day will do. `why` says it in words when no day
   * of the coming week can be booked.
   */
  opensOn: string | null;
  doctors: { id: string; name: string }[];
  date: string;
  slots: { slotId: string; time: string; doctorName: string }[];
};

export type SaleForm = {
  condition: string;
  programme: string;
  note: string;
};

export type LeadDetail = {
  lead: Lead;
  /** the condition the doctor wrote on the prescription */
  condition: string | null;
  consultations: {
    id: string;
    startsAt: string;
    doctorName: string;
    doctorId: string;
    status: "Booked" | "InProgress" | "Completed" | "NoShow";
    visitType: "FIRST" | "FOLLOW_UP";
    /** still to come or running: the salesperson can join it */
    joinable: boolean;
    /** whether the call is recorded: before it (their answer), after it (recorded or not) */
    recording: "AGREED" | "SAID_NO" | "NOT_ASKED" | "RECORDED" | "NOT_RECORDED";
  }[];
  links: PaymentLink[];
  /** the Nano plan on sale, and the link waiting for it */
  nano: { name: string; priceRupees: number } | null;
  nanoLink: PaymentLink | null;
  updates: LeadUpdate[];
  payments: {
    title: string;
    amountRupees: number;
    paidAt: string;
    paymentId: string | null;
  }[];
  sale: Sale | null;
  /** their blood reports, newest first, with the medical team's review */
  reports: MedicalReport[];
};
