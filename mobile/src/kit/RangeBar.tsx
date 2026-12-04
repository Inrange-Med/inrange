import { StyleSheet, View } from "react-native";
import { Text } from "./Text";
import { StatusPill } from "./Feedback";
import { color } from "./theme";

/**
 * The kit's signature: a thin grey line, a pale green band for the healthy range and a dot for the
 * value. The dot is green only when the value is in range. Status words always sit beside the colour.
 */
export function RangeBar({ name, value, unit, low, high, min, max }: { name: string; value: number; unit: string; low: number; high: number; min: number; max: number }) {
  const span = max - min || 1;
  const at = (v: number) => `${Math.min(100, Math.max(0, ((v - min) / span) * 100))}%` as const;
  const inRange = value >= low && value <= high;
  const status = inRange ? "in range" : value > high ? "high" : "low";
  return (
    <View style={styles.row} accessible accessibilityLabel={`${name}, ${value} ${unit}, ${status}. Healthy range ${low} to ${high}.`}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{name}</Text>
          <Text variant="small" tone="ink3">{`${value} ${unit}`}</Text>
        </View>
        <StatusPill label={status} tone={inRange ? "ok" : "high"} />
      </View>
      <View style={styles.track}>
        <View style={styles.line} />
        <View style={[styles.band, { left: at(low), width: `${((Math.min(high, max) - Math.max(low, min)) / span) * 100}%` }]} />
        <View style={[styles.dot, { left: at(value), backgroundColor: inRange ? color.green : color.ink }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 10, paddingVertical: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  track: { height: 14, justifyContent: "center" },
  // the kit's thin grey line the whole scale sits on
  line: { position: "absolute", left: 0, right: 0, height: 2, borderRadius: 1, backgroundColor: color.hairCard },
  band: { position: "absolute", height: 8, borderRadius: 4, backgroundColor: color.greenWash },
  dot: { position: "absolute", width: 14, height: 14, marginLeft: -7, borderRadius: 7, borderWidth: 2, borderColor: color.paper },
});
