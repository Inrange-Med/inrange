/**
 * The health questions' bundled answer lists and limits, shared by the public free check
 * (/assessment, before sign-in) and onboarding (after it), so both store the same codes. The backend
 * may serve its own lists to onboarding (GET /api/onboarding/config); the free check runs before
 * sign-in, so it always uses these. Codes are what the backend stores; labels are what a person reads.
 */

import type { ConsentText, Gender, OnboardingOption } from "@/types/onboarding";

export const GENDERS: { code: Gender; label: string }[] = [
  { code: "Male", label: "Male" },
  { code: "Female", label: "Female" },
  { code: "Other", label: "Other" },
];

export const AGE_MIN = 18;
export const AGE_MAX = 90;
/** The backend's accepted ranges (docs/backend/onboarding.md, Validation). */
export const HEIGHT_CM = { min: 120, max: 220 } as const;
export const WEIGHT_KG = { min: 30, max: 250 } as const;

export const FIRST_TIME = "FIRST_TIME";

export const EXPERIENCES: OnboardingOption[] = [
  { code: FIRST_TIME, label: "This is my first real attempt" },
  { code: "SELF_DIET", label: "Diet and exercise on my own" },
  { code: "PROGRAMME", label: "A dietitian, gym programme or app" },
  { code: "DOCTOR_MEDS", label: "Medicine prescribed by a doctor" },
  { code: "SURGERY", label: "Weight-loss surgery" },
];

/** In pairs that share one phone row without breaking a label: a long name beside a short one. */
export const CONDITIONS: OnboardingOption[] = [
  { code: "T2D", label: "Type 2 diabetes" },
  { code: "PREDIABETES", label: "Prediabetes" },
  { code: "BP", label: "High blood pressure" },
  { code: "PCOS", label: "PCOS" },
  { code: "THYROID", label: "Thyroid condition" },
  { code: "FATTY_LIVER", label: "Fatty liver" },
  { code: "LIPIDS", label: "High cholesterol" },
  { code: "SLEEP_APNOEA", label: "Sleep apnoea" },
  { code: "HEART", label: "Heart disease" },
  { code: "KIDNEY", label: "Kidney disease" },
  { code: "OTHER", label: "Something else" },
];

/** PCOS is asked only of people who did not answer Male. */
export const conditionsFor = (
  conditions: OnboardingOption[],
  gender: Gender | null,
) =>
  conditions.filter(
    (condition) => !(gender === "Male" && condition.code === "PCOS"),
  );

/** A first attempt and past attempts each clear the other. */
export const experienceToggled = (experience: string[], code: string) =>
  experience.includes(code)
    ? experience.filter((chosen) => chosen !== code)
    : code === FIRST_TIME
      ? [FIRST_TIME]
      : [...experience.filter((chosen) => chosen !== FIRST_TIME), code];

/** The consent wording, shared by onboarding and the free check's last step. Bump the version when
    the wording changes: a consent given to older wording is asked again. */
export const CONSENT_VERSION = "2026-12";

export const CONSENTS: ConsentText[] = [
  {
    type: "TERMS",
    title: "Terms of service",
    line: "How inrange works, what it costs and how to cancel.",
    more: "You are 18 or over and the details you give are yours and true. Plans are paid only after your doctor's review, with an itemised price before you pay.",
    required: true,
  },
  {
    type: "PRIVACY",
    title: "Privacy notice",
    line: "What we collect, why, and how to delete it.",
    more: "The full notice lists what we collect, why and who can see it. You can ask for a copy, a correction or deletion at any time, and complain to the Data Protection Board of India.",
    required: true,
  },
  {
    type: "HEALTH_DATA",
    title: "Use of my health details",
    line: "Your doctor and care team read your answers and readings.",
    more: "Only the people treating you can see your health details. Every time a doctor opens your record, it is logged.",
    required: true,
  },
  {
    type: "TELECONSULT",
    title: "Consultation by video",
    line: "Under India's Telemedicine Practice Guidelines 2020.",
    more: "Your doctor may decide a video consultation is not enough and ask you to see someone in person. inrange is not for emergencies: call 112.",
    required: true,
  },
  {
    // 3 Dec 2026 call: the AI scribe is gone; call recording is the first optional choice and starts ticked on the
    // free check and in onboarding; the patient can untick it. A pre-ticked box is a weak consent under the DPDP Act 2023,
    // which asks for a clear affirmative action: it only starts each call's Join screen question at yes, and the
    // yes relied on is the one given there, for that call. Counsel to confirm.
    type: "RECORDING",
    title: "Call recording",
    line: "Record my video consultations so my care team can watch them again.",
    more: "Before each call you are asked again, and you can say no for that call. Only your care team can watch a recording, and it is kept for 15 days. If you say no, nothing about your care changes.",
    required: false,
  },
  {
    // optional (DPDP Act 2023, WhatsApp's opt-in rule): without it nothing is sent on WhatsApp and the app
    // shows everything; the profile's "Updates on WhatsApp" switch and a STOP reply turn it off
    type: "WHATSAPP",
    title: "Updates on WhatsApp",
    line: "Updates about my care from inrange on WhatsApp: bookings, blood tests, any prescription, orders and reminders.",
    more: "inrange messages you from its WhatsApp number about your bookings and the link to join, your blood tests and report, any prescription your doctor writes, your order's progress, and the reminders you choose. Messages never name a medicine, a diagnosis or a price: those stay in the app. Reply STOP at any time, or turn it off in your profile.",
    required: false,
  },
];

/** The consents care needs (all but the optional call recording and WhatsApp). */
export const REQUIRED_CONSENTS = CONSENTS.filter((c) => c.required).map(
  (c) => c.type,
);
