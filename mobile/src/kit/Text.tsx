import { Children } from "react";
import { Text as RNText, type TextProps } from "react-native";
import { color, type } from "./theme";

type Variant = keyof typeof type;
type Tone = "ink" | "ink2" | "ink3" | "soft" | "green" | "high" | "border" | "onDark";

const tones: Record<Tone, string> = {
  ink: color.ink,
  ink2: color.ink2,
  ink3: color.ink3,
  soft: color.headSoft,
  green: color.greenText,
  high: color.high,
  border: color.borderText,
  onDark: color.onDark,
};

/**
 * All text in the app. Labels (`label`) are the kit's bold caps; every other variant keeps the case it
 * is given. Dynamic Type and Android font scale apply, capped at 1.6x so layouts hold.
 */
export function Text({
  variant = "body",
  tone,
  style,
  ...rest
}: TextProps & { variant?: Variant; tone?: Tone }) {
  const t = tone ?? (variant === "label" ? "ink3" : variant === "body" || variant === "small" ? "ink2" : "ink");
  // labels are capitalised in code, never with textTransform: Android measures text before the transform,
  // and wider capitals then get clipped (the same bug cut "join now" to "join")
  const children =
    variant === "label"
      ? Children.map(rest.children, (child) => (typeof child === "string" ? child.toUpperCase() : child))
      : rest.children;
  return (
    <RNText maxFontSizeMultiplier={1.6} {...rest} style={[type[variant], { color: tones[t] }, style]}>
      {children}
    </RNText>
  );
}

/** The kit's two-tone headline: lowercase, first part ink, the rest soft grey, ending with a full stop. */
export function Headline({ first, second, size = "title" }: { first: string; second?: string; size?: "title" | "section" }) {
  return (
    <Text variant={size} accessibilityRole="header">
      {first.toLowerCase()}
      {second ? <Text variant={size} tone="soft">{` ${second.toLowerCase()}`}</Text> : null}
    </Text>
  );
}
