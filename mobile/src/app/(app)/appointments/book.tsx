/**
 * Book a consultation (web: src/app/patient-dashboard/appointments/book/, BookAppointmentView, ReasonFields,
 * TimeCard): say what it is about, then choose a time. The patient never chooses a doctor:
 * GET /api/schedule/available-slots returns the times they may book. Only a patient whose report is
 * approved can book (GET /api/eligibility); anyone else sees where they are and what is next. A first
 * consultation not yet paid for goes to checkout with the slot (CONSULTATION_FEE; the backend holds it,
 * then books it once paid); otherwise the slot is booked straight away (PUT /api/schedule/book).
 */

import "@m/lib/memorySessionStorage";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, StyleSheet } from "react-native";
import { eligibilityStatus, loadEligibilityReview } from "@/app/patient-dashboard/components/eligibilityStage";
import { savePendingConsultationReason } from "@/lib/consultations/pendingConsultationReason";
import { clockTime, spokenDay } from "@/lib/format/dateTime";
import { checkoutHref } from "@/lib/payments/checkoutHref";
import { bookSlot, listAvailableSlots } from "@/services/appointmentService";
import { Card, Field, Notice, Screen, Skeleton, Text, space, useLoad, SlotPicker, type PickableSlot } from "@m/kit";
import { EligibilityStatus } from "@m/features/appointments/EligibilityStatus";
import { appPathFor } from "@m/lib/links";

const MAX_LENGTH = 300;

export default function BookConsultation() {
  const review = useLoad(loadEligibilityReview);
  const [note, setNote] = useState("");

  const eligibility = review.data?.eligibility ?? null;
  // no eligibility endpoint yet: booking stays open as before, and the backend still decides
  const canBook = !eligibility || eligibility.stage === "APPROVED";
  const mustPay = eligibility !== null && !eligibility.consultationPaid;

  const loadSlots = useCallback(
    (day: Date) => listAvailableSlots(day).then((slots) => slots.map((slot) => ({ id: String(slot.slotId), at: slot.startsAt, open: true }))),
    [],
  );

  const book = async (slot: PickableSlot) => {
    const reason = note.trim();
    if (mustPay) {
      savePendingConsultationReason(slot.id, reason);
      router.push(appPathFor(checkoutHref({ purpose: "CONSULTATION_FEE", referenceId: slot.id, returnTo: "/patient-dashboard" })));
      return;
    }
    await bookSlot({ slotId: Number(slot.id), consultationType: "Virtual", reason });
    const at = new Date(slot.at);
    router.dismissTo("/");
    // a title with a message: a title-only Android dialog shows an empty white band
    Alert.alert("Consultation booked", `${spokenDay(at)}, ${clockTime(at)}. Join opens 10 minutes before.`);
  };

  const content = () => {
    if (review.error && !review.data)
      return <Notice tone="error" title="Booking did not load" body={review.error} action="Try again" onAction={review.reload} />;
    if (!review.data)
      return (
        <>
          <Skeleton height={132} />
          <Skeleton height={360} />
        </>
      );
    if (eligibility && !canBook) {
      return (
        <Card>
          <Text variant="cardTitle" accessibilityRole="header">Booking opens after your review</Text>
          <Text variant="body">You can book once our medical team approves your report.</Text>
          <EligibilityStatus status={eligibilityStatus(eligibility, review.data.labBooking, null, Date.now())} />
        </Card>
      );
    }
    return (
      <>
        <Card>
          <Text variant="cardTitle" accessibilityRole="header">What it is about</Text>
          <Field
            label="Anything your doctor should know (optional)"
            hint={`${note.length}/${MAX_LENGTH}`}
            value={note}
            onChangeText={setNote}
            maxLength={MAX_LENGTH}
            multiline
            placeholder="Symptoms, questions or anything that has changed"
            style={styles.reason}
          />
        </Card>
        <Card>
          <Text variant="cardTitle" accessibilityRole="header">Choose a time</Text>
          <SlotPicker
            loadSlots={loadSlots}
            onConfirm={book}
            confirmLabel={mustPay ? "Pay and book" : "Book"}
            note={mustPay ? "We hold the time while you pay. Times are India time (IST)." : "Times are India time (IST)."}
          />
        </Card>
      </>
    );
  };

  return (
    <Screen title="Book a consultation" subtitle="A video consultation with an inrange doctor." onRefresh={review.reload}>
      {content()}
    </Screen>
  );
}

const styles = StyleSheet.create({
  reason: { minHeight: 104, paddingTop: space.md, paddingBottom: space.md, textAlignVertical: "top" },
});
