/**
 * The free check's answers (/assessment, before sign-in), handed to onboarding after sign-in so
 * nobody answers the same question twice (client call, 12 Nov 2026: height, weight, age and health
 * questions come before the mobile number). They live in this browser tab only (sessionStorage):
 * nothing is sent until the person signs in, and closing the tab forgets them. Onboarding saves them
 * to the profile, then clears them once the profile is complete.
 *
 * The check also takes the name, email, mobile and consent (`identity`) and the first step chosen
 * on its plan (`firstStep`: home blood tests or a report upload), then the code, so onboarding after
 * sign-in can save questions 1 to 8 and open that first step at once (calls, 12 and 16 Nov 2026:
 * fewer clicks before payment, the code as late as possible). A consent is kept with the wording
 * version it was given to; onboarding asks again if the backend's version differs.
 *
 * Every read is checked again (ranges and codes as the backend accepts them), so a stale, edited or
 * older-format value is ignored rather than saved.
 */

import { API_BASE_URL } from "@/config/env";
import { readLeadSource } from "./leadSource";
import type { ConditionAnswer, ConsentType, Gender } from "@/types/onboarding";
import {
  AGE_MAX,
  AGE_MIN,
  CONDITIONS,
  CONSENTS,
  EXPERIENCES,
  FIRST_TIME,
  GENDERS,
  HEIGHT_CM,
  WEIGHT_KG,
} from "./answerLists";

const KEY = "inrange-free-check";
const VERSION = 1;
/** Older answers are dropped: a weight from yesterday's check should not become today's baseline. */
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

/** Question 1 and question 8, given on the check's last step before the code is sent. */
export type FreeCheckIdentity = {
  firstName: string;
  lastName: string;
  email: string;
  /** 10 digits, so a reload on the plan can still send the code; never saved to the profile from here */
  mobile?: string;
  consents: ConsentType[];
  consentVersion: string;
};

/** The first step chosen on the check's plan: the care package with home blood tests, or a report. */
export type FirstStep = "LAB" | "UPLOAD";

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type FreeCheckAnswers = {
  gender: Gender;
  ageYears: number;
  /** one decimal */
  heightCm: number;
  /** one decimal */
  weightKg: number;
  weightLossExperience: string[];
  noConditions: boolean;
  conditions: ConditionAnswer[];
  identity?: FreeCheckIdentity;
  firstStep?: FirstStep;
};

type Stored = FreeCheckAnswers & { v: number; savedAt: number };

const tenth = (value: number) => Math.round(value * 10) / 10;
const inRange = (value: unknown, min: number, max: number) =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= min &&
  value <= max;

/** Name, email and consents as onboarding will save them, or undefined when any is not usable. */
function checkedIdentity(raw: unknown): FreeCheckIdentity | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const i = raw as Partial<FreeCheckIdentity>;
  const firstName = typeof i.firstName === "string" ? i.firstName.trim() : "";
  const lastName = typeof i.lastName === "string" ? i.lastName.trim() : "";
  const email = typeof i.email === "string" ? i.email.trim() : "";
  if (!firstName || firstName.length > 60 || lastName.length > 60)
    return undefined;
  if (!EMAIL_PATTERN.test(email) || email.length > 120) return undefined;
  if (typeof i.consentVersion !== "string" || !i.consentVersion)
    return undefined;
  const mobile =
    typeof i.mobile === "string" && /^[6-9]\d{9}$/.test(i.mobile)
      ? i.mobile
      : undefined;
  const consents = Array.isArray(i.consents)
    ? CONSENTS.map((c) => c.type).filter((type) => i.consents!.includes(type))
    : [];
  return {
    firstName,
    lastName,
    email,
    ...(mobile && { mobile }),
    consents,
    consentVersion: i.consentVersion,
  };
}

/** The answers as onboarding will save them, or null when anything is missing or out of range. */
export function checkedAnswers(raw: unknown): FreeCheckAnswers | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Partial<FreeCheckAnswers>;
  if (!GENDERS.some((g) => g.code === a.gender)) return null;
  if (!inRange(a.ageYears, AGE_MIN, AGE_MAX) || !Number.isInteger(a.ageYears))
    return null;
  if (!inRange(a.heightCm, HEIGHT_CM.min, HEIGHT_CM.max)) return null;
  if (!inRange(a.weightKg, WEIGHT_KG.min, WEIGHT_KG.max)) return null;

  const experience = Array.isArray(a.weightLossExperience)
    ? a.weightLossExperience.filter((code) =>
        EXPERIENCES.some((e) => e.code === code),
      )
    : [];
  if (!experience.length) return null;
  if (experience.includes(FIRST_TIME) && experience.length > 1) return null;

  const noConditions = a.noConditions === true;
  const conditions = Array.isArray(a.conditions)
    ? a.conditions.filter(
        (c): c is ConditionAnswer =>
          !!c &&
          typeof c.code === "string" &&
          CONDITIONS.some((known) => known.code === c.code) &&
          // PCOS is never asked of men, so never kept for them
          !(a.gender === "Male" && c.code === "PCOS") &&
          (c.code !== "OTHER" ||
            (typeof c.otherText === "string" && c.otherText.trim().length > 0)),
      )
    : [];
  if (noConditions === conditions.length > 0) return null;

  return {
    gender: a.gender as Gender,
    ageYears: a.ageYears as number,
    heightCm: tenth(a.heightCm as number),
    weightKg: tenth(a.weightKg as number),
    weightLossExperience: [...new Set(experience)],
    noConditions,
    conditions: conditions.map((c) =>
      c.code === "OTHER"
        ? { code: c.code, otherText: c.otherText!.trim().slice(0, 120) }
        : { code: c.code },
    ),
    ...(a.identity ? { identity: checkedIdentity(a.identity) } : {}),
    ...(a.firstStep === "LAB" || a.firstStep === "UPLOAD"
      ? { firstStep: a.firstStep }
      : {}),
  };
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    // storage blocked (some private modes): the check still works, onboarding just asks again
    return null;
  }
}

/** Keeps the finished check for onboarding. Returns false when the browser would not store it. */
/**
 * The details step is done (name, email, mobile, consent ticked): the number becomes a lead for the sales team at
 * once, with what was answered (1 Dec 2026 call: a number given is a lead, whether or not the code is entered).
 * Nothing waits on it and a failure is silent: the check carries on either way.
 */
export function sendLead(answers: FreeCheckAnswers) {
  const id = answers.identity;
  if (!id?.mobile || id.consents.length === 0) return;
  void fetch(`${API_BASE_URL}/api/leads`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive: true,
    body: JSON.stringify({
      mobile: id.mobile,
      firstName: id.firstName,
      lastName: id.lastName,
      email: id.email,
      consent: true,
      firstStep: answers.firstStep ?? null,
      answers,
      // where they first came from on this visit (leadSource.ts): ad tags and a host name, nothing about them
      source: readLeadSource(),
    }),
  }).catch(() => undefined);
}

export function saveFreeCheck(
  answers: FreeCheckAnswers,
  now = Date.now(),
): boolean {
  const checked = checkedAnswers(answers);
  const store = storage();
  if (!checked || !store) return false;
  try {
    store.setItem(
      KEY,
      JSON.stringify({ ...checked, v: VERSION, savedAt: now } satisfies Stored),
    );
    return true;
  } catch {
    return false;
  }
}

/** The finished check from this tab, or null (none, too old, or not valid any more). */
export function readFreeCheck(now = Date.now()): FreeCheckAnswers | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as Partial<Stored>;
    const fresh =
      stored.v === VERSION &&
      typeof stored.savedAt === "number" &&
      now - stored.savedAt >= 0 &&
      now - stored.savedAt <= MAX_AGE_MS;
    const answers = fresh ? checkedAnswers(stored) : null;
    if (!answers) store.removeItem(KEY);
    return answers;
  } catch {
    return null;
  }
}

export function clearFreeCheck(): void {
  try {
    storage()?.removeItem(KEY);
  } catch {
    // nothing to do: the tab forgets it on close
  }
}

/** Body mass index to one decimal. */
export const bmiFrom = (heightCm: number, weightKg: number) =>
  Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10;
