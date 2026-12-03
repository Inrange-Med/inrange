/**
 * Question 9's two paths and which screen of them is showing: a copy of the web's
 * src/app/onboarding/useBloodTestPath.ts built on the app's useLabBookingFlow (see that file for why).
 * Yes ("upload"): the report is uploaded for review, then "sent". No ("lab"): the care package and the
 * lab booking steps.
 */

import { useState } from "react";
import { useLabBookingFlow } from "@m/features/lab-booking/useLabBookingFlow";

export type Phase = "steps" | "upload" | "sent" | "lab";

export function useBloodTestPath(initial: Phase = "steps") {
  const lab = useLabBookingFlow("onboarding");
  const [phase, setPhase] = useState<Phase>(initial);

  /** Back inside the path: through the lab booking's steps, then to question 9. False on the questions. */
  const stepBack = () => {
    if (phase === "lab" && !lab.isFirstStep && lab.step !== "address") lab.back();
    else if (phase === "upload" || phase === "lab") setPhase("steps");
    else return false;
    return true;
  };

  return {
    phase,
    setPhase,
    lab,
    openPath: (hasRecentReport: boolean) => setPhase(hasRecentReport ? "upload" : "lab"),
    openLab: (chosen: Parameters<typeof lab.chooseCarePackage>[0]) => {
      lab.chooseCarePackage(chosen);
      setPhase("lab");
    },
    stepBack,
  };
}
