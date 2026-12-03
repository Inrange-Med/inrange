import { usePreventScreenCapture } from "expo-screen-capture";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { shortDate } from "@/lib/format/dateTime";
import { medicineLineWords } from "@/lib/format/medicineLine";
import { errorMessage } from "@/lib/http/apiClient";
import { listMyPrescriptions } from "@/services/patientHomeService";
import type { PatientPrescription } from "@/types/patientHome";
import { Button, Card, Empty, Notice, Screen, Skeleton, Text, color, space, useLoad } from "@m/kit";
import { openStoredFile } from "@m/lib/openFile";

const year = (iso: string) => new Date(iso).getFullYear();

/**
 * Prescriptions (web: patient-dashboard/prescriptions/PrescriptionsView): the current one first, its
 * medicines in plain words, and the signed PDF; the ones it replaced below, to read only. ?rx= (from
 * WhatsApp or Home) marks that prescription. Screenshots are blocked here.
 */
export default function Prescriptions() {
  usePreventScreenCapture();
  const { rx: linked } = useLocalSearchParams<{ rx?: string }>();
  const list = useLoad(listMyPrescriptions);
  const [opening, setOpening] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const view = async (rx: PatientPrescription) => {
    if (!rx.pdf || opening) return;
    setOpening(rx.id);
    setProblem(null);
    try {
      await openStoredFile(rx.pdf, `inrange-prescription-${shortDate(rx.sentAt).replace(" ", "-")}-${year(rx.sentAt)}`, "Your prescription");
    } catch (caught) {
      setProblem(errorMessage(caught, "The PDF did not open. Try again."));
    } finally {
      setOpening(null);
    }
  };

  return (
    <Screen title="Prescriptions" onRefresh={list.reload}>
      {problem ? <Notice tone="error" title={problem} /> : null}
      {list.error && !list.data ? (
        <Notice tone="error" title="Your prescriptions did not load." body={list.error} action="Try again" onAction={list.reload} />
      ) : !list.data ? (
        <>
          <Skeleton height={220} />
          <Skeleton height={120} />
        </>
      ) : list.data.length === 0 ? (
        <Empty title="No prescriptions yet" body="Your prescription appears here after your video call with the doctor. It also comes to you on WhatsApp." />
      ) : (
        list.data.map((rx) => (
          <Card key={rx.id} style={[linked === rx.id && styles.linked, !rx.current && styles.replaced]}>
            <View style={styles.head}>
              <Text variant="cardTitle" accessibilityRole="header">
                {rx.current ? "Your prescription" : `Replaced, from ${shortDate(rx.sentAt)} ${year(rx.sentAt)}`}
              </Text>
              <Text variant="small" tone="ink3">
                {rx.doctorName}
                {rx.doctorQualification ? `, ${rx.doctorQualification}` : ""}. {shortDate(rx.sentAt)} {year(rx.sentAt)}
                {rx.current && rx.validUntil ? `. Valid until ${shortDate(rx.validUntil)}` : ""}
              </Text>
            </View>
            {rx.medicines.length > 0 ? (
              <View style={styles.medicines}>
                {rx.medicines.map((m, i) => (
                  <View key={`${m.key}-${i}`} style={[styles.medicine, i > 0 && styles.line]}>
                    <Text variant="bodyStrong">{m.name}</Text>
                    <Text variant="small">{medicineLineWords(m)}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text variant="small" tone="ink3">Advice from your doctor, no medicines.</Text>
            )}
            {rx.pdf ? (
              <Button
                label={opening === rx.id ? "Opening" : "View prescription"}
                busy={opening === rx.id}
                onPress={() => view(rx)}
                accessibilityHint="Opens the signed PDF. You can save or share it from there."
              />
            ) : (
              <Text variant="small" tone="ink3">A newer prescription replaced this one, so it can no longer be used or downloaded.</Text>
            )}
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: space.xs },
  linked: { borderWidth: 2, borderColor: color.ink },
  replaced: { backgroundColor: color.bg2 },
  medicines: { gap: 0 },
  medicine: { paddingVertical: space.sm, gap: 2 },
  line: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: color.hairCard },
});
