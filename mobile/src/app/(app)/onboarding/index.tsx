/**
 * /onboarding: the health profile, one question at a time, then the first step (the web's /onboarding:
 * OnboardingFlow, CurrentOnboardingScreen, OnboardingTopBar, QuestionScreen and blood-test-step/*).
 *
 * Where the patient starts (OnboardingFlow's loadStart, same rules): GET /api/onboarding/status and
 * /api/onboarding/config (a list the backend leaves out falls back to the bundled one). An unfinished
 * profile resumes at its question. A finished profile opens at question 9 until a path is under way
 * (GET /api/eligibility), then goes Home; /onboarding?step=report (Home's blood test buttons) asks for
 * question 9 when the backend cannot say how far the profile got. A free check saved on this device is
 * prefilled first (freeCheckPrefill.ts; natively there is none yet, so this path is quiet).
 *
 * Question 9 offers the care package and a home blood test (pay first through the checkout, then book
 * the address and time), or uploading a recent report. The draft lives in memory only.
 */

import { Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { BackHandler, View } from "react-native";
import { prefillFromFreeCheck, type Prefilled } from "@/app/onboarding/freeCheckPrefill";
import { bmiOf, type OnboardingDraft } from "@/app/onboarding/onboardingDraft";
import { BUNDLED_CONFIG, CHAPTERS, LAST_SAVED_STEP, REPORT_STEP, STEP_QUESTIONS } from "@/app/onboarding/onboardingOptions";
import { isProblem, stepAnswerFor } from "@/app/onboarding/onboardingStepAnswer";
import { errorMessage } from "@/lib/http/apiClient";
import { readFreeCheck } from "@/lib/onboarding/freeCheck";
import { getSessionUser } from "@/lib/session/authSession";
import { getMyEligibility } from "@/services/eligibilityService";
import { getOnboardingConfig, getOnboardingStatus } from "@/services/onboardingService";
import { getMyProfile } from "@/services/patientProfileService";
import { uploadReport } from "@/services/reportService";
import type { OnboardingAnswers, OnboardingConfig, OnboardingStatus } from "@/types/onboarding";
import { Button, Card, ChapterPill, Notice, Screen, Skeleton, Steps, Text, space } from "@m/kit";
import type { LabPatientDraft } from "@m/features/lab-booking/useLabBookingFlow";
import { LabBookingSteps } from "@m/features/lab-booking/LabBookingSteps";
import {
  AgeQuestion,
  BmiReadout,
  ConditionsQuestion,
  ConsentQuestion,
  ExperienceQuestion,
  FirstStepChoice,
  GenderQuestion,
  HeightQuestion,
  NameQuestion,
  WeightQuestion,
} from "@m/features/onboarding/Questions";
import { useOnboardingProgress } from "@m/features/onboarding/useOnboardingProgress";
import { goHome, openCheckout } from "@m/features/payments/checkout";
import { ReportUploadForm } from "@m/features/report-upload/ReportUploadForm";

type Start = { redirectHome: true } | { status: OnboardingStatus | null; config: OnboardingConfig; prefilled?: Prefilled };

/** The answers for question 9 when the status endpoint cannot give them: name, age and the BMI's inputs from the profile. */
async function answersFromProfile(): Promise<OnboardingAnswers> {
  const profile = await getMyProfile().catch(() => null);
  const [firstName = "", ...rest] = (profile?.fullName ?? "").trim().split(/\s+/);
  return {
    firstName,
    lastName: rest.join(" "),
    email: profile?.email ?? "",
    gender: profile?.gender ?? null,
    ageYears: profile?.age ?? null,
    heightCm: profile?.heightCm ?? null,
    weightKg: profile?.weightKg ?? null,
    weightLossExperience: [],
    conditions: null,
    noConditions: false,
    consents: [],
  };
}

async function loadStart(askedForReport: boolean): Promise<Start> {
  const user = getSessionUser();
  // the app is for patients; the signed-in layout already sends anyone signed out to sign-in
  if (!user || user.role !== "PATIENT") return { redirectHome: true };
  const [status, served] = await Promise.all([getOnboardingStatus(), getOnboardingConfig()]);
  const config = { ...BUNDLED_CONFIG, ...served };
  const stored = status?.completed ? null : readFreeCheck();
  const forThisNumber = !stored?.identity?.mobile || stored.identity.mobile === user.mobile.replace(/\D/g, "").slice(-10);
  const check = forThisNumber ? stored : null;
  if (check) {
    const prefilled = await prefillFromFreeCheck(check, status, config);
    return { status: prefilled.status, config, prefilled };
  }
  // a saved but unfinished profile always resumes at its question, even from a ?step=report link
  if (status && !status.completed) return { status, config };
  if (!status && !askedForReport) return { status, config };
  // the profile is done: question 9 until a path is chosen
  const eligibility = await getMyEligibility();
  if (eligibility && !eligibility.labCredit && (eligibility.path === "OWN_REPORT" || eligibility.stage !== "NOT_STARTED")) return { redirectHome: true };
  return {
    status: { currentStep: REPORT_STEP, lastCompletedStep: LAST_SAVED_STEP, completed: true, answers: status?.answers ?? (await answersFromProfile()) },
    config,
  };
}

export default function Onboarding() {
  const { step } = useLocalSearchParams<{ step?: string }>();
  const askedForReport = step === "report";
  const [start, setStart] = useState<Start | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // once per visit (writes during onboarding must never reload it and reset the answers)
  useEffect(() => {
    let live = true;
    setError(null);
    loadStart(askedForReport)
      .then((result) => {
        if (!live) return;
        if ("redirectHome" in result) goHome();
        else setStart(result);
      })
      .catch((caught) => live && setError(errorMessage(caught, "Your profile could not be loaded. Check your connection and try again.")));
    return () => {
      live = false;
    };
  }, [askedForReport, attempt]);

  if (error)
    return (
      <Screen back={false} title="Your health profile">
        <Notice tone="error" title={error} action="Try again" onAction={() => setAttempt((n) => n + 1)} />
      </Screen>
    );
  if (!start || "redirectHome" in start)
    return (
      <Screen back={false} title="Your health profile">
        <Skeleton height={56} />
        <Skeleton height={56} />
        <Skeleton height={56} />
      </Screen>
    );
  return <OnboardingScreens status={start.status} config={start.config} prefilled={start.prefilled} />;
}

/** The person step of the home test starts from the onboarding answers; Redcliffe takes only male or female. */
function patientFrom(draft: OnboardingDraft): LabPatientDraft | undefined {
  if (!draft.firstName.trim()) return undefined;
  return {
    name: `${draft.firstName.trim()} ${draft.lastName.trim()}`.trim(),
    age: Number(draft.age) || 0,
    gender: draft.gender === "Other" ? null : draft.gender,
    mobile: (getSessionUser()?.mobile ?? "").replace(/\D/g, "").slice(-10),
    email: draft.email.trim(),
  };
}

function OnboardingScreens({ status, config, prefilled }: { status: OnboardingStatus | null; config: OnboardingConfig; prefilled?: Prefilled }) {
  const progress = useOnboardingProgress(status, config, prefilled);
  const { phase, step, draft, problem, update, lab } = progress;
  const bmi = bmiOf(draft.heightCm, draft.weightKg);
  const chapterIndex = Math.max(0, CHAPTERS.findIndex((chapter) => chapter.steps.includes(phase === "steps" ? step : REPORT_STEP)));
  const chapter = CHAPTERS[chapterIndex];
  const canGoBack = phase !== "sent" && !(phase === "steps" && step === 1);

  // Android's back steps back through the questions and the booking, as the top bar's Back does
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (!canGoBack) return phase !== "sent" ? false : true;
        progress.back();
        return true;
      });
      return () => sub.remove();
    }, [canGoBack, phase, progress]),
  );

  const exit = phase !== "sent" ? <Button kind="quiet" full={false} label="Save and exit" onPress={progress.saveAndExit} accessibilityHint="Your answers so far are saved" /> : undefined;
  const head = (
    <View style={{ gap: space.md }}>
      <Steps label="Profile" caption={false} steps={CHAPTERS.map((c) => ({ label: c.name }))} current={phase === "sent" ? CHAPTERS.length : chapterIndex} />
      {phase !== "sent" ? <ChapterPill n={chapterIndex + 1} name={chapter.name} /> : null}
    </View>
  );
  const screenKey = `${phase}-${step}-${lab.step}`;
  // inside the flow an iOS edge swipe would leave it and drop the answers or the booking; Back steps instead
  const swipeGuard = <Stack.Screen options={{ gestureEnabled: !canGoBack }} />;

  if (phase === "upload")
    return (
      <Screen key={screenKey} title="Upload your report" subtitle="A PDF or photo, from the last 3 months." onBack={progress.back} right={exit}>
        {head}
        {swipeGuard}
        <ReportUploadForm
          chooseLabel="Choose the report"
          submitLabel="Send for review"
          onUpload={async (report) => {
            await uploadReport({ ...report, purpose: "ELIGIBILITY" });
            progress.setPhase("sent");
          }}
        />
      </Screen>
    );

  if (phase === "sent")
    return (
      <Screen key={screenKey} back={false} title="Report sent" subtitle="Our doctors will review it. We will let you know when to book your consultation." footer={<Button label="Go to my account" onPress={goHome} testID="onboarding-done" />}>
        {head}
        {swipeGuard}
        <Card>
          <BmiReadout bmi={bmi} />
        </Card>
      </Screen>
    );

  if (phase === "lab")
    return (
      <Screen key={screenKey} title={lab.title} onBack={progress.back} right={exit}>
        {head}
        {swipeGuard}
        <LabBookingSteps
          flow={lab}
          initialPatient={patientFrom(draft)}
          // the review just showed the bill, so the checkout opens Razorpay without a second Pay tap
          onPay={(booking) => openCheckout({ purpose: "LAB_BOOKING", referenceId: booking.id, returnTo: "/", payNow: true })}
          onBooked={goHome}
          beforePay={
            <Card>
              <BmiReadout bmi={bmi} />
            </Card>
          }
        />
      </Screen>
    );

  const { question, why } = STEP_QUESTIONS[step];
  const answers: Record<number, ReactNode> = {
    1: <NameQuestion draft={draft} problem={problem} update={update} />,
    2: <GenderQuestion genders={config.genders} draft={draft} update={update} pickThenGo={progress.pickThenGo} />,
    3: <AgeQuestion draft={draft} problem={problem} update={update} />,
    4: <HeightQuestion draft={draft} update={update} />,
    5: <WeightQuestion draft={draft} update={update} />,
    6: <ExperienceQuestion experiences={config.experiences} selected={draft.experience} onToggle={progress.toggleExperience} />,
    7: <ConditionsQuestion config={config} draft={draft} problem={problem} update={update} />,
    8: <ConsentQuestion consents={config.consents} draft={draft} update={update} />,
    9: <FirstStepChoice onLab={progress.openLab} onUpload={progress.openUpload} />,
  };
  const ready = step === REPORT_STEP || !isProblem(stepAnswerFor(step, draft, config));
  const dock =
    step !== REPORT_STEP ? (
      <View style={{ gap: space.sm }}>
        {/* what is missing shows right above the button the patient just tapped, never below the fold
            ("Tick the box to continue." was off screen on the consent step, found on the emulator) */}
        {problem && !problem.field ? (
          <Text variant="smallStrong" tone="high" style={{ textAlign: "center" }} accessibilityRole="alert" accessibilityLiveRegion="assertive">
            {problem.message}
          </Text>
        ) : null}
        <Button label={progress.busy ? "Saving" : "Continue"} busy={progress.busy} onPress={() => progress.submit()} testID="onboarding-continue" accessibilityHint={ready ? undefined : "Says what is still missing"} />
        <Text variant="small" tone="ink3" style={{ textAlign: "center" }} accessibilityLiveRegion="polite">
          {progress.welcomeBack ? (progress.welcomeLine ?? "Welcome back.") : "Private. Only your care team sees this."}
        </Text>
      </View>
    ) : undefined;

  return (
    <Screen key={screenKey} title={question} subtitle={why || undefined} onBack={canGoBack ? progress.back : undefined} back={false} right={exit} footer={dock}>
      {head}
      {swipeGuard}
      {answers[step]}
    </Screen>
  );
}
