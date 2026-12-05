/**
 * The one checkout every payment uses (the web's /patient-dashboard/checkout: CheckoutFlow, OrderReview,
 * PaymentReceived, CheckoutMessage), driven by its route params:
 *   /checkout?purpose=PLAN|LAB_BOOKING|CARE_PACKAGE|CONSULTATION_FEE|MEDICINE_ORDER&referenceId=<id>&returnTo=<app path>[&pay=now]
 *
 * 1. Asks the backend for the order (POST /api/payments/orders: it prices everything and reuses an open
 *    order for the same thing, so one checkout is one order) and shows the itemised bill.
 * 2. Opens Razorpay's native checkout with that order (pay=now: once, on arrival).
 * 3. Paid: the backend verifies the signature and that Razorpay captured the amount (POST /api/payments/verify),
 *    then the receipt, then Continue goes to returnTo. Closed: a calm line. Failed: Razorpay's reason.
 *    Paid but not confirmed yet: the button retries the confirmation only, never a second payment.
 * The Pay button stays busy until the server has answered. If Razorpay never answers (the app was sent to
 * the background and came back, or was closed mid-payment), the server is asked whether the order was paid.
 * `payUrl` (a Razorpay payment link from Home's next step) opens in the in-app browser instead.
 */

import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, View } from "react-native";
import "@m/lib/memorySessionStorage";
import { takePendingConsultationReason } from "@/lib/consultations/pendingConsultationReason";
import { formatRupees } from "@/lib/format/money";
import { ApiError, errorMessage } from "@/lib/http/apiClient";
import { getSessionUser } from "@/lib/session/authSession";
import { createPaymentOrder, verifyPayment } from "@/services/paymentService";
import { PAYMENT_PURPOSES, type PaymentOrder, type PaymentPurpose, type RazorpayPaymentResult } from "@/types/payment";
import { Button, Card, Empty, Facts, Notice, Screen, Skeleton, Text, color, space } from "@m/kit";
import { Bill } from "@m/kit/Bill";
import { goHome, goOnTo, isPaymentLink, openPaymentLink, safeReturnPath } from "@m/features/payments/checkout";
import { notePaidResult, clearPending, isMockPayment, notePending, openNativeCheckout, paidOnServer, readPending, usableRazorpayKey } from "@m/features/payments/razorpayNative";

/** The page's own words per purpose; what is bought and its price always come from the order. */
const PURPOSE_WORDS: Record<PaymentPurpose, { title: string; sub: string | null; paid: string }> = {
  PLAN: {
    title: "Pay for your plan",
    sub: null,
    paid: "Your plan is active. Your care team will be in touch about your next review.",
  },
  LAB_BOOKING: {
    title: "Pay for your home test",
    sub: "Your collection time is held while you pay.",
    paid: "Your home collection is confirmed. The lab's collector comes at the time you chose.",
  },
  CARE_PACKAGE: {
    title: "Pay for your blood tests and consultation",
    sub: "You choose your collection time next.",
    paid: "Paid. Now choose a time for your home blood test.",
  },
  CONSULTATION_FEE: {
    title: "Pay for your consultation",
    sub: "Your consultation time is held while you pay.",
    paid: "Your consultation is booked. You can join from Appointments 10 minutes before it starts.",
  },
  MEDICINE_ORDER: {
    title: "Pay for your medicines",
    sub: null,
    paid: "Your order is with our pharmacy. Care shows the delivery as it moves.",
  },
};

type PaidOrder = { title: string; amountPaise: number; paymentReference: string };
type Notice_ = { tone: "calm" | "error" | "info"; text: string } | null;
type OrderState = { status: "loading" } | { status: "ready"; order: PaymentOrder } | { status: "missing" } | { status: "error"; message: string };

const asPurpose = (value: string | undefined) => PAYMENT_PURPOSES.find((purpose) => purpose === value) ?? null;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** A confirmation worth asking again by itself: Razorpay has not captured yet (409), or the network or provider blinked. */
const worthRetrying = (caught: unknown) => caught instanceof ApiError && [0, 409, 502, 503, 504].includes(caught.status);

export default function Checkout() {
  const params = useLocalSearchParams<{ purpose?: string; referenceId?: string; returnTo?: string; pay?: string; payUrl?: string }>();
  const purpose = asPurpose(params.purpose);
  const referenceId = params.referenceId ?? "";
  const returnTo = safeReturnPath(params.returnTo);
  const payUrl = isPaymentLink(params.payUrl) ? params.payUrl : null;
  if (payUrl) return <PaymentLinkCheckout payUrl={payUrl} purpose={purpose} returnTo={returnTo} />;
  return <OrderCheckout purpose={purpose} referenceId={referenceId} returnTo={returnTo} autoPay={params.pay === "now"} />;
}

function OrderCheckout({ purpose, referenceId, returnTo, autoPay }: { purpose: PaymentPurpose | null; referenceId: string; returnTo: string; autoPay: boolean }) {
  const isComplete = purpose !== null && referenceId !== "";
  const words = purpose ? PURPOSE_WORDS[purpose] : PURPOSE_WORDS.PLAN;
  const [state, setState] = useState<OrderState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [busyLabel, setBusyLabelState] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice_>(null);
  const [unconfirmed, setUnconfirmed] = useState<RazorpayPaymentResult | null>(null);
  const [paid, setPaidState] = useState<PaidOrder | null>(null);
  const windowOpen = useRef(false);
  const [stalled, setStalled] = useState(false);
  // refs for the async paths (Razorpay, AppState) that outlive a render
  const busyRef = useRef<string | null>(null);
  const paidRef = useRef(false);
  const reasonRef = useRef<string | undefined | null>(null);
  const autoPaid = useRef(false);

  const setBusyLabel = (label: string | null) => {
    busyRef.current = label;
    setBusyLabelState(label);
  };
  const setPaid = (receipt: PaidOrder) => {
    paidRef.current = true;
    setPaidState(receipt);
    setNotice(null);
    setStalled(false);
    setUnconfirmed(null);
    setBusyLabel(null);
    void clearPending();
  };

  // the order, once per checkout (a write: never reloaded on focus, so it can never make a second order)
  useEffect(() => {
    if (!isComplete || !purpose) return;
    let live = true;
    setState({ status: "loading" });
    (async () => {
      try {
        // the app was closed mid-payment last time: the server says whether that order was paid
        const pending = await readPending(purpose, referenceId);
        // Razorpay said paid last time but the app closed before the server confirmed: confirm it now
        let stillUnconfirmed: RazorpayPaymentResult | null = null;
        if (pending?.result) {
          const verdict = await verifyPayment(pending.result).then(
            () => "paid" as const,
            (caught: unknown) => (worthRetrying(caught) ? ("retry" as const) : ("refused" as const)),
          );
          if (!live) return;
          if (verdict === "paid") {
            setPaid({ title: pending.title, amountPaise: pending.amountPaise, paymentReference: pending.result.razorpayPaymentId });
            setState({ status: "missing" });
            return;
          }
          // offline, or Razorpay has not captured it yet: keep the proof and offer only "Confirm payment",
          // never a second payment (found in review: this used to fall through to a fresh Pay button)
          if (verdict === "retry") stillUnconfirmed = pending.result;
        }
        if (pending && !stillUnconfirmed) {
          const record = await paidOnServer(pending.orderId).catch(() => null);
          if (!live) return;
          if (record) {
            setPaid({ title: pending.title, amountPaise: pending.amountPaise, paymentReference: record.invoiceNumber || pending.orderId });
            setState({ status: "missing" });
            return;
          }
        }
        if (reasonRef.current === null) reasonRef.current = purpose === "CONSULTATION_FEE" ? takePendingConsultationReason(referenceId) : undefined;
        const order = await createPaymentOrder(purpose, referenceId, reasonRef.current ?? undefined);
        if (!live) return;
        setState({ status: "ready", order });
        if (stillUnconfirmed) {
          setUnconfirmed(stillUnconfirmed);
          setNotice({ tone: "error", text: "Your last payment went through but is not confirmed yet. Tap Confirm payment. You will not be charged again." });
        }
      } catch (caught) {
        if (!live) return;
        if (caught instanceof ApiError && caught.isMissingEndpoint) setState({ status: "missing" });
        else setState({ status: "error", message: errorMessage(caught, "The payment could not be prepared. Please try again.") });
      }
    })();
    return () => {
      live = false;
    };
    // setPaid is deliberately left out: it changes every render, and re-running this effect would create a
    // second payment order. The order must be made once per checkout (attempt bumps it on purpose).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isComplete, purpose, referenceId, attempt]);

  const order = state.status === "ready" ? state.order : null;
  const paymentReady = order ? usableRazorpayKey(order.razorpayKeyId) !== null : false;

  const confirm = async (current: PaymentOrder, result: RazorpayPaymentResult) => {
    // saved first: if the app dies during the verify below, the next open confirms this payment
    await notePaidResult(result);
    setBusyLabel("Confirming payment");
    setNotice({ tone: "info", text: "Payment received. We are confirming it with Razorpay." });
    let lastError: unknown = null;
    for (let tries = 0; tries < 3; tries++) {
      try {
        await verifyPayment(result);
        setPaid({ title: current.title, amountPaise: current.amountPaise, paymentReference: result.razorpayPaymentId });
        return;
      } catch (caught) {
        lastError = caught;
        if (!worthRetrying(caught) || tries === 2) break;
        await wait(2500);
      }
    }
    setUnconfirmed(result);
    setNotice({ tone: "error", text: errorMessage(lastError, "Your payment could not be confirmed yet. Please try again.") });
    setBusyLabel(null);
  };

  /** Asks the server whether this order is paid (and shows the receipt when it is); "unknown" when the server could not be asked. */
  const askServer = async (current: PaymentOrder): Promise<"paid" | "unpaid" | "unknown"> => {
    try {
      const record = await paidOnServer(current.orderId);
      if (!record) return "unpaid";
      setPaid({ title: current.title, amountPaise: current.amountPaise, paymentReference: record.invoiceNumber || current.orderId });
      return "paid";
    } catch {
      return "unknown";
    }
  };
  const checkServer = async (current: PaymentOrder) => (await askServer(current)) === "paid";

  const pay = async (current: PaymentOrder) => {
    // one Razorpay window at a time, even after "Check payment" (the first window may still answer)
    if (busyRef.current !== null || paidRef.current || windowOpen.current) return;
    if (unconfirmed) return confirm(current, unconfirmed);
    setBusyLabel("Paying");
    setNotice(null);
    setStalled(false);
    const user = getSessionUser();
    await notePending({ orderId: current.orderId, purpose: purpose!, referenceId, title: current.title, amountPaise: current.amountPaise, at: Date.now() });
    windowOpen.current = true;
    try {
      const outcome = await openNativeCheckout({
        orderId: current.orderId,
        amountPaise: current.amountPaise,
        currency: current.currency,
        keyId: current.razorpayKeyId,
        description: current.title,
        customerName: user?.fullName ?? "",
        customerMobile: user?.mobile ?? "",
        themeColour: color.green,
      }).finally(() => {
        windowOpen.current = false;
      });
      // a success always counts, even after a "Check payment" tap; anything else is too late once paid
      if (outcome.kind === "paid") return confirm(current, outcome.result);
      if (paidRef.current) return;
      // Razorpay said closed or failed, but a payment can still have gone through (a UPI app may capture a few
      // seconds later): ask the server a few times before offering Pay again
      setBusyLabel("Checking payment");
      let answer: "paid" | "unpaid" | "unknown" = "unpaid";
      for (let tries = 0; tries < 3; tries++) {
        answer = await askServer(current);
        if (answer !== "unpaid" || paidRef.current) break;
        if (tries < 2) await wait(2500);
      }
      if (answer === "paid" || paidRef.current) return;
      if (answer === "unknown") {
        // the server could not be asked: keep the record and wait for "Check payment", never a blind second Pay
        setStalled(true);
        setBusyLabel("Waiting for payment");
        return;
      }
      await clearPending();
      setNotice(outcome.failureMessage ? { tone: "error", text: outcome.failureMessage } : { tone: "calm", text: "Payment not completed. You can pay when you are ready." });
    } catch (caught) {
      if (paidRef.current) return;
      await clearPending();
      setNotice({ tone: "error", text: errorMessage(caught) });
    }
    setStalled(false);
    setBusyLabel(null);
  };

  // back from a UPI app or the background while Razorpay has not answered: the server may already know
  useEffect(() => {
    if (!order) return;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next !== "active" || busyRef.current !== "Paying") return;
      setTimeout(async () => {
        if (busyRef.current !== "Paying") return;
        if (!(await checkServer(order)) && busyRef.current === "Paying") setStalled(true);
      }, 1500);
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order]);

  // a payment window that never answers, even without a trip to the background: offer "Check payment" after 90 s
  useEffect(() => {
    if (busyLabel !== "Paying") return;
    const timer = setTimeout(() => {
      if (busyRef.current === "Paying") setStalled(true);
    }, 90_000);
    return () => clearTimeout(timer);
  }, [busyLabel]);

  /** "Check payment" when the payment window seems gone: the server answers; only then can Pay be pressed again. */
  const checkStalled = async () => {
    if (!order) return;
    setBusyLabel("Checking payment");
    const answer = await askServer(order);
    if (answer === "paid") return;
    if (answer === "unknown") {
      setNotice({ tone: "error", text: "inrange could not check your payment. Check your connection and tap Check payment again." });
      setBusyLabel("Waiting for payment");
      return;
    }
    // asked and not paid: the window is gone, so a new payment may start
    windowOpen.current = false;
    await clearPending();
    setStalled(false);
    setNotice({ tone: "calm", text: "We have no payment for this yet. You can pay when you are ready." });
    setBusyLabel(null);
  };

  // pay=now: the screen before already showed the bill, so Razorpay opens once on arrival (after the push animation)
  useEffect(() => {
    if (!autoPay || !order || !paymentReady || autoPaid.current || paidRef.current) return;
    autoPaid.current = true;
    const timer = setTimeout(() => void pay(order), 450);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPay, order, paymentReady]);

  // once paid there is nothing to go back to: Android's back goes on to returnTo; while paying it waits
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (paidRef.current) {
          goOnTo(returnTo);
          return true;
        }
        return busyRef.current !== null;
      });
      return () => sub.remove();
    }, [returnTo]),
  );

  const leave = () => (router.canGoBack() ? router.back() : goHome());

  if (!isComplete)
    return (
      <Screen title="Checkout">
        <Empty title="This payment link is incomplete." body="Go back and start the payment again." action="Go back" onAction={leave} />
      </Screen>
    );

  if (paid)
    return (
      <Screen back={false} title="Payment received" footer={<Button label="Continue" onPress={() => goOnTo(returnTo)} testID="checkout-continue" />}>
        {/* nothing to go back to once paid: no iOS edge swipe either (Android's back goes on to returnTo) */}
        <Stack.Screen options={{ gestureEnabled: false }} />
        <Card>
          <Text variant="bodyStrong" accessibilityLiveRegion="polite">{words.paid}</Text>
          <Facts
            items={[
              { label: "Paid for", value: paid.title },
              { label: "Amount", value: formatRupees(paid.amountPaise / 100) },
              { label: "Payment reference", value: paid.paymentReference },
            ]}
          />
        </Card>
      </Screen>
    );

  const total = order ? formatRupees(order.amountPaise / 100) : "";
  const idleLabel = unconfirmed ? "Confirm payment" : notice?.tone === "error" ? `Try again, pay ${total}` : `Pay ${total}`;

  return (
    <Screen
      title={words.title}
      subtitle={words.sub ?? undefined}
      back={busyLabel === null}
      footer={
        order ? (
          <View style={{ gap: space.sm }}>
            <Button
              label={busyLabel ?? (paymentReady ? idleLabel : "Payment not available yet")}
              busy={busyLabel !== null}
              disabled={!paymentReady}
              onPress={() => pay(order)}
              testID="checkout-pay"
            />
            <Text variant="small" tone="ink3" style={{ textAlign: "center" }}>
              Pay by UPI, card, net banking or wallet. Payments are processed securely by Razorpay.
            </Text>
          </View>
        ) : undefined
      }
    >
      {/* an iOS edge swipe must not leave a payment in flight either (Android's back is held above) */}
      <Stack.Screen options={{ gestureEnabled: busyLabel === null }} />
      {state.status === "loading" ? <Skeleton height={260} /> : null}
      {state.status === "error" ? <Notice tone="error" title={state.message} action="Try again" onAction={() => setAttempt((n) => n + 1)} /> : null}
      {state.status === "missing" ? <Empty title="Online payment is not available yet." body="Nothing has been charged." action="Go back" onAction={leave} /> : null}
      {order ? (
        <Card>
          <Text variant="cardTitle">{order.title}</Text>
          <Bill
            lines={order.lineItems.map((item, index) => ({
              key: `${index}-${item.label}`,
              label: item.label,
              amount: item.amountPaise < 0 ? `−${formatRupees(-item.amountPaise / 100)}` : formatRupees(item.amountPaise / 100),
            }))}
            total={{ label: "To pay now", amount: total }}
          />
        </Card>
      ) : null}
      {order && isMockPayment(order.razorpayKeyId) ? <Notice title="Pilot test payment. Nothing is charged." /> : null}
      {order && !paymentReady ? <Notice title="Online payment is not switched on yet. Nothing has been charged." /> : null}
      {notice ? <Notice tone={notice.tone === "error" ? "error" : "info"} title={notice.text} /> : null}
      {stalled ? (
        <Notice
          title="Did the payment window close?"
          body="Check whether your payment went through before paying again."
          action="Check payment"
          onAction={checkStalled}
        />
      ) : null}
    </Screen>
  );
}

/** A Razorpay payment link (a plan sales sent): it opens on Razorpay's own page, and Razorpay's webhook confirms it. */
function PaymentLinkCheckout({ payUrl, purpose, returnTo }: { payUrl: string; purpose: PaymentPurpose | null; returnTo: string }) {
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const words = PURPOSE_WORDS[purpose ?? "PLAN"];

  const open = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await openPaymentLink(payUrl);
      setOpened(true);
    } catch (caught) {
      setError(errorMessage(caught, "The payment page could not open. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      title={words.title}
      footer={
        opened ? (
          <View style={{ gap: space.sm }}>
            <Button label="Continue" onPress={() => goOnTo(returnTo)} />
            <Button kind="ghost" label="Open the payment page again" busy={busy} onPress={open} />
          </View>
        ) : (
          <Button label="Open the payment page" busy={busy} onPress={open} testID="checkout-pay-link" />
        )
      }
    >
      <Card>
        <Text variant="body">Your care team sent this payment as a Razorpay page. It opens here, and you come back to the app when it is done.</Text>
        <Text variant="small" tone="ink3">Pay by UPI, card, net banking or wallet. Payments are processed securely by Razorpay.</Text>
      </Card>
      {opened ? <Notice title="Paid? Home shows it within a minute." body="If it does not, message your care team with the payment reference from Razorpay's receipt." /> : null}
      {error ? <Notice tone="error" title={error} /> : null}
    </Screen>
  );
}
