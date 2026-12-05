/**
 * Whatever one patient left in memory goes when the session ends, so the next patient on this phone starts
 * clean (found in review): the onboarding check, the in-memory handoffs (the consultation reason) and an
 * open payment record.
 */
import "@m/lib/memorySessionStorage";
import { getAccessToken, subscribeToSession } from "@/lib/session/authSession";
import { clearPending } from "@m/features/payments/razorpayNative";
import { resetOnboardingGate } from "@m/lib/useOnboardingGate";

let installed = false;

export function installSignOutReset() {
  if (installed) return;
  installed = true;
  subscribeToSession(() => {
    if (getAccessToken()) return;
    resetOnboardingGate();
    globalThis.sessionStorage?.clear();
    void clearPending();
  });
}
