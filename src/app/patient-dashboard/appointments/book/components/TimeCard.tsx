"use client";

/**
 * The open consultation times, one day at a time, and the confirm button (the kit's SlotPicker).
 * The backend decides whose times these are (every doctor's, or the care-team doctor's), so the
 * patient only ever chooses a time. A follow-up opens 25 days after the last consultation (3 Dec
 * 2026 call): with `from`, the card says from when in words and offers no earlier day.
 */

import { useCallback } from "react";
import Card from "@/components/ui/Card";
import SlotPicker, {
  NO_CLOSED_DAYS,
  type PickableSlot,
} from "@/components/ui/SlotPicker";
import {
  combineDateAndTime,
  shortDate,
  toApiDate,
} from "@/lib/format/dateTime";
import { listAvailableSlots } from "@/services/appointmentService";
import styles from "../BookPage.module.css";

export default function TimeCard({
  confirmLabel,
  note,
  from,
  onConfirm,
}: {
  confirmLabel: string;
  note: string;
  /** the first day the next consultation can be booked for (YYYY-MM-DD), or null for any day */
  from?: string | null;
  onConfirm: (slot: PickableSlot) => Promise<void>;
}) {
  const loadSlots = useCallback(
    (day: Date) =>
      listAvailableSlots(day).then((slots) =>
        slots.map((slot) => ({
          id: String(slot.slotId),
          at: slot.startsAt,
          open: true,
        })),
      ),
    [],
  );
  // whole days from today (India) to the first bookable day; both dates read as midnight UTC
  const firstDay = from
    ? Math.max(
        0,
        Math.round(
          (Date.parse(from) - Date.parse(toApiDate(new Date()))) / 864e5,
        ),
      )
    : 0;
  return (
    <Card title="Choose a time" className={styles.card}>
      {from && (
        <p className={styles.text}>
          The next consultation can be booked from{" "}
          {shortDate(combineDateAndTime(from, "12:00"))}.
        </p>
      )}
      <SlotPicker
        key={firstDay}
        loadSlots={loadSlots}
        onConfirm={onConfirm}
        confirmLabel={confirmLabel}
        note={note}
        firstDay={firstDay}
        // some doctors work every day (their own hours), so no weekday is shut here: a day without times says so
        closedWeekdays={NO_CLOSED_DAYS}
      />
    </Card>
  );
}
