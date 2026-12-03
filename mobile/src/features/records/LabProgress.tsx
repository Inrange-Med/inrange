import { labStatusLine } from "@/app/patient-dashboard/lab-tests/components/labBookingFormat";
import type { LabBooking, LabBookingStatus } from "@/types/labTest";
import { Steps, Text } from "@m/kit";

/** The web's LabStatusTracker steps (Arhaan's lab steps without the doctor-review step). */
const LAB_STEPS = [{ label: "Booked" }, { label: "Collector assigned" }, { label: "Sample collected" }, { label: "At the lab" }, { label: "Report ready" }];
const STEP_OF: Partial<Record<LabBookingStatus, number>> = { BOOKED: 0, COLLECTOR_ASSIGNED: 1, SAMPLE_COLLECTED: 2, PROCESSING: 3, REPORT_READY: 4 };

/**
 * Where a home blood test is: the steps (none while unpaid, cancelled or expired: the screen says those
 * in words) and the lab's latest in one or two sentences. Shared by the list and the booking screen.
 */
export function LabProgress({ booking }: { booking: LabBooking }) {
  const index = STEP_OF[booking.status];
  const line = labStatusLine(booking);
  return (
    <>
      {index !== undefined ? <Steps steps={LAB_STEPS} current={index} label="Blood test status" /> : null}
      {line ? <Text variant="body">{line}</Text> : null}
    </>
  );
}
