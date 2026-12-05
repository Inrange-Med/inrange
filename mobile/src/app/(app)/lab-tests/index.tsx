import { usePrivateScreen } from "@m/lib/usePrivateScreen";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useNow } from "@/hooks/useNow";
import { collectionWindow, isOngoing, LAB_STATUS_WORDS } from "@/app/patient-dashboard/lab-tests/components/labBookingFormat";
import { clockTime, shortDate } from "@/lib/format/dateTime";
import { formatRupees } from "@/lib/format/money";
import { listMyLabBookings } from "@/services/labTestService";
import type { LabBooking } from "@/types/labTest";
import { Button, Card, Notice, Row, Screen, SectionLabel, Skeleton, Text, space, useLoad } from "@m/kit";
import { LabProgress } from "@m/features/records/LabProgress";
import { openCheckout } from "@m/features/payments/checkout";

const BOOK = "/lab-tests/book";

/** A test still to happen or under way (web: OngoingLabCard): its window, steps, and while unpaid how long the time is held. */
function OngoingCard({ booking, now }: { booking: LabBooking; now: number }) {
  const holdEnded = booking.holdExpiresAt !== null && Date.parse(booking.holdExpiresAt) <= now;
  return (
    <Card>
      <Row
        title={booking.packageName}
        detail={`${collectionWindow(booking)}, at home`}
        value="Details"
        last
        onPress={() => router.push(`/lab-tests/${encodeURIComponent(booking.id)}`)}
      />
      <LabProgress booking={booking} />
      {booking.status === "PAYMENT_PENDING" && !holdEnded ? (
        <>
          <Text variant="body">Waiting for payment. Your time is held until {clockTime(new Date(booking.holdExpiresAt ?? now))}.</Text>
          <Button label={`Pay ${formatRupees(booking.price.total)} and book`} onPress={() => openCheckout({ purpose: "LAB_BOOKING", referenceId: booking.id, returnTo: `/lab-tests/${booking.id}` })} />
        </>
      ) : null}
      {booking.status === "PAYMENT_PENDING" && holdEnded ? (
        <Text variant="body">The 30-minute hold has ended. Book again to choose a new time.</Text>
      ) : null}
    </Card>
  );
}

/**
 * Blood tests (web: patient-dashboard/lab-tests/LabTestsView): home blood tests through our partner lab.
 * Tests under way show their steps; earlier ones are one row each. The one action is "Book a home test".
 */
export default function LabTests() {
  // test names and statuses are health information: no screenshots or screen recording here
  usePrivateScreen();
  const bookings = useLoad(listMyLabBookings);
  const now = useNow();
  const all = bookings.data ?? [];
  const ongoing = all.filter(isOngoing).sort((a, b) => a.collectionStartsAt.localeCompare(b.collectionStartsAt));
  const earlier = all.filter((b) => !isOngoing(b)).sort((a, b) => b.collectionStartsAt.localeCompare(a.collectionStartsAt));

  return (
    <Screen
      title="Blood tests"
      onRefresh={bookings.reload}
      // the one action sits where every screen's action sits (it was bare text in the header, design review);
      // secondary while a test is still under way, so it never pushes a second booking
      footer={all.length > 0 ? <Button kind={ongoing.length > 0 ? "ghost" : "main"} label="Book a home test" onPress={() => router.push(BOOK)} /> : undefined}
    >
      {bookings.loading ? (
        <>
          <Skeleton height={200} />
          <Skeleton height={140} />
        </>
      ) : bookings.error ? (
        <Notice tone="error" title="Your blood tests did not load." body={bookings.error} action="Try again" onAction={bookings.reload} />
      ) : bookings.data === null ? (
        <Notice title="Booking home blood tests is not available yet." />
      ) : all.length === 0 ? (
        <Card>
          <Text variant="body">Upload a recent report, or book a home test. Our partner lab collects the sample at home.</Text>
          <View style={styles.pair}>
            <Button kind="ghost" label="Upload a report" onPress={() => router.push("/reports/upload")} />
            <Button label="Book a home test" onPress={() => router.push(BOOK)} />
          </View>
        </Card>
      ) : (
        <>
          {ongoing.map((booking) => (
            <OngoingCard key={booking.id} booking={booking} now={now} />
          ))}
          {earlier.length > 0 ? (
            <>
              <SectionLabel>Earlier tests</SectionLabel>
              <Card style={styles.rows}>
                {earlier.map((booking, i) => (
                  <Row
                    key={booking.id}
                    title={booking.packageName}
                    detail={`${LAB_STATUS_WORDS[booking.status]}, ${shortDate(booking.collectionStartsAt)}`}
                    last={i === earlier.length - 1}
                    onPress={() => router.push(`/lab-tests/${encodeURIComponent(booking.id)}`)}
                  />
                ))}
              </Card>
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pair: { gap: space.sm },
  rows: { paddingVertical: 4 },
});
