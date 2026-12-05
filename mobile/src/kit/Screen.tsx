import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { KeyboardAvoidingView, KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { Text } from "./Text";
import { color, space, TAP } from "./theme";

/**
 * Every screen: sage page, safe areas, a back button when there is somewhere to go back to, a title,
 * pull to refresh when the screen loads data, and the keyboard never covering the field in use.
 */
export function Screen({
  title,
  subtitle,
  back = true,
  onRefresh,
  footer,
  children,
  scroll = true,
  right,
  testID,
  onBack,
}: {
  title?: string;
  subtitle?: string;
  back?: boolean;
  onRefresh?: () => Promise<unknown> | void;
  footer?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  right?: ReactNode;
  testID?: string;
  /** a screen with steps of its own (onboarding, a booking): Back goes one step back instead of leaving */
  onBack?: () => void;
}) {
  const [refreshing, setRefreshing] = useState(false);
  const [footerHeight, setFooterHeight] = useState(0);
  // opened straight from a link (nothing underneath), Back goes Home: iPhones have no system back button,
  // so a screen without one is a dead end (found in design review on the booking and delete screens)
  const hasHistory = router.canGoBack();
  const canGoBack = !!onBack || back;
  const goBack = onBack ?? (() => (hasHistory ? router.back() : router.replace("/")));
  const head = (
    <View style={styles.head}>
      <View style={styles.bar}>
        {canGoBack ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} onPress={goBack} style={styles.back}>
            <Svg width={11} height={18} viewBox="0 0 11 18">
              <Path d="M9.5 1.5L2 9l7.5 7.5" stroke={color.ink} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Pressable>
        ) : (
          <View />
        )}
        {right}
      </View>
      {title ? <Text variant="title" accessibilityRole="header" testID="screen-title">{title}</Text> : null}
      {subtitle ? <Text variant="body">{subtitle}</Text> : null}
    </View>
  );
  const refresh = onRefresh
    ? (
        <RefreshControl
          refreshing={refreshing}
          tintColor={color.ink}
          onRefresh={async () => {
            setRefreshing(true);
            try {
              await onRefresh();
            } finally {
              setRefreshing(false);
            }
          }}
        />
      )
    : undefined;
  return (
    <SafeAreaView style={styles.page} edges={["top", "left", "right"]} testID={testID}>
      {/* react-native-keyboard-controller: Android draws edge to edge, where React Native's own keyboard view
          either left the footer button under the keyboard or kept an empty band after it closed (both found
          on the emulator, 4 Dec 2026) */}
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        {scroll ? (
          // the field being typed in scrolls clear of the footer button as well as the keyboard (the Email field
          // sat under "continue" in onboarding, found in design review)
          <KeyboardAwareScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            refreshControl={refresh}
            bottomOffset={footerHeight + space.lg}
          >
            {head}
            {children}
          </KeyboardAwareScrollView>
        ) : (
          <View style={[styles.content, styles.fill]}>
            {head}
            {children}
          </View>
        )}
        {footer ? (
          <SafeAreaView edges={["bottom"]} style={styles.footer} onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}>
            {/* clear of the gesture bar and the iPhone home indicator, not touching them */}
            <View style={styles.footerInner}>{footer}</View>
          </SafeAreaView>
        ) : (
          <SafeAreaView edges={["bottom"]} />
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.bg },
  fill: { flex: 1 },
  content: { paddingHorizontal: space.xl, paddingBottom: space.xxxl, gap: space.md },
  head: { gap: space.sm, paddingBottom: space.md },
  bar: { minHeight: TAP, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  back: { width: TAP, height: TAP, marginLeft: -12, alignItems: "center", justifyContent: "center" },
  footer: { paddingHorizontal: space.xl, paddingTop: space.md, backgroundColor: color.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hair },
  footerInner: { paddingBottom: space.md },
});
