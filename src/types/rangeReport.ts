/**
 * The range report: a patient's blood test explained, with the programme their counsellor recommends.
 * The backend works it out (supabase/functions/api/lib/rangeReport.ts) and keeps each one as it was made.
 * Docs: docs/backend/range-report.md.
 */

export type MarkerStatus = "IN" | "EDGE" | "HIGH" | "LOW";

/** One value as the salesperson confirmed it. `code` is "" for a test we keep no entry for. */
export type LabValue = {
  code: string;
  name: string;
  value: number;
  unit: string;
  low: number | null;
  high: number | null;
};

export type ReportRow = {
  code: string;
  name: string;
  value: string;
  unit: string;
  ref: string;
  status: MarkerStatus;
  /** where the value and its range sit on the bar, 0 to 1 */
  at: number;
  from: number;
  to: number;
};

export type RangeReport = {
  madeOn: string;
  patient: {
    name: string;
    first: string;
    age: number;
    sex: string | null;
    heightCm: number;
    weightKg: number;
    bmi: number;
    bmiBand: string;
  };
  doctor: {
    name: string;
    qualification: string | null;
    registration: string | null;
  } | null;
  counsellor: string | null;
  counts: { in: number; edge: number; out: number; total: number };
  short: string;
  goodNote: string | null;
  sumNote: string | null;
  good: ReportRow[];
  out: ReportRow[];
  edge: ReportRow[];
  problems: { title: string; text: string; chips: string[] }[];
  hidden: (ReportRow & { target: string; text: string })[];
  ahead: { when: string; text: string }[];
  targets: {
    midMonth: number;
    rows: { name: string; now: string; mid: string; end: string }[];
  };
  possible: {
    fromKg: number;
    toKg: number;
    lossKg: number;
    firstKg: number;
  } | null;
  plan: {
    name: string;
    months: number;
    priceRupees: number;
    lines: string[];
    /** the programme's printed price, when it is above what they pay */
    mrpRupees?: number | null;
    /** the medicine pack the plan is sold with (a name alone on reports made before 5 Dec 2026) */
    medicine: ReportMedicine | string | null;
    also?: string | null;
    /** the programme and the medicine pack together */
    total?: {
      mrpRupees: number;
      priceRupees: number;
      saveRupees: number;
      perMonthRupees: number;
    };
  };
  /** tests worth adding, from what the values suggest */
  suggest?: { tests: string[]; text: string } | null;
  /** the sample was collected at home through us */
  atHome?: boolean;
};

/** A medicine pack as the customer is shown it: the printed MRP, their price after the pack's discount. */
export type ReportMedicine = {
  name: string;
  months: number;
  /** each month's strength, in order */
  doses: string[];
  mrpRupees: number;
  priceRupees: number;
  discountPercent: number;
};

export type RangeReportPage = {
  id: string;
  report: RangeReport;
  sent: boolean;
  patientId: string;
  /** a salesperson or an admin: may share it */
  canSend: boolean;
  /** staff only */
  mobile: string | null;
};

/** What the form starts from. */
export type RangeReportDraft = {
  name: string;
  age: number | null;
  gender: string | null;
  heightCm: number | null;
  weightKg: number | null;
  doctor: string | null;
  counsellor: string | null;
  /** the medicine packs a report can be made with, at the customer's price */
  medicines: (ReportMedicine & { id: string })[];
  plans: {
    id: string;
    name: string;
    months: number;
    priceRupees: number;
    mrpRupees: number | null;
  }[];
  reports: { id: string; title: string; source: string; addedOn: string }[];
  /** the values confirmed last time */
  values: LabValue[];
  planId: string | null;
  medicineId: string | null;
  last: { id: string; madeAt: string; sent: boolean } | null;
  /** a report can be read into the form (from the lab, or from the file) */
  canRead: boolean;
  markers: {
    code: string;
    name: string;
    unit: string;
    group: string;
    low: number | null;
    high: number | null;
  }[];
};

export type RangeReportForm = {
  age: number;
  heightCm: number;
  weightKg: number;
  values: LabValue[];
  planId: string;
  medicineId: string | null;
};
