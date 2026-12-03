/**
 * The way into the one checkout (src/app/(app)/checkout.tsx), the app's checkoutHref
 * (src/lib/payments/checkoutHref.ts): purpose, referenceId, where to go once paid, and `pay=now` when the
 * screen before already showed the bill. Also the way out of it: Continue goes to returnTo, which may
 * only ever be a path inside the app.
 */

import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { appPathFor } from "@m/lib/links";
import type { PaymentPurpose } from "@/types/payment";

export function openCheckout({
  purpose,
  referenceId,
  returnTo,
  payNow = false,
}: {
  purpose: PaymentPurpose;
  referenceId: string | number;
  /** an app path ("/", "/lab-tests/LB-12", "/onboarding?step=report") */
  returnTo: string;
  payNow?: boolean;
}) {
  router.push({
    pathname: "/checkout",
    params: { purpose, referenceId: String(referenceId), returnTo, ...(payNow ? { pay: "now" } : {}) },
  });
}

/** Only an in-app path, so a crafted link cannot send someone anywhere else after paying. Web paths are mapped. */
export function safeReturnPath(value: string | undefined | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  if (value.startsWith("/patient-dashboard") || value === "/onboarding" || value.startsWith("/onboarding?")) return appPathFor(value);
  return value;
}

/** Home as the only screen underneath: after a payment or a finished flow, Back never returns to it. */
export function goHome() {
  if (router.canDismiss()) router.dismissAll();
  router.replace("/");
}

/** Goes to `path` after a finished flow: Home resets the stack; anything else pops back to it, or replaces this screen. */
export function goOnTo(path: string) {
  if (path === "/") goHome();
  else router.dismissTo(path);
}

/** Razorpay payment pages (a plan sales sent as a link) open in the in-app browser, never inside our checkout. */
const PAYMENT_LINK = /^https:\/\/([a-z0-9-]+\.)*(razorpay\.com|rzp\.io)(\/|$)/i;

export const isPaymentLink = (url: string | null | undefined): url is string => !!url && PAYMENT_LINK.test(url.trim());

/**
 * Opens a next step's `payUrl` (a Razorpay payment link) in the system's in-app browser. Resolves when the
 * patient closes it; the payment itself is confirmed by Razorpay's webhook, so the caller reloads its data.
 */
export async function openPaymentLink(payUrl: string): Promise<void> {
  if (!isPaymentLink(payUrl)) throw new Error("This payment link is not one of ours. Ask your care team for a new one.");
  await WebBrowser.openBrowserAsync(payUrl.trim(), {
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    dismissButtonStyle: "close",
  });
}
