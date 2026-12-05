import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { Text, color } from "@m/kit";

/** A person's photo, or their initials on sage when there is none (the web's Avatar). Decorative: the name is beside it. */
export function Avatar({ name, src, size = 40 }: { name: string; src?: string | null; size?: number }) {
  const initials = name
    .replace(/^dr\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("")
    // "Dr. Ananya Iyer" made "AI", which reads as a bot (design review): one initial then
    .replace(/^AI$/, "A");
  const box = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.wrap, box]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {src ? (
        <Image source={{ uri: src }} style={box} contentFit="cover" />
      ) : (
        <Text variant="smallStrong" style={{ fontSize: Math.round(size * 0.38), lineHeight: Math.round(size * 0.5) }}>{initials || "?"}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: color.bg, alignItems: "center", justifyContent: "center", overflow: "hidden" },
});
