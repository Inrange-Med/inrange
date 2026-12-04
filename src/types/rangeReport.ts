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
    medicine: string | null;
  };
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
  /** the medicines on their signed prescription */
  medicines: string[];
  plans: { id: string; name: string; months: number; priceRupees: number }[];
  reports: { id: string; title: string; source: string; addedOn: string }[];
  /** the values confirmed last time */
  values: LabValue[];
  planId: string | null;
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
  medicine: string | null;
};
