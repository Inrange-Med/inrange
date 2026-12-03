import { usePreventScreenCapture } from "expo-screen-capture";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { useNow } from "@/hooks/useNow";
import { collectionWindow, LAB_STATUS_WORDS } from "@/app/patient-dashboard/lab-tests/components/labBookingFormat";
import { clockTime, spokenDay, timeUntil, toApiDate } from "@/lib/format/dateTime";
import { fastingSentence } from "@/lib/format/labPackage";
import { formatRupees } from "@/lib/format/money";
import { errorMessage } from "@/lib/http/apiClient";
import { cancelLabBooking, getLabBooking, listLabSlots, rescheduleLabBooking } from "@/services/labTestService";
import type { LabBooking, LabTestStatus } from "@/types/labTest";
import { Button, Card, Facts, Field, Notice, Row, Screen, SheetBody, Sheet, Skeleton, Text, space, useLoad } from "@m/kit";
import { NO_CLOSED_DAYS, SlotPicker, type PickableSlot } from "@m/kit/SlotPicker";
import { LabProgress } from "@m/features/records/LabProgress";
import { openCheckout } from "@m/features/payments/checkout";
import { openStoredFile } from "@m/lib/openFile";

const TEST_WORDS: Record<LabTestStatus, string> = { PENDING: "In progress", COMPLETED: "Done", REJECTED: "Sample rejected", DISMISSED: "Not done" };
const GENDER_WORDS: Record<string, string> = { male: "Man", female: "Woman", other: "Other" };
const genderWord = (gender: string) => GENDER_WORDS[gender.toLowerCase()] ?? gender.toLowerCase();
const LIVE = ["BOOKED", "COLLECTOR_ASSIGNED", "SAMPLE_COLLECTED", "PROCESSING"];

/** Why the time cannot be changed, or null when it can (web: LabBookingStatusCard). */
function rescheduleBlock(booking: LabBooking) {
  if (booking.reschedulesLeft <= 0) return "This test has been moved twice. Message us and we will help with another change.";
  if (!booking.canReschedule) return "Your collector is assigned, so the time is set.";
  return null;
}

/**
 * One home blood test (web: lab-tests/[bookingId] LabBookingDetailView, LabBookingStatusCard,
 * LabBookingCollectionCard, LabBookingTestsCard, LabChangeTimeSheet, CancelSheet): where it is, the way to
 * pay an unpaid hold, the collector, the report once ready, and Change time / Cancel test while possible.
 * Refreshed every minute while under way. Screenshots are blocked (the report is a lab result).
 */
export default function LabBookingScreen() {
  usePreventScreenCapture();
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const resource = useLoad(() => getLabBooking(id), [id]);
  const now = useNow();
  const [sheet, setSheet] = useState<"move" | "cancel" | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [edited, setEdited] = useState<LabBooking | null>(null);
  const [reason, setReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);

  // what a move or cancel handed back shows at once; the next load from the server replaces it
  const booking = edited ?? resource.data;
  useEffect(() => {
    setEdited(null);
  }, [resource.data]);
  const { reload } = resource;
  const live = booking !== null && LIVE.includes(booking.status);
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(reload, 60_000);
    return () => clearInterval(timer);
  }, [live, reload]);

  const addressId = booking?.addressId ?? 0;
  const loadSlots = useCallback(
    async (day: Date): Promise<PickableSlot[]> => (await listLabSlots(toApiDate(day), addressId)).map((slot) => ({ id: slot.id, at: slot.startsAt, open: slot.open })),
    [addressId],
  );

  const updated = (next: LabBooking, message: string) => {
    setEdited(next);
    setSheet(null);
    setSaid(message);
    reload();
  };

  if (resource.loading && !booking) {
    return (
      <Screen>
        <Skeleton height={220} />
        <Skeleton height={160} />
      </Screen>
    );
  }
  if (!booking) {
    return (
      <Screen title="Blood test" onRefresh={reload}>
        {resource.error ? (
          <Notice tone="error" title="This test did not load." body={resource.error} action="Try again" onAction={reload} />
        ) : (
          <Notice title="This booking is not available." />
        )}
      </Screen>
    );
  }

  const holdOpen = booking.status === "PAYMENT_PENDING" && booking.holdExpiresAt !== null && Date.parse(booking.holdExpiresAt) > now;
  const changeable = booking.status === "BOOKED" || booking.status === "COLLECTOR_ASSIGNED";
  const blocked = rescheduleBlock(booking);
  const fasting = fastingSentence(booking.fastingNote);
  const booked = new Date(booking.collectionStartsAt);

  const openReport = async () => {
    if (!booking.reportFile || opening) return;
    setOpening(true);
    setOpenError(null);
    try {
      await openStoredFile(booking.reportFile, `inrange-lab-report-${toApiDate(booked)}`, "Your lab report");
    } catch (caught) {
      setOpenError(errorMessage(caught, "The file could not be opened."));
    } finally {
      setOpening(false);
    }
  };

  const cancel = async () => {
    if (cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      updated(await cancelLabBooking(booking.id, reason.trim()), "Test cancelled");
    } catch (caught) {
      setCancelError(errorMessage(caught));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <Screen title={booking.packageName} subtitle={`${collectionWindow(booking)}, at home`} onRefresh={reload}>
      {said ? <Notice tone="ok" title={said} /> : null}
      {resource.error ? <Notice tone="error" title="The latest from the lab did not load." body={resource.error} action="Try again" onAction={reload} /> : null}

      <Card>
        <Text variant="cardTitle" accessibilityRole="header">{LAB_STATUS_WORDS[booking.status]}</Text>
        <LabProgress booking={booking} />

        {holdOpen ? (
          <>
            <Text variant="body">
              Your time is held until {clockTime(new Date(booking.holdExpiresAt!))}, {timeUntil(booking.holdExpiresAt!, now)}. Pay before then to book it.
            </Text>
            <Button
              label={`Pay ${formatRupees(booking.price.total)} and book`}
              onPress={() => openCheckout({ purpose: "LAB_BOOKING", referenceId: booking.id, returnTo: `/lab-tests/${booking.id}` })}
            />
          </>
        ) : null}
        {booking.status === "EXPIRED" || (booking.status === "PAYMENT_PENDING" && !holdOpen) ? (
          <>
            <Text variant="body">The 30-minute hold ended before payment.</Text>
            <Button kind="ghost" label="Book again" onPress={() => router.push("/lab-tests/book")} />
          </>
        ) : null}
        {booking.status === "CANCELLED" ? <Text variant="body">This test was cancelled.</Text> : null}

        {booking.collector && changeable ? (
          <View style={styles.group}>
            <Text variant="body">
              <Text variant="bodyStrong">{booking.collector.name}</Text>, your collector from our partner lab.
            </Text>
            <Button kind="ghost" label={`Call ${booking.collector.name}`} onPress={() => Linking.openURL(`tel:${booking.collector!.phone}`)} />
          </View>
        ) : null}
        {booking.collector?.trackingUrl && changeable ? (
          <Button kind="ghost" label="Track your collector" onPress={() => WebBrowser.openBrowserAsync(booking.collector!.trackingUrl!)} />
        ) : null}
        {fasting && (booking.status === "BOOKED" || booking.status === "COLLECTOR_ASSIGNED" || holdOpen) ? <Text variant="bodyStrong">{fasting}</Text> : null}

        {booking.status === "REPORT_READY" && booking.reportFile ? (
          <>
            <Button label={opening ? "Opening" : "Open report"} busy={opening} onPress={openReport} accessibilityHint="Opens the lab's report. You can save or share it from there." />
            {openError ? <Notice tone="error" title={openError} /> : null}
          </>
        ) : null}

        {changeable ? (
          <View style={styles.group}>
            {blocked === null ? <Button kind="ghost" label="Change time" onPress={() => setSheet("move")} /> : null}
            {booking.canCancel ? (
              <Button
                kind="ghost"
                label="Cancel test"
                onPress={() => {
                  setReason("");
                  setCancelError(null);
                  setSheet("cancel");
                }}
              />
            ) : null}
            {blocked ? <Text variant="small" tone="ink3">{blocked}</Text> : null}
          </View>
        ) : null}
      </Card>

      <Card>
        <Text variant="cardTitle" accessibilityRole="header">Collection</Text>
        <Facts
          items={[
            { label: "When", value: collectionWindow(booking) },
            { label: "Where", value: booking.address },
            { label: "For", value: `${booking.patient.name}, ${booking.patient.age}, ${genderWord(booking.patient.gender)}` },
            {
              label: booking.paymentRequired ? "Price" : booking.price.total > 0 ? "Paid" : "Paid by",
              value: booking.price.total > 0 ? formatRupees(booking.price.total) : "Your plan",
            },
            ...(booking.partnerBookingId ? [{ label: "Lab booking number", value: booking.partnerBookingId }] : []),
          ]}
        />
      </Card>

      {booking.tests.length > 0 ? (
        <Card style={styles.rows}>
          <Text variant="cardTitle" accessibilityRole="header" style={styles.rowsHead}>Tests</Text>
          {booking.tests.map((test, i) => (
            <Row key={test.code} title={test.name} value={TEST_WORDS[test.status]} last={i === booking.tests.length - 1} />
          ))}
        </Card>
      ) : null}

      <Sheet open={sheet === "move"} onClose={() => setSheet(null)} title="Change the time">
        <SheetBody>
          <Text variant="body">
            Booked for {spokenDay(booked)}, {clockTime(booked)}. You can move it {booking.reschedulesLeft === 1 ? "once more" : `${booking.reschedulesLeft} more times`}.
          </Text>
          {sheet === "move" ? (
            <SlotPicker
              loadSlots={loadSlots}
              confirmLabel="Move to"
              dayCount={2}
              firstDay={1}
              closedWeekdays={NO_CLOSED_DAYS}
              onConfirm={async (slot) => {
                const next = await rescheduleLabBooking(booking.id, toApiDate(new Date(slot.at)), slot.id);
                updated(next, `Moved to ${collectionWindow(next)}`);
              }}
            />
          ) : null}
        </SheetBody>
      </Sheet>

      <Sheet open={sheet === "cancel"} onClose={() => setSheet(null)} title="Cancel this test">
        <SheetBody>
          <Text variant="body">
            {booking.packageName}, {collectionWindow(booking)}.
          </Text>
          <Field label="Reason (optional)" value={reason} maxLength={200} onChangeText={setReason} placeholder="For example, I will be away" returnKeyType="done" />
          {cancelError ? <Notice tone="error" title={cancelError} /> : null}
          <Button kind="ghost" label="Keep it" onPress={() => setSheet(null)} />
          <Button kind="danger" label={cancelling ? "Cancelling" : "Cancel the test"} busy={cancelling} onPress={cancel} />
        </SheetBody>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.sm },
  rows: { paddingVertical: space.md },
  rowsHead: { paddingTop: space.sm },
});
