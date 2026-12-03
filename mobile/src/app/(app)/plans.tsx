import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { shortDate } from "@/lib/format/dateTime";
import { formatRupees } from "@/lib/format/money";
import { nullWhenMissing } from "@/lib/http/apiClient";
import { getSessionUser } from "@/lib/session/authSession";
import { listPayments } from "@/services/paymentService";
import { getRecommendedPlan, getSubscriptionStatus, listPlans } from "@/services/subscriptionService";
import type { RecommendedPlan, SubscriptionPlan } from "@/types/subscription";
import { Button, Card, Chip, Facts, Notice, Row, Screen, Skeleton, Text, color, space, useLoad } from "@m/kit";
import { Bill } from "@m/kit/Bill";
import { openCheckout } from "@m/features/payments/checkout";

const monthsWord = (months: number) => (months === 1 ? "month" : "months");

/** Same calls as the web's PlansView: the plans, this patient's status (a missing endpoint reads as none) and the recommended plan. */
async function loadPlansAndStatus() {
  const userId = getSessionUser()?.userId ?? null;
  const [plans, status, recommended] = await Promise.all([
    listPlans(),
    userId === null ? null : nullWhenMissing(() => getSubscriptionStatus(userId)),
    // a recommendation that fails to load must not stop the patient choosing a plan
    getRecommendedPlan().catch(() => null),
  ]);
  return { plans, status, recommended };
}

/** Choosing a plan (web: PlanChooser): lengths as chips, the chosen plan's perks and price, then Subscribe. */
function PlanChooser({ plans, recommended, chosenId, onChoose }: { plans: SubscriptionPlan[]; recommended: RecommendedPlan | null; chosenId: string; onChoose: (id: string) => void }) {
  const recommendedPlan = recommended ? (plans.find((p) => p.id === recommended.planId) ?? null) : null;
  const plan = plans.find((p) => String(p.id) === chosenId) ?? plans[0];
  const perMonth = plan.priceRupees && plan.durationMonths > 1 ? `About ${formatRupees(plan.priceRupees / plan.durationMonths)} a month` : null;
  return (
    <Card>
      <Text variant="cardTitle" accessibilityRole="header">Choose your subscription plan</Text>
      {recommended && recommendedPlan ? (
        <View style={styles.recommended}>
          <Text variant="bodyStrong">
            {recommended.doctorName ? `${recommended.doctorName} recommends ${recommendedPlan.name}` : `Your plan: ${recommendedPlan.name}, as agreed on your call`}
          </Text>
          {recommended.note ? <Text variant="body">{recommended.note}</Text> : null}
        </View>
      ) : null}
      <Text variant="body">Select a plan for full doctor consultations.</Text>
      {plans.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityLabel="Plan length">
          {plans.map((option) => (
            <Chip
              key={option.id}
              label={String(option.durationMonths)}
              sub={monthsWord(option.durationMonths)}
              selected={String(option.id) === String(plan.id)}
              onPress={() => onChoose(String(option.id))}
            />
          ))}
        </ScrollView>
      ) : null}
      <View accessibilityLiveRegion="polite" style={styles.group}>
        <Text variant="section">{plan.name}</Text>
        {plan.id === recommendedPlan?.id ? <Text variant="small" tone="ink3">Recommended by your doctor</Text> : null}
      </View>
      {plan.perks.length > 0 ? (
        <View style={styles.group}>
          {plan.perks.map((perk, i) => (
            <Text key={`${plan.id}-${i}`} variant="body">{`✓  ${perk}`}</Text>
          ))}
        </View>
      ) : (
        <Text variant="small" tone="ink3">No benefits listed for this plan.</Text>
      )}
      <Bill
        lines={
          plan.mrpRupees && plan.priceRupees && plan.mrpRupees > plan.priceRupees
            ? [
                { key: "mrp", label: "MRP", amount: formatRupees(plan.mrpRupees) },
                { key: "off", label: "You save", amount: formatRupees(plan.mrpRupees - plan.priceRupees) },
              ]
            : []
        }
        total={{ label: "Plan price", amount: plan.priceRupees != null ? formatRupees(plan.priceRupees) : "Free" }}
      />
      {perMonth ? <Text variant="small" tone="ink3">{perMonth}</Text> : null}
    </Card>
  );
}

/**
 * Plan and payments (web: patient-dashboard/plans PlansView, CurrentPlan, PlanChooser, InvoiceList): the
 * plan the patient has, or the chooser that sends the chosen plan to checkout (the backend starts the plan
 * only once the payment is confirmed); the invoices underneath.
 */
export default function Plans() {
  const planState = useLoad(loadPlansAndStatus);
  const payments = useLoad(() => nullWhenMissing(listPayments));
  const [chosen, setChosen] = useState<string | null>(null);

  const data = planState.data;
  const choosing = Boolean(data && !data.status?.hasActivePlan && data.plans.length > 0);
  const recommendedPlan = data?.recommended ? data.plans.find((p) => p.id === data.recommended!.planId) : undefined;
  const chosenId = chosen ?? String((recommendedPlan ?? data?.plans[0])?.id ?? "");
  const plan = data?.plans.find((p) => String(p.id) === chosenId) ?? data?.plans[0];

  const refresh = () => Promise.all([planState.reload(), payments.reload()]);

  return (
    <Screen
      title="Plan and payments"
      onRefresh={refresh}
      footer={
        choosing && plan ? (
          <View style={styles.group}>
            <Button
              label={plan.isActive ? "Subscribe now" : "Unavailable"}
              disabled={!plan.isActive}
              onPress={() => openCheckout({ purpose: "PLAN", referenceId: plan.id, returnTo: "/" })}
            />
            <Text variant="small" tone="ink3" style={styles.center}>
              {plan.isActive ? "You see the itemised price before you pay." : "This plan is currently unavailable"}
            </Text>
          </View>
        ) : undefined
      }
    >
      {planState.error && !data ? (
        <Notice tone="error" title="Your plan did not load." body={planState.error} action="Try again" onAction={planState.reload} />
      ) : !data ? (
        <Skeleton height={320} />
      ) : data.status?.hasActivePlan ? (
        <Card>
          <Text variant="cardTitle" accessibilityRole="header">Your plan</Text>
          {(() => {
            const current = data.plans.find((p) => p.id === data.status!.planId) ?? null;
            return (
              <Facts
                items={[
                  { label: "Programme", value: current ? current.name : "Active" },
                  ...(current?.priceRupees != null ? [{ label: "Price", value: formatRupees(current.priceRupees) }] : []),
                ]}
              />
            );
          })()}
        </Card>
      ) : data.plans.length === 0 ? (
        <Card>
          <Text variant="cardTitle" accessibilityRole="header">Choose your subscription plan</Text>
          <Text variant="body">No plans are available right now.</Text>
        </Card>
      ) : (
        <PlanChooser plans={data.plans} recommended={data.recommended} chosenId={chosenId} onChoose={setChosen} />
      )}

      {payments.error ? (
        <Notice tone="error" title="Your invoices did not load." body={payments.error} action="Try again" onAction={payments.reload} />
      ) : payments.loading ? (
        <Skeleton height={120} />
      ) : (
        <Card style={styles.invoices}>
          <Text variant="cardTitle" accessibilityRole="header" style={styles.invoicesHead}>Invoices</Text>
          {payments.data === null ? (
            <Text variant="body">Invoices are not available yet.</Text>
          ) : payments.data.length === 0 ? (
            <Text variant="body">No payments yet.</Text>
          ) : (
            payments.data.map((p, i) => (
              <Row
                key={p.id}
                title={p.title}
                detail={[p.paidAt && shortDate(p.paidAt), p.invoiceNumber].filter(Boolean).join(", ") || undefined}
                value={formatRupees(p.amountPaise / 100)}
                last={i === payments.data!.length - 1}
              />
            ))
          )}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  recommended: { gap: space.xs, padding: space.lg, borderRadius: 14, backgroundColor: color.bg },
  chips: { gap: space.sm, paddingVertical: 2 },
  group: { gap: space.xs },
  center: { textAlign: "center" },
  invoices: { paddingVertical: space.md },
  invoicesHead: { paddingTop: space.sm },
});
