import { getAccessToken, subscribeToSession } from "@/lib/session/authSession";
/**
 * Razorpay's native checkout (react-native-razorpay) for an order the backend already created: the app's
 * version of src/lib/payments/razorpayCheckout.ts, with the same outcomes (paid, closed with or without a
 * reason) and the same pilot rule (key "rzp_mock": no window opens and the payment is simulated; the API
 * refuses a mock signature once live keys are set). The key and the order come from the order; the secret
 * never reaches the phone.
 *
 * In-flight orders are noted in the Keychain/Keystore (an order id, never anything about health), so a
 * checkout opened again after the app was closed mid-payment asks the server whether that order was paid
 * before offering to pay again. paidOnServer reads GET /api/payments, where a paid order is listed by its id.
 */

import * as SecureStore from "expo-secure-store";
import { isMockPayment, MOCK_RAZORPAY_KEY, usableRazorpayKey } from "@/lib/payments/razorpayCheckout";
import { listPayments } from "@/services/paymentService";
import type { PaymentPurpose, PaymentRecord, RazorpayPaymentResult } from "@/types/payment";

export { isMockPayment, usableRazorpayKey };

export type CheckoutRequest = {
  orderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  description: string;
  customerName: string;
  customerMobile: string;
  themeColour: string;
};

export type CheckoutOutcome =
  | { kind: "paid"; result: RazorpayPaymentResult }
  | { kind: "closed"; failureMessage: string | null };

/** Razorpay's failure reasons arrive as plain words, or as a JSON string holding them (Android). */
function reasonFrom(caught: unknown): { text: string | null; cancelled: boolean } {
  const raw = caught && typeof caught === "object" ? (caught as { description?: unknown; code?: unknown }) : {};
  let text = typeof raw.description === "string" ? raw.description : null;
  if (text && text.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as { error?: { description?: string; reason?: string } };
      text = parsed.error?.description ?? null;
      if (parsed.error?.reason === "payment_cancelled") return { text: null, cancelled: true };
    } catch {
      text = null;
    }
  }
  // Razorpay's SDK codes: 0 network, 1 bad options, 2 cancelled, 3 TLS, 4 incompatible plugin. Only a bank's own
  // reason is shown as Razorpay words it; anything technical gets our sentence (found in review)
  const code = typeof raw.code === "number" ? raw.code : Number(raw.code);
  if (code === 2) return { text: null, cancelled: true };
  if (code === 0 || code === 3 || (text && /network|timed? ?out|connection|internet/i.test(text)))
    return { text: "The payment could not connect. Check your internet connection and try again.", cancelled: false };
  if (code === 1 || code === 4) return { text: "The payment window could not start. Update the app from the store and try again.", cancelled: false };
  const cancelled = !text || /cancel/i.test(text);
  return { text: cancelled ? null : text, cancelled };
}

export async function openNativeCheckout(request: CheckoutRequest): Promise<CheckoutOutcome> {
  const key = usableRazorpayKey(request.keyId);
  if (!key) throw new Error("Online payment is not switched on yet.");
  if (key === MOCK_RAZORPAY_KEY) {
    // pilot: a short beat stands in for the payment window; the API accepts this only in mock mode
    await new Promise((resolve) => setTimeout(resolve, 900));
    return {
      kind: "paid",
      result: { orderId: request.orderId, razorpayPaymentId: `pay_mock_${Math.random().toString(36).slice(2, 14)}`, razorpaySignature: "mock" },
    };
  }
  let RazorpayCheckout: (typeof import("react-native-razorpay"))["default"];
  try {
    RazorpayCheckout = (await import("react-native-razorpay")).default;
  } catch {
    throw new Error("The payment window could not start. Update the app from the store and try again.");
  }
  try {
    const data = await RazorpayCheckout.open({
      key,
      amount: request.amountPaise,
      currency: request.currency,
      order_id: request.orderId,
      name: "inrange",
      description: request.description,
      prefill: {
        name: request.customerName || undefined,
        // Razorpay's format: + and country code; sign-in keeps the 10-digit Indian number
        contact: request.customerMobile ? `+91${request.customerMobile}` : undefined,
      },
      theme: { color: request.themeColour },
      // NPCI retired UPI Collect on 28 Feb 2026; the UPI apps open instead
      config: { display: { hide: [{ method: "upi", flows: ["collect"] }] } },
      retry: { enabled: false },
    });
    return {
      kind: "paid",
      result: {
        orderId: data.razorpay_order_id ?? request.orderId,
        razorpayPaymentId: data.razorpay_payment_id,
        razorpaySignature: data.razorpay_signature ?? "",
      },
    };
  } catch (caught) {
    if (caught instanceof TypeError) throw new Error("The payment window could not start. Update the app from the store and try again.");
    const reason = reasonFrom(caught);
    return { kind: "closed", failureMessage: reason.cancelled ? null : (reason.text ?? "The payment did not go through.") };
  }
}

/** The paid order with this id, from the server's list of paid orders, or null when it is not paid. */
export async function paidOnServer(orderId: string): Promise<PaymentRecord | null> {
  const paid = await listPayments();
  return paid.find((record) => record.id === orderId) ?? null;
}

const PENDING_KEY = "inrange.checkout.pending";
/** A payment window older than this is not waited on any more (Razorpay orders the app made stay open far longer, but a person does not). */
const PENDING_MAX_MS = 6 * 60 * 60 * 1000;

export type PendingCheckout = {
  orderId: string;
  purpose: PaymentPurpose;
  referenceId: string;
  title: string;
  amountPaise: number;
  at: number;
  /** Razorpay's success, saved BEFORE the server verify, so a payment survives the app dying mid-verify */
  result?: RazorpayPaymentResult;
};

/** Adds Razorpay's success to the open pending record (no health data: ids and a signature only). */
export async function notePaidResult(result: RazorpayPaymentResult) {
  try {
    const raw = await SecureStore.getItemAsync(PENDING_KEY);
    if (!raw) return;
    const pending = JSON.parse(raw) as PendingCheckout;
    if (pending.orderId === result.orderId) await notePending({ ...pending, result });
  } catch {
    // the server's webhook still records the payment
  }
}

// a signed-out or deleted account leaves no payment record on the phone
subscribeToSession(() => {
  if (!getAccessToken()) void clearPending();
});

export async function notePending(pending: PendingCheckout) {
  await SecureStore.setItemAsync(PENDING_KEY, JSON.stringify(pending)).catch(() => {});
}

export async function clearPending() {
  await SecureStore.deleteItemAsync(PENDING_KEY).catch(() => {});
}

/** The order a checkout for this purpose and reference had open when the app last closed, if recent. */
export async function readPending(purpose: PaymentPurpose, referenceId: string): Promise<PendingCheckout | null> {
  try {
    const raw = await SecureStore.getItemAsync(PENDING_KEY);
    if (!raw) return null;
    const pending = JSON.parse(raw) as PendingCheckout;
    const fresh = typeof pending.at === "number" && Date.now() - pending.at < PENDING_MAX_MS;
    if (!fresh) {
      await clearPending();
      return null;
    }
    return pending.purpose === purpose && pending.referenceId === referenceId && typeof pending.orderId === "string" ? pending : null;
  } catch {
    return null;
  }
}
