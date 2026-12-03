/**
 * Messages (web: src/app/patient-dashboard/messages/, MessagesView): one conversation with each care-team
 * doctor. Data: GET /api/care-team, or the doctors from GET /api/appointments/patient until it exists
 * (the web's careTeamDoctors.ts, used as it is).
 */

import { router } from "expo-router";
import { StyleSheet } from "react-native";
import { loadCareTeamDoctors } from "@/app/patient-dashboard/components/careTeamDoctors";
import { Card, Empty, Notice, Row, Screen, Skeleton, Text, space, useLoad } from "@m/kit";
import { Avatar } from "@m/features/messages/Avatar";

export default function Messages() {
  const team = useLoad(loadCareTeamDoctors);
  const doctors = (team.data ?? []).filter((doctor) => doctor.doctorId);

  return (
    <Screen title="Consultation messages" onRefresh={team.reload}>
      {team.loading && !team.data ? <Skeleton height={140} /> : null}
      {team.error ? <Notice tone="error" title="Your doctors did not load" body={team.error} action="Try again" onAction={team.reload} /> : null}

      {team.data ? (
        <Card style={styles.card}>
          <Text variant="cardTitle" accessibilityRole="header" style={styles.title}>My doctors</Text>
          {doctors.length === 0 ? (
            <Empty
              title="No doctors yet."
              body="After your first consultation, you can message your doctor here."
              action="Book a consultation"
              onAction={() => router.push("/appointments/book")}
            />
          ) : (
            doctors.map((doctor, i) => (
              <Row
                key={doctor.doctorId}
                title={doctor.name}
                detail={doctor.specialization || undefined}
                left={<Avatar name={doctor.name} src={doctor.photoUrl} />}
                onPress={() => router.push(`/messages/${doctor.doctorId}`)}
                accessibilityHint="Opens your messages with this doctor"
                last={i === doctors.length - 1}
              />
            ))
          )}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 0, paddingVertical: space.md },
  title: { marginBottom: space.xs },
});
