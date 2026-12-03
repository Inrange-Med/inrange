import type { ReactNode } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "./Text";
import { color, radius, space } from "./theme";

/** A bottom sheet for a short decision (cancel a test, confirm a time). Tapping outside closes it. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.scrim} accessibilityLabel="Close" accessibilityRole="button" onPress={onClose} />
      <View style={styles.sheet} accessibilityViewIsModal>
        <View style={styles.grab} />
        <Text variant="section" accessibilityRole="header">{title}</Text>
        {children}
        <SafeAreaView edges={["bottom"]} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(17,17,17,0.35)" },
  sheet: { backgroundColor: color.paper, borderTopLeftRadius: radius.card + 6, borderTopRightRadius: radius.card + 6, padding: space.xl, gap: space.md },
  grab: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: color.hair2, marginBottom: space.sm },
});
