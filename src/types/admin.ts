/** The inrange team's admin area: eligibility reviews and the doctor roster. */

import type { MedicalReport } from "./report";

export type ReviewPath = "OWN_REPORT" | "LAB_TEST";
export type ReviewDecision = "APPROVED" | "NOT_APPROVED";
export type ReviewStage = "UNDER_REVIEW" | ReviewDecision;

/** What the backend read from the file itself when it arrived (null fields: not in the file). */
export type ReportFacts = {
  /** false for files stored before these checks existed */
  read: boolean;
  producer: string | null;
  creator: string | null;
  /** ISO dates from inside the PDF */
  created: string | null;
  modified: string | null;
  encrypted: boolean;
};

/** Another stored report that is byte for byte the same file. */
export type SameFile = {
  mobile: string;
  samePatient: boolean;
  reviewStatus: ReviewStage | null;
  uploadedAt: string;
};

export type ReviewReport = {
  id: number;
  title: string;
  source: "UPLOAD" | "LAB";
  kind: "pdf" | "image";
  fileName: string | null;
  sizeBytes: number | null;
  uploadedAt: string;
  /** UNDER_REVIEW: new since the last decision */
  reviewStatus: ReviewStage | null;
  /** the API path that streams the file (fileService.getFile) */
  file: string | null;
  facts: ReportFacts;
  sameFile: SameFile[];
};

/** One patient's eligibility review, waiting or decided. Times are ISO with +05:30. */
export type EligibilityReview = {
  patientId: number;
  name: string;
  mobile: string;
  age: number | null;
  gender: string | null;
  path: ReviewPath;
  stage: ReviewStage;
  /** The note shown to the patient (always set for NOT_APPROVED). */
  note: string | null;
  labBookingId: string | null;
  waitingSince: string;
  decidedAt: string | null;
  decidedBy: string | null;
  reports: ReviewReport[];
};

/** A patient whose eligibility waits on a home blood test; their report joins the queue when it arrives. */
export type AwaitingLab = {
  patientId: number;
  name: string;
  mobile: string;
  bookingId: string | null;
  status:
    | "PAYMENT_PENDING"
    | "BOOKED"
    | "COLLECTOR_ASSIGNED"
    | "SAMPLE_COLLECTED"
    | "PROCESSING"
    | "REPORT_READY"
    | "CANCELLED"
    | "EXPIRED"
    | null;
  slotDate: string | null;
  slotStart: string | null;
  slotEnd: string | null;
  packageName: string | null;
  /** the lab refused the booking after payment; the care team must sort it out */
  needsAttention: boolean;
  updatedAt: string | null;
};

export type ReviewQueue = {
  waiting: EligibilityReview[];
  decided: EligibilityReview[];
  awaitingLab: AwaitingLab[];
  /** dry runs only: the lab steps can be walked by hand from the Waiting on the lab list */
  labSimulation: boolean;
};

/** One patient's blood reports where the team looks for them: the review to decide (as on Reviews), and every report. */
export type PatientReview = {
  review: EligibilityReview | null;
  reports: MedicalReport[];
};

/** Someone an admin took off the dashboards (a team member who signed up to try the product). `name`: null before onboarding. */
export type HiddenPatient = {
  id: string;
  name: string | null;
  mobile: string;
  hiddenAt: string;
  hiddenBy: string | null;
};

/**
 * The profile fields an admin may change (everything but the mobile): the client's doctor onboarding form (3 Dec
 * 2026 call). Email, home address and signature are the team's only, never shown to patients; the photo is drawn on
 * cards sent to patients. "" is empty.
 */
export type DoctorDetails = {
  fullName: string;
  specialization: string;
  qualification: string;
  registrationNo: string;
  /** the medical council that registered them */
  council: string;
  /** years of experience, as the doctor gave it ("12 years") */
  experience: string;
  languages: string[];
  /** the short bio */
  about: string;
  consultationFeeRupees: number | null;
  email: string;
  homeAddress: string;
  clinicName: string;
  clinicAddress: string;
  clinicPincode: string;
  /** an absolute https link (an upload gives one) or a site path starting with "/" */
  photoUrl: string;
  /** social media links, as typed */
  socials: string;
  /** "1,000+", as the doctor gave it */
  patientsTreated: string;
};

export type AdminDoctor = DoctorDetails & {
  id: number;
  mobile: string;
  active: boolean;
  /** True until the doctor or admin sets their own hours. */
  usesDefaultHours: boolean;
  upcomingConsultations: number;
  /** a signature picture is on file (it opens only for admin) */
  hasSignature: boolean;
};

/** `signatureUrl`: the private path an upload gave, sent only with a new signature. */
export type NewDoctor = DoctorDetails & {
  mobile: string;
  signatureUrl?: string;
};

export type DoctorChanges = Partial<DoctorDetails> & {
  active?: boolean;
  signatureUrl?: string;
};
