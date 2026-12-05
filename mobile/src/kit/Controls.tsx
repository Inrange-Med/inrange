import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Switch, useWindowDimensions, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { RoundButton } from "./Choice";
import { Text } from "./Text";
import { color, font, radius, space, TAP } from "./theme";

/**
 * A choice among a few (plan length, a day, a time, a reason): a pill that turns ink when chosen.
 * Always at least 44 points tall; screen readers hear whether it is selected.
 */
export function Chip({
  label,
  sub,
  selected = false,
  disabled = false,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  /** a second, smaller line (the unit under a number) */
  sub?: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [label, sub].filter(Boolean).join(" ")}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [styles.chip, selected && styles.chipOn, disabled && styles.chipOff, pressed && !selected && { backgroundColor: color.bg }]}
    >
      <Text variant="smallStrong" style={{ color: selected ? color.paper : color.ink }}>{label}</Text>
      {sub ? <Text variant="small" style={{ color: selected ? color.paper : color.ink3, fontSize: 12, lineHeight: 15 }}>{sub}</Text> : null}
    </Pressable>
  );
}

/** A row with a switch that saves as it flips (reminders, consent, app lock). The whole row is the target. */
export function SwitchRow({
  title,
  detail,
  value,
  onChange,
  disabled = false,
  busy = false,
  last = false,
}: {
  title: string;
  detail?: string;
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /** a save is running: the row dims and ignores taps */
  busy?: boolean;
  last?: boolean;
}) {
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityHint={detail}
      accessibilityState={{ checked: value, disabled: off, busy }}
      disabled={off}
      onPress={() => onChange(!value)}
      style={[styles.switchRow, !last && styles.rowLine, off && { opacity: 0.55 }]}
    >
      <View style={styles.switchText}>
        <Text variant="bodyStrong">{title}</Text>
        {detail ? <Text variant="small" tone="ink3">{detail}</Text> : null}
      </View>
      <Switch
        value={value}
        disabled={off}
        onValueChange={onChange}
        // on is green (the iOS and Material convention); off on Android is Material 3's look, a dark thumb on a
        // light track, because a white thumb on a pale track vanished on the white card (design review). iOS
        // keeps its own off look: the white thumb carries a shadow there
        trackColor={{ true: color.green, false: color.hair2 }}
        thumbColor={Platform.OS === "android" ? (value ? color.paper : color.headSoft) : color.paper}
        ios_backgroundColor={color.hair2}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      />
    </Pressable>
  );
}

/** Fewer or more, from 0 up to `max` (a medicine's prescribed packs), with the kit's round buttons. */
export function Stepper({ value, max, label, disabled = false, onChange }: { value: number; max: number; label: string; disabled?: boolean; onChange: (next: number) => void }) {
  return (
    <View style={styles.stepper}>
      <RoundButton glyph={"\u2212"} label={`${label}, one fewer`} disabled={disabled || value <= 0} onPress={() => onChange(value - 1)} />
      <Text variant="bodyStrong" style={styles.stepValue} accessibilityLabel={`${label}: ${value}`}>{String(value)}</Text>
      <RoundButton glyph="+" label={`${label}, one more`} disabled={disabled || value >= max} onPress={() => onChange(value + 1)} />
    </View>
  );
}

/** Label and value pairs (a booking's When, Where, For...), one under another. */
export function Facts({ items }: { items: { label: string; value: string }[] }) {
  return (
    <View style={styles.facts}>
      {items.map((item) => (
        <View key={item.label} style={styles.fact} accessible accessibilityLabel={`${item.label}: ${item.value}`}>
          <Text variant="small" tone="ink3">{item.label}</Text>
          <Text variant="bodyStrong">{item.value}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * The inside of a Sheet that holds more than a line or two, or a form: it scrolls when tall, and lifts
 * above the keyboard so the field being typed in stays in view.
 */
export function SheetBody({ children }: { children: ReactNode }) {
  const { height } = useWindowDimensions();
  return (
    <KeyboardAvoidingView behavior="padding">
      <ScrollView style={{ maxHeight: height * 0.72 }} contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: TAP, minWidth: TAP, paddingHorizontal: space.lg, paddingVertical: 6, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: color.hair2, backgroundColor: color.paper, alignItems: "center", justifyContent: "center" },
  chipOn: { backgroundColor: color.ink, borderColor: color.ink },
  chipOff: { opacity: 0.4 },
  switchRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: color.hairCard },
  switchText: { flex: 1, gap: 2 },
  stepper: { flexDirection: "row", alignItems: "center", gap: space.sm },
  stepValue: { minWidth: 24, textAlign: "center", fontFamily: font.semibold, fontVariant: ["tabular-nums"] },
  facts: { gap: space.md },
  fact: { gap: 2 },
  // room on the right so the scroll bar never sits on a field's border (seen in Health profile)
  sheetBody: { gap: space.md, paddingBottom: space.sm, paddingRight: 6 },
});
