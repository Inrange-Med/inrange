/**
 * Appointments (web: src/app/patient-dashboard/appointments/, AppointmentsView, UpcomingCard,
 * ConsultationVisit, PastConsultationsCard, ConsultationChangeTimeSheet): what is booked, with Join (from 10
 * minutes before) or the camera and mic check, Change time, Message and Add to calendar; then past
 * consultations. Data: GET /api/appointments/patient. Change time: the same doctor's open times
 * (GET /api/schedule/slots/:doctorId/:date), then PATCH /api/appointments/:id/reschedule. Patients cannot
 * cancel (no endpoint; only admins cancel), as on the web.
 */

import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { consultationMinutes, isUpcomingConsultation, visitDay } from "@/lib/consultations/consultationTime";
import { clockTime, isCallJoinable, shortDate, spokenDay } from "@/lib/format/dateTime";
import { ApiError, errorMessage } from "@/lib/http/apiClient";
import { listDoctorSlots, listMyAppointments, rescheduleAppointment } from "@/services/appointmentService";
import type { Appointment } from "@/types/appointment";
import { Button, Card, Empty, Notice, Screen, Sheet, SheetBody, Skeleton, Text, color, space, useLoad, SlotPicker, type PickableSlot } from "@m/kit";
import { addConsultationToCalendar } from "@m/features/appointments/addToCalendar";
import { DeviceCheck } from "@m/features/consultation/DeviceCheck";

/** The clock, ticking every 30 seconds, so Join appears on its own when the call opens. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export default function Appointments() {
  const now = useNow();
  const appointments = useLoad(listMyAppointments);
  const [checkingDevices, setCheckingDevices] = useState(false);
  const [moving, setMoving] = useState<Appointment | null>(null);

  const all = appointments.data ?? [];
  const upcoming = all.filter((a) => isUpcomingConsultation(a, now));
  const past = all.filter((a) => !isUpcomingConsultation(a, now)).reverse();

  return (
    <Screen title="Appointments" onRefresh={appointments.reload}>
      {appointments.loading && !appointments.data ? (
        <>
          <Skeleton height={196} />
          <Skeleton height={140} />
        </>
      ) : null}
      {appointments.error ? (
        <Notice tone="error" title="Your appointments did not load" body={appointments.error} action="Try again" onAction={appointments.reload} />
      ) : null}

      {appointments.data ? (
        <>
          <Card>
            <View style={styles.cardHead}>
              <Text variant="cardTitle" accessibilityRole="header">Upcoming</Text>
              {upcoming.length > 0 ? (
                <Button kind="quiet" full={false} label="Book" onPress={() => router.push("/appointments/book")} accessibilityHint="Book a consultation" />
              ) : null}
            </View>
            {upcoming.length > 0 ? (
              upcoming.map((appointment, i) => (
                <ConsultationVisit
                  key={appointment.id}
                  appointment={appointment}
                  now={now}
                  lead={i === 0}
                  last={i === upcoming.length - 1}
                  onCheckDevices={() => setCheckingDevices(true)}
                  onChangeTime={appointment.doctorId ? () => setMoving(appointment) : undefined}
                />
              ))
            ) : (
              <Empty title="Nothing booked yet." action="Book a consultation" main onAction={() => router.push("/appointments/book")} />
            )}
          </Card>

          <Card>
            <Text variant="cardTitle" accessibilityRole="header">Past consultations</Text>
            {past.length === 0 ? (
              <Text variant="small">Your consultations appear here afterwards.</Text>
            ) : (
              past.map((appointment) => (
                <View key={appointment.id} style={styles.past} accessible>
                  <Text variant="bodyStrong">
                    {appointment.status === "CANCELLED"
                      ? "Cancelled consultation"
                      : appointment.visitType === "FIRST"
                        ? "First consultation"
                        : appointment.visitType === "FOLLOW_UP"
                          ? "Follow-up consultation"
                          : "Consultation"}
                  </Text>
                  <Text variant="small" tone="ink3">{`${dateOf(appointment.startsAt)}, ${appointment.doctorName}`}</Text>
                </View>
              ))
            )}
          </Card>
        </>
      ) : null}

      <Sheet open={checkingDevices} onClose={() => setCheckingDevices(false)} title="Camera and microphone">
        {checkingDevices ? <DeviceCheck quiet={false} /> : null}
      </Sheet>
      <Sheet open={!!moving} onClose={() => setMoving(null)} title="Change the time">
        {moving ? (
          <ChangeTime
            appointment={moving}
            onMoved={() => {
              setMoving(null);
              appointments.reload();
            }}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

/** "20 Sep", with the year only when it is not this one. */
function dateOf(iso: string) {
  const year = new Date(iso).getFullYear();
  return year === new Date().getFullYear() ? shortDate(iso) : `${shortDate(iso)} ${year}`;
}

/** One booked consultation: when, with whom, and its actions. Join replaces the camera check once the call is open. */
function ConsultationVisit({
  appointment,
  now,
  lead,
  last,
  onCheckDevices,
  onChangeTime,
}: {
  appointment: Appointment;
  now: number;
  lead: boolean;
  last: boolean;
  onCheckDevices: () => void;
  onChangeTime?: () => void;
}) {
  const callOpen = isCallJoinable(appointment.startsAt, consultationMinutes(appointment), now);
  const [sharing, setSharing] = useState(false);
  const addToCalendar = async () => {
    setSharing(true);
    try {
      const result = await addConsultationToCalendar(appointment);
      if (result === "added") Alert.alert("Added to your calendar", `${visitDay(appointment.startsAt)}, ${clockTime(new Date(appointment.startsAt))}. It reminds you 15 minutes before.`);
    } catch (caught) {
      Alert.alert("Could not add it to your calendar", errorMessage(caught));
    } finally {
      setSharing(false);
    }
  };
  return (
    <View style={[styles.visit, !last && styles.visitLine]}>
      <View style={styles.visitText}>
        <Text variant="bodyStrong">{`Consultation with ${appointment.doctorName}`}</Text>
        <Text variant="body" tone="ink">{`${visitDay(appointment.startsAt)}, ${clockTime(new Date(appointment.startsAt))}`}</Text>
        <Text variant="small" tone="ink3">{callOpen ? "By video. The call is open now." : "By video. Join opens 10 minutes before."}</Text>
      </View>
      {callOpen ? (
        // the one green button, only while a call is open (and only on the first open one)
        <Button kind={lead ? "main" : "ghost"} label="Join the call" onPress={() => router.push(`/consultation/${appointment.id}`)} />
      ) : (
        <Button kind="ghost" label="Test camera and mic" onPress={onCheckDevices} />
      )}
      <View style={styles.actions}>
        {onChangeTime ? <Button kind="ghost" full={false} label="Change time" onPress={onChangeTime} /> : null}
        {appointment.doctorId ? (
          <Button
            kind="ghost"
            full={false}
            label="Message"
            accessibilityHint={`Message ${appointment.doctorName}`}
            onPress={() => router.push(`/messages/${appointment.doctorId}`)}
          />
        ) : null}
        <Button kind="ghost" full={false} label="Add to calendar" busy={sharing} onPress={addToCalendar} />
      </View>
    </View>
  );
}

/** Moving a booked consultation to another of the same doctor's times. */
function ChangeTime({ appointment, onMoved }: { appointment: Appointment; onMoved: () => void }) {
  const doctorId = Number(appointment.doctorId);
  const bookedAt = new Date(appointment.startsAt);

  const loadSlots = useCallback(
    (day: Date) => listDoctorSlots(doctorId, day).then((slots) => slots.map((slot) => ({ id: String(slot.slotId), at: slot.startsAt, open: true }))),
    [doctorId],
  );

  const move = async (slot: PickableSlot) => {
    try {
      await rescheduleAppointment(appointment.id, Number(slot.id));
    } catch (caught) {
      if (caught instanceof ApiError && caught.isMissingEndpoint) throw new Error("Changing the time is not available yet. Message your doctor to move it.");
      throw caught;
    }
    const at = new Date(slot.at);
    onMoved();
    Alert.alert("Consultation moved", `Now ${spokenDay(at)}, ${clockTime(at)}. Join opens 10 minutes before.`);
  };

  return (
    <SheetBody>
      <Text variant="small">{`Booked ${spokenDay(bookedAt)}, ${clockTime(bookedAt)}. A new time moves it.`}</Text>
      <SlotPicker loadSlots={loadSlots} onConfirm={move} confirmLabel="Move to" />
    </SheetBody>
  );
}

const styles = StyleSheet.create({
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  visit: { gap: space.md, paddingBottom: space.lg },
  visitLine: { borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: color.hairCard },
  visitText: { gap: 2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  past: { gap: 2, paddingVertical: space.xs },
});
