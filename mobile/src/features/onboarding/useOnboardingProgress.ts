/**
 * The onboarding state machine, the app's copy of src/app/onboarding/useOnboardingProgress.ts (that file
 * uses Next's router, so it cannot be shared; everything it calls is). The answers and their checks are the
 * web's onboardingDraft.ts and onboardingStepAnswer.ts; question 9's paths the web's useBloodTestPath.ts.
 * Order of calls: questions 1 to 8 are each saved (PATCH /api/onboarding/step); after question 8 the
 * profile is completed (POST /api/onboarding/complete); only then comes question 9, the first step: the
 * care package and a home blood test ("lab"), or a recent report ("upload", then "sent").
 *
 * The draft lives in memory only (React state): nothing about the patient's health is written to the phone.
 * Every answer is saved as soon as Continue is pressed, so "Save and exit" only has to leave.
 */

import { useEffect, useRef, useState } from "react";
import { letHomeOpenUntilRestart } from "@m/lib/useOnboardingGate";
import { nextOpenStep, type Prefilled } from "@/app/onboarding/freeCheckPrefill";
import { answersFrom, draftFrom, experienceToggled, type DraftChanges, type Problem } from "@/app/onboarding/onboardingDraft";
import { LAST_SAVED_STEP, REPORT_STEP } from "@/app/onboarding/onboardingOptions";
import { isProblem, stepAnswerFor } from "@/app/onboarding/onboardingStepAnswer";
import { useBloodTestPath } from "./useBloodTestPath";
import { errorMessage } from "@/lib/http/apiClient";
import { clearFreeCheck } from "@/lib/onboarding/freeCheck";
import { updateSessionUser } from "@/lib/session/authSession";
import { completeOnboarding, saveOnboardingStep } from "@/services/onboardingService";
import type { OnboardingConfig, OnboardingStatus, OnboardingStepAnswer } from "@/types/onboarding";
import { goHome } from "@m/features/payments/checkout";

export function useOnboardingProgress(status: OnboardingStatus | null, config: OnboardingConfig, prefilled?: Prefilled) {
  const chosen = prefilled?.status.completed ? prefilled.firstStep : undefined;
  const path = useBloodTestPath(chosen === "UPLOAD" ? "upload" : "steps");
  const [autoLab, setAutoLab] = useState(chosen === "LAB");
  const [step, setStep] = useState(status?.currentStep ?? 1);
  const [busy, setBusy] = useState(false);
  const [welcomeBack, setWelcomeBack] = useState((status?.lastCompletedStep ?? 0) > 0);
  const skip = useRef(prefilled?.done ?? []);
  const welcomeLine = prefilled?.fromCheck ? "Welcome back." : undefined;
  const [problem, setProblem] = useState<Problem | null>(prefilled?.problem ? { message: prefilled.problem } : null);
  const [draft, setDraft] = useState(() => draftFrom(status?.answers));
  // complete runs once: going back to question 8 and on again does not repeat it
  const completed = useRef(Boolean(status?.completed));
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // bumped by Back and Save and exit, so a save still in flight cannot move the patient forward afterwards
  const navigation = useRef(0);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!welcomeBack) return;
    const timer = setTimeout(() => setWelcomeBack(false), 4200);
    return () => clearTimeout(timer);
  }, [welcomeBack]);

  useEffect(
    () => () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
    },
    [],
  );

  const update = (changes: DraftChanges) => {
    setDraft((current) => ({ ...current, ...(typeof changes === "function" ? changes(current) : changes) }));
    setProblem(null);
  };

  const submit = async (override?: OnboardingStepAnswer) => {
    if (busyRef.current || step === REPORT_STEP) return;
    const answer = override ?? stepAnswerFor(step, draft, config);
    if (isProblem(answer)) {
      setProblem(answer);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setProblem(null);
    const ticket = navigation.current;
    try {
      await saveOnboardingStep(answer, config.consentVersion);
      if (ticket !== navigation.current) return;
      const upNext = nextOpenStep(skip.current, answer.step);
      if (upNext > LAST_SAVED_STEP && !completed.current) {
        await completeOnboarding(answersFrom(draft, config));
        completed.current = true;
        if (ticket !== navigation.current) return;
        updateSessionUser({ fullName: `${draft.firstName.trim()} ${draft.lastName.trim()}`.trim() });
        clearFreeCheck();
        if (prefilled?.firstStep === "UPLOAD") path.setPhase("upload");
        else if (prefilled?.firstStep === "LAB") setAutoLab(true);
      }
      setStep(upNext);
    } catch (error) {
      if (ticket === navigation.current) setProblem({ message: errorMessage(error) });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  /** Single answers: show the tick, then move on a beat later. */
  const pickThenGo = (answer: OnboardingStepAnswer) => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    advanceTimer.current = setTimeout(() => submit(answer), 260);
  };

  /** One screen back: through the lab booking's steps, then to question 9, then question by question. */
  const back = () => {
    navigation.current++;
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    setProblem(null);
    if (!path.stepBack()) setStep((current) => Math.max(1, current - 1));
  };

  const saveAndExit = () => {
    navigation.current++;
    letHomeOpenUntilRestart();
    goHome();
  };

  return {
    phase: path.phase,
    setPhase: path.setPhase,
    lab: path.lab,
    step,
    busy,
    problem,
    welcomeBack,
    welcomeLine,
    draft,
    update,
    toggleExperience: (code: string) => update({ experience: experienceToggled(draft.experience, code) }),
    submit,
    pickThenGo,
    autoLab,
    openLab: (picked: Parameters<typeof path.openLab>[0]) => {
      setProblem(null);
      setAutoLab(false);
      path.openLab(picked);
    },
    openUpload: () => {
      setProblem(null);
      setAutoLab(false);
      path.openPath(true);
    },
    back,
    saveAndExit,
  };
}

export type OnboardingProgress = ReturnType<typeof useOnboardingProgress>;
