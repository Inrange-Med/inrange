import { StyleSheet, View } from "react-native";
import { Text } from "./Text";
import { color, space } from "./theme";

type Step = { label: string; when?: string | null };

const SPOKEN = { done: "done", now: "now", later: "to come" } as const;

/**
 * A status, step by step (the web's StatusTracker and Care StepLine): done steps a solid ink bar, the
 * one happening now a thicker green bar, the rest hairlines, and ONE line under them naming where things
 * stand ("Step 2 of 5: Collector assigned"). Five labels under five bars had to shrink to fit a phone
 * ("Collector assigned" at about 6 sp, found in design review), so only the current one is written out.
 * Screen readers hear the whole line once: "Blood test status: Booked, done. Collector assigned, now..."
 * `caption={false}` where the screen already names the step (onboarding's chapter pill).
 */
export function Steps({ steps, current, label, caption = true }: { steps: Step[]; current: number; label: string; caption?: boolean }) {
  const stateOf = (i: number) => (i < current ? "done" : i === current ? "now" : "later");
  const spoken = steps.map((step, i) => `${step.label}${step.when ? ` ${step.when}` : ""}, ${SPOKEN[stateOf(i)]}`).join(". ");
  const now = steps[Math.min(current, steps.length - 1)];
  const finished = current >= steps.length;
  return (
    <View style={styles.wrap} accessible accessibilityLabel={`${label}: ${spoken}.`}>
      <View style={styles.row}>
        {steps.map((step, i) => {
          const state = stateOf(i);
          return <View key={step.label} style={[styles.bar, state === "done" && styles.done, state === "now" && styles.now]} />;
        })}
      </View>
      {caption && now ? (
        <Text variant="small" tone="ink3" numberOfLines={2}>
          {finished ? "All steps done" : `Step ${current + 1} of ${steps.length}: `}
          {finished ? null : <Text variant="smallStrong">{now.label}</Text>}
          {!finished && now.when ? `, ${now.when}` : null}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm, paddingVertical: space.xs },
  row: { flexDirection: "row", gap: 6, alignItems: "center" },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: color.hair2 },
  done: { backgroundColor: color.ink },
  now: { height: 6, borderRadius: 3, backgroundColor: color.green },
});
