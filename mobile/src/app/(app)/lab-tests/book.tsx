/**
 * /lab-tests/book: book a home blood test, one decision per screen (test, address, person, time, then
 * check and pay), the web's /patient-dashboard/lab-tests/book (BookLabTestView). The steps are the shared
 * lab booking feature (useLabBookingFlow, a copy of the web hook); this screen adds the heading, Back through the steps
 * (and Android's back), and the "already booked" line. Paying goes through the one checkout.
 */

import { Stack, router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { BackHandler } from "react-native";
import { LAB_STATUS_WORDS, collectionWindow } from "@/app/patient-dashboard/lab-tests/components/labBookingFormat";
import { useLabBookingFlow } from "@m/features/lab-booking/useLabBookingFlow";
import { listMyLabBookings } from "@/services/labTestService";
import type { LabBooking } from "@/types/labTest";
import { Card, Row, Screen, useLoad } from "@m/kit";
import { LabBookingSteps } from "@m/features/lab-booking/LabBookingSteps";
import { openCheckout } from "@m/features/payments/checkout";

const bookingPath = (booking: LabBooking) => `/lab-tests/${encodeURIComponent(booking.id)}`;

export default function BookLabTest() {
  const flow = useLabBookingFlow("dashboard");
  const bookings = useLoad(listMyLabBookings);
  // a paid test still to come: said once on the first screen, never in the way of booking another
  const booked = (bookings.data ?? []).find((b) => ["BOOKED", "COLLECTOR_ASSIGNED", "SAMPLE_COLLECTED", "PROCESSING"].includes(b.status));

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (flow.isFirstStep) return false;
        flow.back();
        return true;
      });
      return () => sub.remove();
    }, [flow]),
  );

  return (
    <Screen title={flow.title} subtitle={`Step ${flow.stepNumber} of ${flow.stepCount}`} onBack={flow.isFirstStep ? undefined : flow.back}>
      {/* past the first step an iOS edge swipe would drop the address and time already chosen; Back steps instead */}
      <Stack.Screen options={{ gestureEnabled: flow.isFirstStep }} />
      {flow.isFirstStep && booked ? (
        <Card style={{ paddingVertical: 4, gap: 0 }}>
          <Row
            title="You already have a test booked"
            detail={`${booked.packageName}. ${collectionWindow(booked)}. ${LAB_STATUS_WORDS[booked.status]}.`}
            last
            onPress={() => router.push(bookingPath(booked))}
          />
        </Card>
      ) : null}
      <LabBookingSteps
        flow={flow}
        onPay={(booking) => {
          // the booking takes this screen's place first, so after paying (or Back from the checkout) the
          // patient lands on the booking, never on the review step with a second Pay button (found in review)
          router.replace(bookingPath(booking));
          openCheckout({ purpose: "LAB_BOOKING", referenceId: booking.id, returnTo: bookingPath(booking) });
        }}
        onBooked={(booking) => router.replace(bookingPath(booking))}
      />
    </Screen>
  );
}
