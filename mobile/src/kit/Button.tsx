import * as Haptics from "expo-haptics";
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps } from "react-native";
import { Text } from "./Text";
import { color, font, radius, TAP } from "./theme";

type Kind = "main" | "ghost" | "quiet" | "danger";

/**
 * Buttons. `main` is the kit's green pill with dark green lowercase text: one per screen. `ghost` is a
 * white pill with a hairline; `quiet` is text only; `danger` is for leaving a call or deleting an account.
 * While `busy` the button keeps its size, shows a spinner and cannot be pressed twice (no double payments).
 */
export function Button({
  label,
  kind = "main",
  busy = false,
  disabled,
  full = true,
  onPress,
  accessibilityHint,
  testID,
}: {
  label: string;
  kind?: Kind;
  busy?: boolean;
  disabled?: boolean;
  full?: boolean;
  onPress?: PressableProps["onPress"];
  accessibilityHint?: string;
  testID?: string;
}) {
  const off = disabled || busy;
  const fg = kind === "main" ? color.greenInk : kind === "danger" ? color.paper : color.ink;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy }}
      disabled={off}
      onPress={(event) => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress?.(event);
      }}
      style={({ pressed }) => [
        styles.base,
        full && styles.full,
        kind === "main" && { backgroundColor: off && !busy ? color.bg2 : color.green },
        kind === "ghost" && styles.ghost,
        kind === "quiet" && styles.quiet,
        kind === "danger" && { backgroundColor: off && !busy ? color.bg2 : color.high },
        kind === "ghost" && off && !busy && { opacity: 0.5 },
        pressed && !off && { transform: [{ scale: 0.97 }], opacity: 0.92 },
      ]}
    >
      <View style={styles.row}>
        {busy ? <ActivityIndicator color={fg} /> : null}
        <Text
          variant="bodyStrong"
          style={{
            color: (kind === "main" || kind === "danger") && off && !busy ? color.ink3 : fg,
            fontFamily: font.semibold,
          }}
        >
          {/* lowercased here, never with textTransform: Android measures the text before the transform and
              clips it ("join now" showed as "join", found on the emulator, 4 Dec 2026) */}
          {kind === "main" ? label.toLowerCase() : label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 52, minWidth: TAP, paddingHorizontal: 24, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  full: { alignSelf: "stretch" },
  ghost: { backgroundColor: color.paper, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: color.hair2 },
  quiet: { backgroundColor: "transparent", minHeight: TAP, paddingHorizontal: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
});
