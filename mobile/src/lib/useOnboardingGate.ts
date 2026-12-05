import { router } from "expo-router";
import { useEffect, useState } from "react";
import { getOnboardingStatus } from "@/services/onboardingService";

let completedThisSession = false;

/**
 * Sends a patient who has not finished onboarding (consents included) back to it, whenever Home opens.
 * Sign-in routes there once, but a relaunch lands on Home: found on the emulator, a patient who closed the
 * app on the consent step could use the app without consenting. Returns true while it is checking.
 */
export function useOnboardingGate() {
  const [checking, setChecking] = useState(!completedThisSession);
  useEffect(() => {
    if (completedThisSession) return;
    let live = true;
    getOnboardingStatus()
      .then((status) => {
        if (!live) return;
        if (status && !status.completed) router.replace("/onboarding");
        else {
          completedThisSession = true;
          setChecking(false);
        }
      })
      // offline or a server error: Home loads and says so itself; the check runs again next time
      .catch(() => live && setChecking(false));
    return () => {
      live = false;
    };
  }, []);
  return checking;
}

/** A new patient on this phone checks again (called when the session ends). */
export function resetOnboardingGate() {
  completedThisSession = false;
}

/** Called by onboarding when it finishes, so Home does not ask again this session. */
export function markOnboardingComplete() {
  completedThisSession = true;
}
