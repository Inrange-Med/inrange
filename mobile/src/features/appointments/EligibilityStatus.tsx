/*
  Where a new patient stands before the first consultation (the web's EligibilityStatus.tsx): the
  headline, one calm line, the steps of their path and the one thing to do next. The words come from the
  web's own eligibilityStage.ts, so the app and the site never disagree.
*/

import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import type { EligibilityStatusView } from "@/app/patient-dashboard/components/eligibilityStage";
import { Button, Steps, Text, space } from "@m/kit";
import { appPathFor } from "@m/lib/links";

export function EligibilityStatus({ status }: { status: EligibilityStatusView }) {
  const { action } = status;
  return (
    <View style={styles.wrap}>
      <View style={styles.words}>
        <Text variant="bodyStrong" tone="ink">{status.title}</Text>
        <Text variant="small">{status.text}</Text>
      </View>
      <Steps steps={status.steps} current={status.currentIndex} label="Your path" />
      {action ? (
        <Button
          kind={action.filled ? "main" : "quiet"}
          full={action.filled}
          label={action.label}
          onPress={() => router.push(appPathFor(action.href))}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  words: { gap: space.xs },
});
