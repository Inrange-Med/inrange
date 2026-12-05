/**
 * Book a home test: check and pay (the web's features/lab-booking/components/ReviewAndPayStep.tsx, same
 * words). Every choice with Change, then the price. "Continue to payment" holds the time with the lab for
 * 30 minutes (POST /api/labs/bookings) and goes to the checkout, which shows the backend's price before
 * anything is charged. Coming back while the hold lasts shows Pay for the same booking. A test a paid lab
 * plan or the paid care package covers is booked at once instead.
 */

import { keepTogether } from "@m/lib/keepTogether";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import type { LabBookingState, LabBookingStep } from "@m/features/lab-booking/useLabBookingFlow";
import { useNow } from "@/hooks/useNow";
import { addressText } from "@/lib/format/address";
import { markerCount } from "@/lib/format/carePackage";
import { clockTime, spokenDay, timeUntil } from "@/lib/format/dateTime";
import { fastingSentence, packageName } from "@/lib/format/labPackage";
import { formatRupees } from "@/lib/format/money";
import { errorMessage } from "@/lib/http/apiClient";
import type { LabBooking } from "@/types/labTest";
import { Button, Card, Choice, Notice, Row, Text, space } from "@m/kit";
import { Bill } from "@m/kit/Bill";
import { offPercent } from "./WasNow";
import { PackageTestsDetails } from "./PackageTestsDetails";

const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

export function ReviewAndPayStep({
  flow,
  onPay,
  onBooked,
  beforePay,
}: {
  flow: LabBookingState;
  /** a held booking: on to the checkout */
  onPay: (booking: LabBooking) => void;
  /** nothing left to pay: the booking is confirmed */
  onBooked: (booking: LabBooking) => void;
  beforePay?: ReactNode;
}) {
  const now = useNow(10_000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { chosenPackage: labPackage, carePackage, paid, address, patient, slot, held, addOns } = flow;
  if (!labPackage || !address || !patient || !slot) return null;

  const at = new Date(slot.at);
  const when = `${capital(spokenDay(at))}, ${clockTime(at)}`;
  const liveHold = held?.holdExpiresAt && Date.parse(held.holdExpiresAt) > now ? held : null;
  const covered = !carePackage && labPackage.coveredByPlan;
  const billName = carePackage?.name ?? packageName(labPackage.name);
  const ticked = (carePackage?.addOns ?? []).filter((a) => addOns.includes(a.code));
  const listedPrice = (carePackage?.priceRupees ?? labPackage.price) + ticked.reduce((n, a) => n + a.priceRupees, 0);
  const markers = markerCount(labPackage.testCount);
  const fasting = fastingSentence(labPackage.fastingNote);

  const hold = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const booking = await flow.hold();
      if (!booking.paymentRequired) onBooked(booking);
      else onPay(booking);
      // on success the button stays busy until the next screen opens
      setTimeout(() => setBusy(false), 1200);
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  };

  const rows: { label: string; value: string; step: LabBookingStep }[] = [
    { label: carePackage ? "Package" : "Test", value: billName, step: "package" },
    { label: "When", value: when, step: "time" },
    { label: "Where", value: keepTogether(addressText(address)), step: "address" },
    { label: "For", value: `${patient.name}, ${patient.age}, ${patient.gender.toLowerCase()}`, step: "patient" },
  ];

  const packagePrice = liveHold ? liveHold.price.packagePrice : (carePackage?.priceRupees ?? labPackage.price);
  const off = carePackage ? offPercent(packagePrice, carePackage.mrpRupees) : 0;
  const lines = [
    {
      key: "package",
      label: billName,
      note: [carePackage ? "Home blood test and consultation" : covered ? "Covered by your plan" : "Home blood test", off > 0 ? `was ${formatRupees(carePackage!.mrpRupees!)}, ${off}% off` : ""]
        .filter(Boolean)
        .join(". "),
      amount: paid ? "Paid" : covered ? formatRupees(0) : formatRupees(packagePrice),
    },
    ...(paid ? [] : ticked.map((addOn) => ({ key: addOn.code, label: addOn.name, amount: formatRupees(addOn.priceRupees) }))),
    ...(liveHold && liveHold.price.discount > 0 ? [{ key: "discount", label: "Discount", amount: `-${formatRupees(liveHold.price.discount)}` }] : []),
    ...(liveHold ? [{ key: "collection", label: "Home collection", amount: liveHold.price.collectionCharge > 0 ? formatRupees(liveHold.price.collectionCharge) : "Free" }] : []),
  ];
  const total = covered || paid ? formatRupees(0) : formatRupees(liveHold ? liveHold.price.total : listedPrice);

  return (
    <View style={{ gap: space.md }}>
      <Card style={{ paddingVertical: space.xs, gap: 0 }}>
        {rows.map((row, index) => (
          <Row key={row.label} title={row.label} detail={row.value} value="Change" last={index === rows.length - 1} onPress={() => flow.goTo(row.step)} accessibilityHint={`Change ${row.label.toLowerCase()}`} />
        ))}
      </Card>

      {carePackage ? (
        <Text variant="body">{`${markers ? `${markers}, tested at home.` : "Tested at home."} Your doctor goes through every result with you.`}</Text>
      ) : (
        <PackageTestsDetails code={labPackage.code} testCount={labPackage.testCount} />
      )}

      {!paid && carePackage?.addOns.length ? (
        <View style={{ gap: space.sm }}>
          {carePackage.addOns.map((addOn) => (
            <Choice
              key={addOn.code}
              multi
              disabled={busy}
              selected={addOns.includes(addOn.code)}
              label={`Add a ${addOn.name.charAt(0).toLowerCase()}${addOn.name.slice(1)}, ${formatRupees(addOn.priceRupees)}`}
              detail={addOn.description || undefined}
              onPress={() => flow.toggleAddOn(addOn.code)}
            />
          ))}
        </View>
      ) : null}

      <Card>
        <Bill lines={lines} total={{ label: "To pay now", amount: total }} />
      </Card>

      {fasting ? <Notice title={fasting} /> : null}
      {beforePay}

      {error ? <Notice tone="error" title={error} action="Choose another time" onAction={() => flow.goTo("time")} /> : null}

      {liveHold ? (
        <>
          <Text variant="small">{`Your time is held until ${clockTime(new Date(liveHold.holdExpiresAt!))}. Pay ${timeUntil(liveHold.holdExpiresAt!, now)} to keep it.`}</Text>
          <Button label={`Pay ${formatRupees(liveHold.price.total)} and book`} onPress={() => onPay(liveHold)} testID="lab-pay" />
        </>
      ) : (
        <>
          <Button
            label={busy ? (paid ? "Booking your time" : "Holding your time") : covered || paid ? "Book this time" : "Continue to payment"}
            busy={busy}
            onPress={hold}
            testID="lab-hold"
          />
          <Text variant="small" tone="ink3" style={{ textAlign: "center" }}>
            {held
              ? "Your time was released. Continue to hold it again."
              : paid
                ? "Already paid. Nothing more to pay."
                : covered
                  ? "Your plan covers this test."
                  : "We hold this time for 30 minutes while you pay."}
          </Text>
        </>
      )}
    </View>
  );
}
