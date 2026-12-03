/**
 * Onboarding, step 1 of the home test: the care package that includes lab tests (the web's
 * features/lab-booking/components/CarePackageStep.tsx, same words). The card lists what is included (no
 * consultation length) and how many markers the blood test reads, never the tests by name. Pay first, then
 * book (24 Nov 2026): someone who has not paid ticks any optional test and pays here (the checkout, which
 * comes back to /onboarding?step=report); someone who has paid goes straight on to the address and time.
 */

import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { markerCount, withoutDuration } from "@/lib/format/carePackage";
import { formatRupees } from "@/lib/format/money";
import { errorMessage } from "@/lib/http/apiClient";
import { listCarePackages } from "@/services/carePackageService";
import { getMyEligibility } from "@/services/eligibilityService";
import { listLabPackages } from "@/services/labTestService";
import type { CarePackage } from "@/types/carePackage";
import type { LabPackage } from "@/types/labTest";
import { Button, Card, Choice, Notice, Skeleton, Text, space, useLoad } from "@m/kit";
import { openCheckout } from "@m/features/payments/checkout";
import { WasNow } from "./WasNow";

export function CarePackageStep({
  onChoose,
  autoStart = false,
}: {
  onChoose: (chosen: { care: CarePackage; lab: LabPackage; paid?: boolean }) => void;
  /** on the first arrival: someone who has paid goes straight on to the address, without a tap */
  autoStart?: boolean;
}) {
  const packages = useLoad(listCarePackages);
  // the lab packages, for each card's marker count
  const labPackages = useLoad(listLabPackages);
  // paid for already? then there is only the time left to choose (reloads when the checkout comes back)
  const eligibility = useLoad(getMyEligibility);
  const paid = Boolean(eligibility.data?.labCredit);
  const [addOns, setAddOns] = useState<string[]>([]);
  const [startingCode, setStartingCode] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ code: string; message: string } | null>(null);

  const start = async (care: CarePackage) => {
    if (startingCode) return;
    setStartingCode(care.code);
    setProblem(null);
    try {
      const lab = (labPackages.data ?? (await listLabPackages()))?.find((item) => item.code === care.labPackageCode);
      if (lab && !paid) {
        // pay first: the checkout shows the bill, then returns here to choose the time
        openCheckout({ purpose: "CARE_PACKAGE", referenceId: [care.code, ...addOns].join("+"), returnTo: "/onboarding?step=report", payNow: true });
        return;
      }
      if (lab) onChoose({ care, lab, paid: true });
      else setProblem({ code: care.code, message: "This package cannot be booked right now. Please try again later." });
    } catch (caught) {
      setProblem({ code: care.code, message: errorMessage(caught) });
    } finally {
      setStartingCode(null);
    }
  };

  const withLabTests = (packages.data ?? []).filter((item) => item.includesLabTests && item.labPackageCode);
  const single = withLabTests.length === 1 ? withLabTests[0] : null;
  const autoStarted = useRef(false);
  useEffect(() => {
    // only someone who has paid goes on without a tap, and only on the first arrival
    if (!autoStart || !paid || autoStarted.current || !single || labPackages.loading) return;
    autoStarted.current = true;
    void start(single);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, paid, single, labPackages.loading]);

  if (packages.loading || eligibility.loading) return <Skeleton height={320} />;
  if (packages.error) return <Notice tone="error" title={packages.error} action="Try again" onAction={packages.reload} />;
  if (eligibility.error) return <Notice tone="error" title={eligibility.error} action="Try again" onAction={eligibility.reload} />;
  if (withLabTests.length === 0)
    return <Notice title="Booking a home blood test is not available yet." body="You can book it from your account later." />;

  return (
    <View style={{ gap: space.md }}>
      {withLabTests.map((care) => {
        const markers = markerCount(labPackages.data?.find((item) => item.code === care.labPackageCode)?.testCount);
        const total = care.priceRupees + care.addOns.filter((a) => addOns.includes(a.code)).reduce((n, a) => n + a.priceRupees, 0);
        return (
          <Card key={care.code}>
            <Text variant="cardTitle">{care.name}</Text>
            <WasNow price={care.priceRupees} mrp={care.mrpRupees} showOff />
            {care.description ? <Text variant="body">{withoutDuration(care.description)}</Text> : null}
            {care.includes.map((line) => (
              <Text key={line} variant="small" tone="ink">{withoutDuration(line)}</Text>
            ))}
            {markers ? <Text variant="bodyStrong">{markers}</Text> : null}
            <Text variant="small">Your doctor goes through every result with you.</Text>
            {problem?.code === care.code ? <Notice tone="error" title={problem.message} /> : null}
            {!paid
              ? care.addOns.map((addOn) => (
                  <Choice
                    key={addOn.code}
                    multi
                    selected={addOns.includes(addOn.code)}
                    label={`Add a ${addOn.name.charAt(0).toLowerCase()}${addOn.name.slice(1)}, ${formatRupees(addOn.priceRupees)}`}
                    detail={addOn.description || undefined}
                    onPress={() => setAddOns((now) => (now.includes(addOn.code) ? now.filter((c) => c !== addOn.code) : [...now, addOn.code]))}
                  />
                ))
              : null}
            <Button
              label={paid ? "Choose your collection time" : `Pay ${formatRupees(total)}`}
              busy={startingCode === care.code}
              onPress={() => start(care)}
              testID="care-package-start"
            />
            <Text variant="small" tone="ink3">{paid ? "Paid. Nothing more to pay." : "You choose your collection time right after paying."}</Text>
          </Card>
        );
      })}
    </View>
  );
}
