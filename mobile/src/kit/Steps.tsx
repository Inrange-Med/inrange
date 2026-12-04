import { StyleSheet, View } from "react-native";
import { Text } from "./Text";
import { color, space } from "./theme";

type Step = { label: string; when?: string | null };

const SPOKEN = { done: "done", now: "now", later: "to come" } as const;

/**
 * A status, step by step (the web's StatusTracker and Care StepLine): done steps a solid ink bar, the
 * one happening now a thicker green bar, the rest hairlines, each with its name (and date) under it.
 * Screen readers hear the whole line once: "Blood test status: Booked, done. Collector assigned, now..."
 */
export function Steps({ steps, current, label }: { steps: Step[]; current: number; label: string }) {
  const stateOf = (i: number) => (i < current ? "done" : i === current ? "now" : "later");
  const spoken = steps.map((step, i) => `${step.label}${step.when ? ` ${step.when}` : ""}, ${SPOKEN[stateOf(i)]}`).join(". ");
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${spoken}.`}>
      {steps.map((step, i) => {
        const state = stateOf(i);
        return (
          <View key={step.label} style={styles.step}>
            <View style={[styles.bar, state === "done" && styles.done, state === "now" && styles.now]} />
            {/* one line, never broken mid-word ("Measureme / nts" on a 360 dp phone): it shrinks a little instead */}
            <Text
              variant="small"
              tone={state === "later" ? "ink3" : "ink"}
              style={[styles.label, state === "now" && styles.nowLabel]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {step.label}
            </Text>
            {step.when ? <Text variant="small" tone="ink3" style={styles.label}>{step.when}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 6, paddingVertical: space.xs },
  step: { flex: 1, gap: 6 },
  bar: { height: 4, borderRadius: 2, backgroundColor: color.hair2, marginTop: 1 },
  done: { backgroundColor: color.ink },
  now: { height: 6, marginTop: 0, backgroundColor: color.green },
  label: { fontSize: 12, lineHeight: 15 },
  nowLabel: { fontFamily: "InrangeText-SemiBold" },
});
