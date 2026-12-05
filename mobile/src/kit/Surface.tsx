import * as Haptics from "expo-haptics";
import { Pressable, StyleSheet, View, type ViewProps } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Text } from "./Text";
import { color, radius, space, TAP } from "./theme";

/** A white card on sage (kit: radius 22, flat, almost no shadow). */
export function Card({ style, children, ...rest }: ViewProps) {
  return (
    <View {...rest} style={[styles.card, style]}>
      {children}
    </View>
  );
}

export function Chevron({ tint = color.ink3 }: { tint?: string }) {
  return (
    <Svg width={8} height={14} viewBox="0 0 8 14" accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M1 1l6 6-6 6" stroke={tint} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * A row in a card: title, optional detail under it, optional value at the end and a chevron when it
 * opens something. The whole row is the tap target (at least 56 points tall).
 */
export function Row({
  title,
  detail,
  value,
  onPress,
  last,
  accessibilityHint,
  left,
}: {
  title: string;
  detail?: string;
  /** text at the end; a price with a genuine earlier price shows the cart's pattern: struck "was" above "now" */
  value?: string | { now: string; was: string };
  onPress?: () => void;
  last?: boolean;
  accessibilityHint?: string;
  left?: React.ReactNode;
}) {
  const body = (
    <View style={[styles.row, !last && styles.rowLine]}>
      {left}
      <View style={styles.rowText}>
        <Text variant="bodyStrong">{title}</Text>
        {detail ? <Text variant="small" tone="ink3">{detail}</Text> : null}
      </View>
      {typeof value === "string" ? (
        <Text variant="small" tone="ink2" style={styles.value}>{value}</Text>
      ) : value ? (
        <View style={styles.priceCol}>
          <Text variant="small" tone="ink3" style={styles.struck}>{value.was}</Text>
          <Text variant="smallStrong">{value.now}</Text>
        </View>
      ) : null}
      {onPress ? <Chevron /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, detail, typeof value === "string" ? value : value ? `${value.now}, was ${value.was}` : null].filter(Boolean).join(", ")}
      accessibilityHint={accessibilityHint}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [pressed && { backgroundColor: color.bg }]}
    >
      {body}
    </Pressable>
  );
}

/** The kit's numbered chapter pill: a black pill, the number in a white circle, a lowercase name. */
export function ChapterPill({ n, name }: { n: number; name: string }) {
  return (
    <View style={styles.pill} accessible accessibilityLabel={name}>
      <View style={styles.pillN}>
        <Text variant="label" style={styles.pillNText}>{String(n).padStart(2, "0")}</Text>
      </View>
      <Text variant="smallStrong" style={styles.pillName}>{name.toLowerCase()}</Text>
    </View>
  );
}

/** A small caps heading over a group of cards. */
export function SectionLabel({ children }: { children: string }) {
  return (
    <Text variant="label" style={styles.sectionLabel} accessibilityRole="header">
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.paper, borderRadius: radius.card, padding: space.xl, gap: space.md },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: color.hairCard },
  rowText: { flex: 1, gap: 2 },
  value: { maxWidth: "45%", textAlign: "right" },
  priceCol: { alignItems: "flex-end" },
  struck: { textDecorationLine: "line-through" },
  pill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, height: 32, paddingLeft: 4, paddingRight: 14, borderRadius: radius.pill, backgroundColor: color.ink },
  pillN: { width: 24, height: 24, borderRadius: 12, backgroundColor: color.paper, alignItems: "center", justifyContent: "center" },
  pillNText: { color: color.ink, letterSpacing: 0, fontSize: 11 },
  pillName: { color: color.paper },
  sectionLabel: { marginTop: space.xl, marginBottom: space.sm, marginLeft: 4, minHeight: 15 },
});

export const MIN_TAP = TAP;
