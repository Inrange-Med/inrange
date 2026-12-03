import * as Haptics from "expo-haptics";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { groupIntoWeeks, upcomingOpenDays } from "@/lib/calendar/bookingWeeks";
import { clockTime, dayOfMonth, inIndiaTime, relativeDayName, spokenDay, weekdayDayMonth, weekdayShort } from "@/lib/format/dateTime";
import { errorMessage } from "@/lib/http/apiClient";
import { Button } from "./Button";
import { Chip } from "./Controls";
import { Skeleton } from "./Feedback";
import { Text } from "./Text";
import { color, radius, space, TAP } from "./theme";

/** One bookable time. `id` is whatever the backend needs to book it (inrange: SlotId). */
export type PickableSlot = { id: string; at: string; open: boolean };

const SUNDAY_ONLY = [0];
export const NO_CLOSED_DAYS: number[] = [];

const DAY_PARTS = [
  { name: "Morning", contains: (hour: number) => hour < 12 },
  { name: "Afternoon", contains: (hour: number) => hour >= 12 && hour < 17 },
  { name: "Evening", contains: (hour: number) => hour >= 17 },
];

/** "7:00", "6:30" on a chip: the Morning/Afternoon/Evening label above it already says am or pm. */
const chipTime = (date: Date) => {
  const time = clockTime(date).replace(/ [ap]m$/, "");
  return time.includes(":") ? time : `${time}:00`;
};

/**
 * Choose a week, a day, then a time; then confirm (the web's SlotPicker, src/components/ui/SlotPicker.tsx,
 * same words and rules). Days and times are India's, so the calendar matches the backend on a phone in any
 * time zone. `loadSlots` must be stable (useCallback). The confirm button stays busy until onConfirm
 * settles, so a booking is never sent twice; an error from onConfirm shows under the times.
 */
export function SlotPicker({
  loadSlots,
  onConfirm,
  confirmLabel = "Book",
  dayCount = 12,
  firstDay = 0,
  closedWeekdays = SUNDAY_ONLY,
  note = "Times are India time (IST).",
}: {
  loadSlots: (day: Date) => Promise<PickableSlot[]>;
  onConfirm: (slot: PickableSlot) => Promise<void>;
  confirmLabel?: string;
  dayCount?: number;
  firstDay?: number;
  closedWeekdays?: number[];
  note?: string;
}) {
  const days = useMemo(() => upcomingOpenDays(dayCount, closedWeekdays, firstDay), [dayCount, closedWeekdays, firstDay]);
  const weeks = useMemo(() => groupIntoWeeks(days), [days]);
  const [selectedDay, setSelectedDay] = useState<Date>(days[0]);
  const [loaded, setLoaded] = useState<{ day: string; slots: PickableSlot[] } | null>(null);
  const [picked, setPicked] = useState<PickableSlot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const selectedKey = selectedDay.toDateString();
  const slots = loaded?.day === selectedKey ? loaded.slots : null;

  useEffect(() => {
    let live = true;
    loadSlots(selectedDay)
      .then((result) => live && setLoaded({ day: selectedKey, slots: result }))
      .catch((caught) => {
        if (!live) return;
        setLoaded({ day: selectedKey, slots: [] });
        setError(errorMessage(caught));
      });
    return () => {
      live = false;
    };
  }, [selectedDay, selectedKey, loadSlots, attempt]);

  const chooseDay = (day: Date) => {
    Haptics.selectionAsync().catch(() => {});
    setSelectedDay(day);
    setPicked(null);
    setError(null);
  };

  const weekIndex = Math.max(0, weeks.findIndex((week) => week.days.some((day) => day?.toDateString() === selectedKey)));
  const week = weeks[weekIndex];

  const groups = useMemo(
    () =>
      DAY_PARTS.map((part) => ({
        name: part.name,
        slots: (slots ?? []).filter((slot) => slot.open && part.contains(inIndiaTime(new Date(slot.at)).getUTCHours())),
      })).filter((group) => group.slots.length),
    [slots],
  );

  const confirm = async () => {
    if (!picked || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(picked);
    } catch (caught) {
      setError(errorMessage(caught));
      setPicked(null);
      // the time may have gone: load the day again
      setAttempt((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const chosenAt = picked ? new Date(picked.at) : null;

  return (
    <View style={styles.wrap}>
      {weeks.length > 1 ? (
        <View style={styles.weeks} accessibilityRole="radiogroup" accessibilityLabel="Week">
          {weeks.map((w, i) => {
            const on = i === weekIndex;
            return (
              <Pressable
                key={w.monday}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${w.name}, ${w.range}`}
                onPress={() => {
                  const first = w.days.find(Boolean);
                  if (first) chooseDay(first);
                }}
                style={[styles.week, on && styles.weekOn]}
              >
                <Text variant="smallStrong" tone={on ? "ink" : "ink3"}>{w.name}</Text>
                <Text variant="small" tone="ink3">{w.range}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Text variant="smallStrong" tone="ink">{`${week.name} ${week.range}`}</Text>
      )}

      <View style={styles.days} accessibilityRole="radiogroup" accessibilityLabel={`Day, ${week.name}`}>
        {week.days.map((day, column) => {
          if (!day) {
            const ghost = new Date(week.monday + column * 864e5);
            return (
              <View key={column} style={[styles.day, styles.dayPast]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Text variant="small" tone="ink3">{weekdayShort(ghost.toISOString())}</Text>
                <Text variant="bodyStrong" tone="ink3">{dayOfMonth(ghost)}</Text>
              </View>
            );
          }
          const on = day.toDateString() === selectedKey;
          return (
            <Pressable
              key={day.toISOString()}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={weekdayDayMonth.format(day)}
              onPress={() => chooseDay(day)}
              style={[styles.day, on && styles.dayOn]}
            >
              <Text variant="small" style={{ color: on ? color.paper : color.ink2 }}>
                {relativeDayName(day.toISOString()) === "Today" ? "Today" : weekdayShort(day.toISOString())}
              </Text>
              <Text variant="bodyStrong" style={{ color: on ? color.paper : color.ink }}>{dayOfMonth(day)}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text variant="bodyStrong" tone="ink">{weekdayDayMonth.format(selectedDay)}</Text>
      {slots === null ? (
        <View style={styles.ghosts}>
          <Skeleton height={44} />
          <Skeleton height={44} />
        </View>
      ) : null}
      {slots !== null && groups.length === 0 ? <Text variant="small">No times left on this day.</Text> : null}
      {groups.map((group) => (
        <View key={group.name} style={styles.group}>
          <Text variant="label">{group.name}</Text>
          <View style={styles.grid}>
            {group.slots.map((slot) => {
              const at = new Date(slot.at);
              return (
                <Chip
                  key={slot.id}
                  label={chipTime(at)}
                  accessibilityLabel={clockTime(at)}
                  selected={picked?.id === slot.id}
                  onPress={() => {
                    setPicked(slot);
                    setError(null);
                  }}
                />
              );
            })}
          </View>
        </View>
      ))}

      {error ? (
        <Text variant="small" tone="high" accessibilityRole="alert" accessibilityLiveRegion="polite">{error}</Text>
      ) : null}

      <View style={styles.confirm}>
        <Button
          label={busy ? "Booking" : chosenAt ? `${confirmLabel} ${spokenDay(chosenAt)}, ${clockTime(chosenAt)}` : "Choose a time"}
          disabled={!picked}
          busy={busy}
          onPress={confirm}
          testID="slot-confirm"
        />
        <Text variant="small" tone="ink3" style={styles.note}>{note}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  weeks: { flexDirection: "row", gap: space.xs, padding: space.xs, borderRadius: radius.pill, backgroundColor: color.bg },
  week: { flex: 1, minHeight: TAP + 4, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", paddingVertical: space.xs },
  weekOn: { backgroundColor: color.paper },
  days: { flexDirection: "row", gap: space.xs },
  day: { flex: 1, minHeight: 60, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: color.bg },
  dayOn: { backgroundColor: color.ink },
  dayPast: { opacity: 0.45 },
  ghosts: { gap: space.sm },
  group: { gap: space.sm },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  confirm: { gap: space.sm, marginTop: space.sm },
  note: { textAlign: "center" },
});
