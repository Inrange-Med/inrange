/**
 * Book a home test, step 1: which test (the web's features/lab-booking/components/LabPackageStep.tsx).
 * A tap chooses and moves on. Packages come from Redcliffe through the backend; one a paid lab plan covers
 * is listed first.
 */

import { router } from "expo-router";
import { View } from "react-native";
import { formatRupees } from "@/lib/format/money";
import { packageFacts, packageName } from "@/lib/format/labPackage";
import { listLabPackages } from "@/services/labTestService";
import type { LabPackage } from "@/types/labTest";
import { Button, Card, Empty, Notice, Row, Skeleton, Text, space, useLoad } from "@m/kit";

export function LabPackageStep({ chosenCode, onChoose }: { chosenCode: string | null; onChoose: (chosen: LabPackage) => void }) {
  const packages = useLoad(listLabPackages);

  if (packages.loading) return <Skeleton height={240} />;
  if (packages.error) return <Notice tone="error" title={packages.error} action="Try again" onAction={packages.reload} />;
  if (packages.data === null) return <Empty title="Booking home blood tests is not available yet." />;

  const ordered = [...packages.data].sort((a, b) => Number(b.coveredByPlan) - Number(a.coveredByPlan));
  // the cart's pattern: the struck earlier price above the price (one discount style across the app, design review)
  const priceOf = (item: LabPackage) =>
    item.coveredByPlan ? "Covered" : item.listPrice > item.price ? { now: formatRupees(item.price), was: formatRupees(item.listPrice) } : formatRupees(item.price);

  return (
    <View style={{ gap: space.md }}>
      <Text variant="body">Someone from our partner lab comes to your home to take a blood sample.</Text>
      {ordered.length === 0 ? (
        <Empty title="No tests can be booked right now." body="Please try again later." action="Try again" onAction={packages.reload} />
      ) : (
        <Card style={{ paddingVertical: space.xs }}>
          {ordered.map((item, index) => (
            <Row
              key={item.code}
              title={`${packageName(item.name)}${item.code === chosenCode ? " (chosen)" : ""}`}
              detail={[...packageFacts(item), ...(item.coveredByPlan ? ["Covered by your plan"] : [])].join(". ")}
              value={priceOf(item)}
              last={index === ordered.length - 1}
              onPress={() => onChoose(item)}
            />
          ))}
        </Card>
      )}
      <Button kind="quiet" full={false} label="Not sure which one: ask your care team" onPress={() => router.push("/messages")} />
    </View>
  );
}
