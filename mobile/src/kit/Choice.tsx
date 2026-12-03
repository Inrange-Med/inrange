import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Text } from "./Text";
import { color, radius, space, TAP } from "./theme";

/**
 * One answer in a list (the web's AnswerOptions and the consent ticks): a white row with the answer and
 * a mark at the end, round for one answer, a rounded square for many. The whole row is the target
 * (at least 56 points); screen readers hear a radio or a checkbox and whether it is chosen.
 * `children` sits under the label (a consent's "read more" link, a price).
 */
export function Choice({
  label,
  detail,
  selected,
  multi = false,
  disabled = false,
  onPress,
  children,
  testID,
}: {
  label: string;
  detail?: string;
  selected: boolean;
  multi?: boolean;
  disabled?: boolean;
  onPress: () => void;
  children?: ReactNode;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole={multi ? "checkbox" : "radio"}
      accessibilityLabel={[label, detail].filter(Boolean).join(". ")}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [styles.choice, selected && styles.choiceOn, disabled && styles.off, pressed && !selected && { backgroundColor: color.bg2 }]}
    >
      <View style={styles.words}>
        <Text variant="bodyStrong">{label}</Text>
        {detail ? <Text variant="small" tone="ink3">{detail}</Text> : null}
        {children}
      </View>
      <View style={[styles.mark, multi ? styles.square : styles.round, selected && styles.markOn]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {selected ? (
          <Svg width={12} height={12} viewBox="0 0 12 12">
            <Path d="M2 6.5l2.6 2.6L10 3.5" stroke={color.paper} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        ) : null}
      </View>
    </Pressable>
  );
}

/** A round 44-point button holding one glyph (minus, plus), named for screen readers by `label`. */
export function RoundButton({ glyph, label, disabled = false, onPress }: { glyph: string; label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [styles.roundButton, disabled && styles.off, pressed && !disabled && { backgroundColor: color.bg }]}
    >
      <Text variant="section">{glyph}</Text>
    </Pressable>
  );
}

/** Two to four options side by side in one pill (a unit, male or female). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | null;
  options: { value: T; label: string; spoken?: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.segments} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.spoken ?? option.label}
            accessibilityState={{ checked: on }}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onChange(option.value);
            }}
            style={[styles.segment, on && styles.segmentOn]}
          >
            <Text variant="smallStrong" tone={on ? "ink" : "ink3"}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  choice: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg, borderRadius: 16, backgroundColor: color.paper, borderWidth: 1.5, borderColor: color.paper },
  choiceOn: { borderColor: color.ink },
  off: { opacity: 0.45 },
  words: { flex: 1, gap: 2 },
  mark: { width: 24, height: 24, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: color.hair2, backgroundColor: color.paper },
  round: { borderRadius: 12 },
  square: { borderRadius: 7 },
  markOn: { backgroundColor: color.ink, borderColor: color.ink },
  roundButton: { width: TAP + 4, height: TAP + 4, borderRadius: (TAP + 4) / 2, alignItems: "center", justifyContent: "center", backgroundColor: color.paper, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: color.hair2 },
  segments: { flexDirection: "row", gap: space.xs, padding: space.xs, borderRadius: radius.pill, backgroundColor: color.bg },
  segment: { flex: 1, minHeight: TAP - 4, minWidth: TAP, paddingHorizontal: space.md, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: color.paper },
});
