import { useEffect, useRef } from "react";
import { ActivityIndicator, Animated, StyleSheet, View } from "react-native";
import { Button } from "./Button";
import { Text } from "./Text";
import { color, radius, space } from "./theme";

/** An inline message that names what went wrong and what to do (founder rule: never a raw error). */
export function Notice({ tone = "info", title, body, action, onAction }: { tone?: "info" | "error" | "ok"; title: string; body?: string; action?: string; onAction?: () => void }) {
  const bar = tone === "error" ? color.high : tone === "ok" ? color.ok : color.ink3;
  return (
    <View style={[styles.notice, { borderLeftColor: bar }]} accessibilityRole={tone === "error" ? "alert" : undefined} accessibilityLiveRegion="polite">
      <Text variant="bodyStrong">{title}</Text>
      {body ? <Text variant="small">{body}</Text> : null}
      {action && onAction ? <Button kind="quiet" full={false} label={action} onPress={onAction} /> : null}
    </View>
  );
}

/** Nothing here yet: one sentence on why, and the next step if there is one. */
/** `main`: the action is the screen's one main step (green), when nothing else on the screen is. */
export function Empty({ title, body, action, onAction, main = false }: { title: string; body?: string; action?: string; onAction?: () => void; main?: boolean }) {
  return (
    <View style={styles.empty}>
      <Text variant="cardTitle" style={styles.center}>{title}</Text>
      {body ? <Text variant="small" style={styles.center}>{body}</Text> : null}
      {action && onAction ? <View style={{ marginTop: space.md, alignSelf: "stretch" }}><Button kind={main ? "main" : "ghost"} label={action} onPress={onAction} /></View> : null}
    </View>
  );
}

/** Loading placeholder blocks that pulse gently (reduced to still when Reduce Motion is on). */
export function Skeleton({ height = 72, width = "100%" as const }: { height?: number; width?: `${number}%` | number }) {
  const pulse = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }), Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: true })]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View accessibilityLabel="Loading" style={{ height, width, borderRadius: radius.card, backgroundColor: color.paper, opacity: pulse }} />;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <View style={styles.spinner} accessibilityLabel={label}>
      <ActivityIndicator color={color.ink} />
    </View>
  );
}

/** A status word in the kit's colours: in range (green), borderline (amber), high or low (red), or neutral. */
export function StatusPill({ label, tone = "neutral" }: { label: string; tone?: "ok" | "border" | "high" | "neutral" }) {
  const map = { ok: [color.greenWash, color.greenText], border: ["#F6EBD8", color.borderText], high: ["#F6E1DC", color.high], neutral: [color.bg, color.ink2] } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[styles.status, { backgroundColor: bg }]}>
      <Text variant="label" style={{ color: fg }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { backgroundColor: color.paper, borderRadius: 14, padding: space.lg, gap: 4, borderLeftWidth: 4 },
  empty: { alignItems: "center", paddingVertical: space.xxxl, paddingHorizontal: space.xl, gap: space.sm },
  center: { textAlign: "center" },
  spinner: { paddingVertical: space.xxxl, alignItems: "center" },
  status: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill },
});
