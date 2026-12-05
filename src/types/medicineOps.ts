/**
 * The medicine queue in the admin area (admin and health coach). Doc: docs/backend/medicine-flow.md.
 */

import type { CoachCall, CoachPlan } from "@/types/coach";
import type { PaymentLink } from "@/types/sales";
import type { Desk } from "@/lib/session/authSession";

export type TaskKind =
  | "NO_REPLY"
  | "QUESTIONS"
  | "PLAN_CALL"
  | "PAYMENT_FAILED"
  | "DISPATCH_DUE"
  | "DELIVERY_LATE"
  | "DELIVERY_ISSUE"
  | "RENEWAL"
  | "REFILL_GAP"
  | "ADHERENCE"
  | "RECONCILE"
  /** a medicine the doctor typed that is not on the master list (doctor portal v2) */
  | "MATCH_MEDICINE"
  /** a paid add-on test (cortisol) to add to the Redcliffe booking by hand */
  | "LAB_ADD_ON"
  /** a new patient on a plan: the health coach's first call; the fitness coach's start, three weeks in */
  | "COACH_FIRST_CALL"
  | "FITNESS_START";

/** A hand-typed line waiting to be matched to the master list. */
export type UnmatchedLine = {
  index: number;
  name: string;
  dose: string;
  frequencyWords: string;
  duration: string;
};

export type TaskPriority = "CRITICAL" | "HIGH" | "NORMAL";

export type TaskOutcome =
  | "RESOLVED"
  | "WILL_PAY"
  | "PAID"
  | "ELSEWHERE"
  | "DECLINED"
  | "CALL_BACK"
  | "NO_ANSWER";

export type OpsTask = {
  id: string;
  kind: TaskKind;
  priority: TaskPriority;
  title: string;
  detail: string | null;
  dueAt: string;
  status: "OPEN" | "DONE";
  outcome: TaskOutcome | null;
  outcomeNote: string | null;
  createdAt: string;
  doneAt: string | null;
  patientId: string | null;
  patientName: string | null;
  patientMobile: string | null;
  assignedTo: string | null;
  assignedName: string | null;
  cartId: string | null;
  orderId: string | null;
  orderNumber: string | null;
};

export type OpsSummary = {
  /** the operations team's desks as they are now; empty for an admin */
  desks?: Desk[];
  tasks: { open: number; overdue: number; critical: number; mine: number };
  orders: { toDispatch: number; onTheWay: number };
  messages: { failed: number; whatsapp: "live" | "mock" };
  lastTickAt: string | null;
  role: "ADMIN" | "COACH";
};

export type OrderStep =
  | "PLACED"
  | "PACKED"
  | "DISPATCHED"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED";

export type OpsOrder = {
  id: string;
  orderNumber: string;
  status: OrderStep | "CANCELLED";
  flow: "NANO" | "PLAN";
  placedAt: string;
  expectedAt: string | null;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  dispatchBy: string;
  courier: string | null;
  trackingNo: string | null;
  trackingUrl: string | null;
  items: { name: string; quantity: string }[];
  feedback: "GOOD" | "ISSUE" | null;
  patientId: string;
  patientName: string;
  patientMobile: string;
  address: string;
};

export type OrderMove = {
  to: Exclude<OrderStep, "PLACED">;
  courier?: string;
  trackingNo?: string;
  trackingUrl?: string;
  expectedAt?: string;
  note?: string;
};

export type OpsPatientRow = {
  id: string;
  name: string;
  mobile: string;
  coachId: string | null;
  coachName: string | null;
  salesperson: string | null;
  /** the doctors on their care team, by name, the main one first ("Dr. A, Dr. B") */
  doctors: string | null;
  fitnessCoachName: string | null;
  /** the active plan's name, if any */
  planName: string | null;
  lastOrderStatus: OpsOrder["status"] | null;
  lastOrderAt: string | null;
  runOutOn: string | null;
  openTasks: number;
  dosesResolved: number;
  dosesTaken: number;
  whatsapp: boolean;
};

export type MessageStatus =
  | "QUEUED"
  | "SENT"
  | "DELIVERED"
  | "READ"
  | "FAILED"
  | "SKIPPED";

export type OpsMessage = {
  id: string;
  kind: string;
  status: MessageStatus;
  skipReason: string | null;
  error: string | null;
  values: string[] | null;
  text: string | null;
  /** a list the patient was asked to pick from (the skip reasons) */
  choices?: { code: string; label: string }[] | null;
  createdAt: string;
  sentAt: string | null;
  readAt: string | null;
  replies?: {
    action: string | null;
    text: string | null;
    outcome: string | null;
    at: string;
  }[];
  patientId?: string;
  patientName?: string;
  sendAfter?: string;
};

export type HistoryEntry = {
  at: string;
  by?: number | null;
  byName?: string | null;
  what?: string;
  status?: string;
  note?: string;
};

export type OpsPatient = {
  /**
   * The first day the patient and their salesperson may book the next consultation for (25 days after the last,
   * 3 Dec 2026 call), while it is still to come; null when any day will do. The team may still book earlier.
   */
  followUpFrom?: string | null;
  patient: {
    id: string;
    name: string;
    mobile: string;
    plan: string | null;
    planEndsAt: string | null;
    whatsappSince: string | null;
    coach: { id: string; name: string } | null;
    /** startsOn: three weeks into a plan (null: already started) */
    fitnessCoach: { id: string; name: string; startsOn?: string | null } | null;
    /** how the plan they are on was sold and paid for (the sales form) */
    planSale: {
      startedAt: string;
      salesperson: string | null;
      coachPreference: string | null;
      note: string | null;
      /** in the app (its payment ID), or outside it (what admin typed); null when unknown */
      paid: {
        where: "APP" | "LINK" | "OUTSIDE";
        ref: string;
        at: string | null;
        amountRupees: number | null;
      } | null;
    } | null;
    salesperson: string | null;
    salespersonId: string | null;
    /** the doctors on their care team, the main one (who joined first) first */
    doctors: { id: string; name: string }[];
    /** the plan admin put them on, waiting for them to pay in the app */
    assignedPlan: {
      planId: string;
      name: string;
      priceRupees: number;
      assignedAt: string;
      salesperson: string | null;
      salespersonId: string | null;
      coachPreference: string | null;
      note: string | null;
    } | null;
  };
  /** what the plan they are on includes, against what has happened since it started; null with no plan */
  included: {
    doctorConsults: number | null;
    coachCalls: number | null;
    fitnessCalls: number | null;
    consultsDone: number;
    coachCallsMade: number;
    fitnessCallsMade: number;
  } | null;
  /** the coach's side: the diet chart, the exercise plan and the calls made */
  coaching: {
    diet: CoachPlan | null;
    fitness: CoachPlan | null;
    calls: CoachCall[];
  };
  /** their payment links, newest first (admin) */
  links: PaymentLink[];
  /** how the month went, written by the coach for the doctor */
  remarks: { id: string; at: string; by: string; text: string }[];
  /** every prescription issued, the current one first, with who sent it and when (no PDFs here) */
  prescriptions: {
    id: string;
    version: number;
    current: boolean;
    doctorName: string;
    sentAt: string | null;
    edited: boolean;
    diagnosis: string;
    medicines: { name: string; words: string }[];
  }[];
  consultations: OpsConsultation[];
  prescription: {
    id: string;
    doctor: string;
    signedAt: string;
    validUntil: string | null;
    months: number;
    items: { name: string; frequency: string; stocked: boolean }[];
  } | null;
  carts: {
    id: string;
    kind: "FIRST" | "REFILL";
    status: "OPEN" | "PAID" | "CLOSED";
    boughtElsewhere: boolean;
    totalPaise: number;
    lines: { name: string; quantity: number; prescribed: number }[];
  }[];
  followups: {
    id: string;
    cartId: string;
    flow: "NANO" | "PLAN";
    stage: string;
    nextAt: string | null;
    closedReason: string | null;
    history: HistoryEntry[];
  }[];
  orders: (Omit<
    OpsOrder,
    | "dispatchBy"
    | "patientId"
    | "patientName"
    | "patientMobile"
    | "address"
    | "dispatchedAt"
  > & {
    history: HistoryEntry[];
    feedbackNote: string | null;
    supplyDays: number | null;
  })[];
  messages: OpsMessage[];
  looseReplies: { text: string | null; outcome: string | null; at: string }[];
  tasks: {
    id: string;
    kind: TaskKind;
    priority: TaskPriority;
    title: string;
    status: "OPEN" | "DONE";
    outcome: string | null;
    outcomeNote: string | null;
    dueAt: string;
    history: HistoryEntry[];
  }[];
  doses: {
    schedules: {
      id: string;
      medicine: string;
      cadence: "WEEKLY" | "DAILY" | "TWICE_DAILY";
      weekday: number | null;
      times: string[];
      paused: boolean;
      startsOn: string;
      endsOn: string | null;
    }[];
    events: {
      id: string;
      medicine: string;
      status: "DUE" | "TAKEN" | "TAKEN_LATE" | "SKIPPED" | "MISSED";
      skipReason: string | null;
      dueAt: string;
    }[];
  };
};

export type OpsMeasure = {
  key: string;
  label: string;
  value: number | null;
  unit: string;
  target?: number;
  lowerIsBetter?: boolean;
  base?: number;
  note?: string | null;
};

export type CoachKind = "HEALTH" | "FITNESS" | "BOTH";
export type Coach = {
  id: string;
  fullName: string;
  mobile: string;
  /** which patients a new plan gives them: as health coach, as fitness coach, or either */
  kind: CoachKind;
  patients: number;
  fitnessPatients: number;
};

/** Someone on the operations team, and the desks they work. No desks: off the team. */
export type TeamMember = {
  id: string;
  fullName: string;
  mobile: string;
  desks: Desk[];
};

/** An admin. `liveOnly`: they see real data only (no test accounts). `you`: the admin looking. */
export type AdminMember = {
  id: string;
  fullName: string | null;
  mobile: string;
  liveOnly: boolean;
  you: boolean;
};

/** A WhatsApp template's state at Meta after "Send templates to WhatsApp for approval". */
export type TemplateStatus = {
  name: string;
  /** APPROVED, PENDING, REJECTED, PAUSED, NOT_SUBMITTED... */
  status: string;
  category: string | null;
  note: string | null;
};

/** Someone on the sales team. `rank` is their place among the active people, 1 the best; null once off the team. */
export type Salesperson = {
  id: string;
  fullName: string;
  mobile: string | null;
  active: boolean;
  rank: number | null;
  /** patients they are the salesperson of */
  patients: number;
  /** they have a sign-in to the sales panel (a mobile number nobody else uses, and on the team) */
  canSignIn: boolean;
  /** new sign-ups are given to them by themselves */
  newLeads: boolean;
  /** plans they sold that the patient has paid for, and those still waiting for payment */
  plansSold: number;
  plansWaiting: number;
  /** a sales lead: sees every lead in the sales panel and gives a lead to someone else */
  manager: boolean;
  /** their sign-in sees real data only (no test accounts) */
  liveOnly: boolean;
} & SalespersonCard;

/**
 * The "meet your counsellor" card their patients are sent (3 Dec 2026 call). null is not filled in. `photoUrl` is
 * an absolute https link or a site path starting with "/".
 */
export type SalespersonCard = {
  photoUrl: string | null;
  /** "Leads patient counselling at inrange" */
  title: string | null;
  /** years of experience: "7+" */
  experience: string | null;
  /** "1,000+" */
  patientsServed: string | null;
  /** how they work, a short paragraph */
  about: string | null;
  helpsWith: string[];
};

/** One of the patient's consultations, as admin sees it. */
export type OpsConsultation = {
  id: string;
  startsAt: string;
  doctorId: string;
  doctorName: string;
  visitType: "FIRST" | "FOLLOW_UP";
  status: "Booked" | "InProgress" | "Completed" | "Cancelled" | "NoShow";
  upcoming: boolean;
  /** the patient is asked on their Join screen; RECORDED has a recording to watch */
  recording: "NOT_AGREED" | "AGREED" | "RECORDED" | "FAILED";
  recordingProblem: string | null;
};

/** What the salesperson gives admin when a sale closes. */
export type SalesForm = {
  planId: string;
  salespersonId: string | null;
  coachPreference: string;
  note: string;
  /** the money was taken outside the app: the plan starts at once */
  paidOutside: { amountRupees: number; paymentRef: string } | null;
};

/** Admin's Payments view: every payment link, and money that matched no order or link of ours. */
export type OpsPayments = {
  links: PaymentLink[];
  received: {
    id: string;
    amountRupees: number;
    mobile: string | null;
    method: string | null;
    description: string | null;
    capturedAt: string;
    /** the patient whose number paid it, when there is one */
    patientId: string | null;
    patientName: string | null;
  }[];
};

/** Admin's Calls view: consultations coming up, and who is due a follow-up. */
export type OpsCalls = {
  upcoming: {
    id: string;
    startsAt: string;
    status: "Booked" | "InProgress";
    visitType: "FIRST" | "FOLLOW_UP";
    patientId: string;
    patientName: string;
    patientMobile: string;
    doctorName: string;
    salesperson: string | null;
  }[];
  followUpsDue: {
    patientId: string;
    patientName: string;
    patientMobile: string;
    salesperson: string | null;
    lastOn: string;
    daysSince: number;
    doctorName: string | null;
    planName: string | null;
    consultsIncluded: number | null;
    consultsDone: number;
  }[];
};

/** Who the team calls next, by where each patient is stuck (admin's To call view). */
export type PipelineRow = {
  patientId: string;
  patientName: string;
  patientMobile: string;
  salesperson: string | null;
};
export type OpsPipeline = {
  /** signed up, not paid, no report sent in */
  bloodTest: (PipelineRow & { since: string; holding: boolean })[];
  /** paid, and no blood test booked on it */
  paidNoTest: (PipelineRow & { since: string | null })[];
  /** a paid blood test that is not happening as booked */
  labProblem: (PipelineRow & {
    bookingId: string;
    why: string;
    since: string;
  })[];
  /** the report is in and no consultation is booked */
  consultation: (PipelineRow & {
    stage: "UNDER_REVIEW" | "APPROVED";
    since: string;
  })[];
  /** seen by the doctor, not on a plan */
  plan: (PipelineRow & { lastOn: string; linkWaiting: boolean })[];
  /** on a plan, no health coach yet */
  coach: (PipelineRow & { planName: string; since: string })[];
};

/** A blood test booking as the team sees it. */
export type TeamLabBooking = {
  id: string;
  status:
    | "PAYMENT_PENDING"
    | "BOOKED"
    | "COLLECTOR_ASSIGNED"
    | "SAMPLE_COLLECTED"
    | "PROCESSING"
    | "REPORT_READY"
    | "CANCELLED"
    | "EXPIRED";
  /** the address the collector goes to; a move reads the free times there */
  addressId: string | null;
  startsAt: string;
  endsAt: string | null;
  address: string;
  person: { name: string; age: number; gender: string };
  totalRupees: number;
  holdExpiresAt: string | null;
  reschedulesLeft: number;
  paid: boolean;
  bookedByTeam: boolean;
  needsAttention: string | null;
};

/** What booking a blood test for a patient needs, and their bookings so far. */
export type PatientLab = {
  /** paid for already: a time booked now is confirmed at once, at no charge */
  credit: boolean;
  person: { name: string; age: number | null; gender: string | null };
  addresses: { id: string; line: string; placed: boolean }[];
  priceRupees: number | null;
  bookings: TeamLabBooking[];
};

export type LabPlace = {
  eloc: string;
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
};
export type LabSlot = {
  slotId: number;
  startTime: string;
  endTime: string;
  available: number;
};

/** A consultation's video links, to share by any means. */
export type CallLinks = {
  patient: string;
  doctor: string;
  sales: string | null;
  salesName: string | null;
};

/** A doctor's time on a day, for admin's booking. */
export type OpsSlot = { id: string; startTime: string; free: boolean };
