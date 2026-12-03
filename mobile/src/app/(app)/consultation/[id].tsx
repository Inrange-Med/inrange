/**
 * The video consultation for one appointment (web: src/app/consultation/[appointmentId]/, ConsultationRoom,
 * PreJoin, CallEnded). Before joining: when the call opens (10 minutes before), the camera and microphone
 * check (a live front-camera self-view; camera and microphone asked up front) and one unticked box,
 * "Record this call". The self-view is unmounted before 100ms joins, so they never share the camera. Join now asks the backend for the room
 * (GET /api/video/appointments/:id/join?record=1|0, videoConsultationService), takes the room code from the
 * link it returns and joins with the 100ms native SDK (CallRoom). Leave goes back Home; when the doctor ends
 * the call the patient sees "The call has ended". If the remote switch turns video off, or the backend has
 * no live 100ms room (pilot mock), the screen says the doctor will phone instead.
 */

import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, BackHandler, StyleSheet, View } from "react-native";
import { consultationMinutes, visitDay } from "@/lib/consultations/consultationTime";
import { clockTime } from "@/lib/format/dateTime";
import { errorMessage } from "@/lib/http/apiClient";
import { listMyAppointments } from "@/services/appointmentService";
import { joinVideoConsultation } from "@/services/videoConsultationService";
import { Button, Card, Choice, Notice, Screen, Skeleton, Text, space, useLoad } from "@m/kit";
import { CallRoom } from "@m/features/consultation/CallRoom";
import { roomFromLink } from "@m/features/consultation/roomLink";
import { DeviceCheck, PermissionHelp, requestCallPermissions, type PermissionState } from "@m/features/consultation/DeviceCheck";
import { isOff } from "@m/lib/remoteConfig";
import { useSession } from "@m/lib/useSession";

const OPENS_BEFORE_MS = 10 * 6e4;
const PAUSED = "Video calls are paused for a moment. Your doctor will call your phone at the booked time.";

type Stage =
  | { name: "before" }
  | { name: "live"; roomCode: string; userId?: string; username: string }
  | { name: "denied" }
  | { name: "paused" }
  | { name: "ended" };

const goHome = () => (router.canGoBack() ? router.dismissTo("/") : router.replace("/"));

export default function Consultation() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const appointmentId = String(id ?? "");
  const { user } = useSession();
  const [stage, setStage] = useState<Stage>({ name: "before" });
  const [failure, setFailure] = useState<string | null>(null);

  const live = stage.name === "live";

  // Android back during the call asks first, so a stray press never drops the doctor
  useEffect(() => {
    if (!live) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      Alert.alert("Leave the call?", "You can join again while the consultation is on.", [
        { text: "Stay on call", style: "cancel" },
        { text: "Leave", style: "destructive", onPress: goHome },
      ]);
      return true;
    });
    return () => sub.remove();
  }, [live]);

  if (isOff("video") || stage.name === "paused") {
    return (
      <Screen title="Consultation" footer={<Button kind="ghost" label="Back to Home" onPress={goHome} />}>
        <Notice title={PAUSED} />
      </Screen>
    );
  }

  if (stage.name === "live") {
    return (
      <>
        <Stack.Screen options={{ gestureEnabled: false }} />
        <CallRoom
          roomCode={stage.roomCode}
          userId={stage.userId}
          username={stage.username}
          onLeave={goHome}
          onEnded={() => setStage({ name: "ended" })}
          onPermissionDenied={() => setStage({ name: "denied" })}
          onFailed={(message) => {
            setFailure(message);
            setStage({ name: "before" });
          }}
        />
      </>
    );
  }

  if (stage.name === "ended") {
    return (
      <Screen back={false} title="The call has ended." footer={<Button kind="ghost" label="Back to Home" onPress={goHome} />}>
        <Text variant="label">Consultation complete</Text>
        <Text variant="body">Your doctor is writing your prescription. It comes to you on WhatsApp and in the app.</Text>
      </Screen>
    );
  }

  if (stage.name === "denied") {
    return (
      <Screen title="Allow the camera and microphone" footer={<Button kind="quiet" label="Not now" onPress={goHome} />}>
        <Text variant="body">Your doctor needs to see and hear you for the consultation.</Text>
        <PermissionHelp
          onRetry={async () => {
            const result = await requestCallPermissions().catch(() => "denied" as const);
            if (result === "granted") setStage({ name: "before" });
          }}
        />
      </Screen>
    );
  }

  return (
    <PreJoin
      appointmentId={appointmentId}
      failure={failure}
      onDenied={() => setStage({ name: "denied" })}
      onJoined={(room) => {
        setFailure(null);
        if (!room) {
          setStage({ name: "paused" });
          return;
        }
        setStage({ name: "live", roomCode: room.roomCode, userId: room.userId, username: room.name || user?.fullName || "Patient" });
      }}
    />
  );
}

function PreJoin({
  appointmentId,
  failure,
  onDenied,
  onJoined,
}: {
  appointmentId: string;
  failure: string | null;
  onDenied: () => void;
  onJoined: (room: ReturnType<typeof roomFromLink>) => void;
}) {
  // the booking, for when Join opens; if it cannot load, Join stays available and the backend decides
  const appointments = useLoad(listMyAppointments);
  const appointment = appointments.data?.find((a) => a.id === appointmentId) ?? null;
  const [now, setNow] = useState(() => Date.now());
  const [permission, setPermission] = useState<PermissionState>("unknown");
  const [record, setRecord] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const startsAt = appointment ? new Date(appointment.startsAt).getTime() : null;
  const opensAt = startsAt !== null ? startsAt - OPENS_BEFORE_MS : null;
  const notOpenYet = opensAt !== null && now < opensAt;
  const over = appointment ? appointment.status !== "BOOKED" || now > (startsAt ?? 0) + consultationMinutes(appointment) * 6e4 : false;

  const join = async () => {
    if (joining) return;
    setJoining(true);
    setError(null);
    try {
      if (permission !== "granted") {
        const result = await requestCallPermissions();
        setPermission(result);
        if (result !== "granted") {
          onDenied();
          return;
        }
      }
      const room = await joinVideoConsultation(appointmentId, record);
      // the self-view is already off (joining unmounts it); give the camera a moment to be released
      // before 100ms opens it, so the two never fight for the device
      await new Promise((done) => setTimeout(done, 300));
      onJoined(roomFromLink(room.joinLink));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setJoining(false);
    }
  };

  const shownError = error ?? failure;

  return (
    <Screen
      title="Consultation"
      onRefresh={appointments.reload}
      footer={
        <View style={styles.footer}>
          <Button
            label={joining ? "Joining" : notOpenYet && opensAt ? `Join opens at ${clockTime(new Date(opensAt))}` : "Join now"}
            busy={joining}
            disabled={notOpenYet || over}
            onPress={join}
            testID="join-call"
          />
          <Button kind="quiet" label="Not now" onPress={goHome} />
        </View>
      }
    >
      {appointments.loading && !appointments.data ? <Skeleton height={64} /> : null}
      {appointment ? (
        <View style={styles.when}>
          <Text variant="cardTitle">{`${visitDay(appointment.startsAt)}, ${clockTime(new Date(appointment.startsAt))}`}</Text>
          <Text variant="small">
            {appointment.status === "CANCELLED"
              ? "This consultation was cancelled."
              : over
                ? "This consultation has ended."
                : notOpenYet
                  ? "By video. Join opens 10 minutes before."
                  : "By video. The call is open now."}
          </Text>
        </View>
      ) : null}

      <Card>
        <Text variant="cardTitle" accessibilityRole="header">Camera and microphone</Text>
        <DeviceCheck seenBy="your doctor" preview={!joining} onChange={setPermission} />
      </Card>

      <Choice
        multi
        selected={record}
        onPress={() => setRecord((r) => !r)}
        label="Record this call"
        detail="Only your care team can watch it. It is your choice."
      />

      {shownError ? <Notice tone="error" title="You could not join yet" body={shownError} action="Try again" onAction={join} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.xs },
  when: { gap: 2 },
});
