/*
  Home (web: src/app/patient-dashboard/page.tsx, components/home/HomeView.tsx and NextStepCard.tsx): a
  greeting, ONE card with the next step (GET /api/patient/next-step) and at most one button, then the
  three rows the web shows: Prescriptions, Lab reports, Payments. It reloads when the app comes back to
  the front, so a step done elsewhere (paid, the call ended, the prescription sent) moves the card on.
*/

import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { getNextStep } from "@/services/patientHomeService";
import type { NextStep } from "@/types/patientHome";
import { Button, Card, Notice, Row, Screen, Skeleton, Text, space, useLoad, useOneTap, Bill } from "@m/kit";
import { rupees, wordsFor } from "@m/features/home/nextStepWords";
import { appPathFor, isOutsideLink } from "@m/lib/links";
import { useSession } from "@m/lib/useSession";
import { useOnboardingGate } from "@m/lib/useOnboardingGate";

const ROWS = [
  { href: "/prescriptions", label: "Prescriptions" },
  { href: "/reports", label: "Lab reports" },
  { href: "/payments", label: "Payments" },
] as const;

export default function Home() {
  const { user } = useSession();
  // a patient who has not finished onboarding (consents included) goes back to it
  const checkingOnboarding = useOnboardingGate();
  const step = useLoad(getNextStep);
  const { reload } = step;

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") reload();
    });
    return () => sub.remove();
  }, [reload]);

  const firstName = (user?.fullName ?? "").trim().split(/\s+/)[0];

  return (
    <Screen back={false} title={firstName ? `Hi ${firstName}` : "Hello"} onRefresh={reload} testID="home">
      {checkingOnboarding ? (
        <Skeleton height={220} />
      ) : step.error && !step.data ? (
        <Notice tone="error" title="Your next step did not load" body={step.error} action="Try again" onAction={reload} />
      ) : step.data ? (
        <NextStepCard step={step.data} onBack={reload} />
      ) : (
        <Skeleton height={220} />
      )}
      <Card style={styles.rows} accessibilityRole="list" accessibilityLabel="Your records">
        {ROWS.map((row, i) => (
          <Row key={row.href} title={row.label} onPress={() => router.push(row.href)} last={i === ROWS.length - 1} />
        ))}
      </Card>
    </Screen>
  );
}

function NextStepCard({ step, onBack }: { step: NextStep; onBack: () => void }) {
  const w = wordsFor(step);
  const [opening, setOpening] = useState(false);

  const go = useOneTap(async (href: string) => {
    if (isOutsideLink(href)) {
      // a plan sold on a payment link: Razorpay's own page, in the in-app browser; the card reloads after
      setOpening(true);
      try {
        await WebBrowser.openBrowserAsync(href);
      } finally {
        setOpening(false);
        onBack();
      }
      return;
    }
    router.push(appPathFor(href));
  });

  return (
    <Card testID={`next-step-${step.stage}`}>
      <Text variant="cardTitle" accessibilityRole="header">{w.title}</Text>
      {w.text ? <Text variant="body">{w.text}</Text> : null}
      {w.bill ? (
        <Bill
          lines={w.bill.lines.map((line) => ({
            key: line.key,
            label: line.quantity && line.quantity > 1 ? `${line.label} x ${line.quantity}` : line.label,
            note: line.mrpPaise && line.mrpPaise > line.amountPaise ? `MRP ${rupees(line.mrpPaise)}` : undefined,
            amount: rupees(line.amountPaise),
          }))}
          total={{ label: "To pay", amount: rupees(w.bill.totalPaise) }}
        />
      ) : null}
      {w.action ? (
        <View style={styles.action}>
          <Button label={w.action.label} busy={opening} onPress={() => go(w.action!.href)} testID="next-step-action" />
        </View>
      ) : null}
      {w.quiet ? <Button kind="quiet" full={false} label={w.quiet.label} onPress={() => go(w.quiet!.href)} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  rows: { paddingVertical: space.xs, gap: 0 },
  action: { marginTop: space.sm },
});
