import * as Updates from "expo-updates";
import { useEffect, useState, type ReactNode } from "react";
import { Linking, Platform, StyleSheet, View } from "react-native";
import { Button, Text, Wordmark, color, space } from "@m/kit";
import { fetchRemoteConfig, isOutdated } from "./remoteConfig";

// the App Store link is set in public/app-config.json (iosStoreUrl) once the app has its store id
const storeUrl = (iosStoreUrl?: string) =>
  Platform.OS === "ios" ? iosStoreUrl || "itms-apps://apps.apple.com/in/search?term=inrange" : "market://details?id=com.inrangemed.app";

/**
 * On launch: applies a downloaded over-the-air fix on the next start (never mid-session), and blocks
 * a build older than the minimum version with one clear way forward (failure mode 13).
 */
export function UpdateGate({ children }: { children: ReactNode }) {
  const [blocked, setBlocked] = useState<string | null>(null);
  const [iosUrl, setIosUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    fetchRemoteConfig().then((config) => {
      setIosUrl(config.iosStoreUrl);
      if (isOutdated(config.minVersion)) setBlocked(config.message ?? "This version of inrange is out of date. Update it to keep using your care plan.");
    });
    if (!__DEV__ && Updates.isEnabled) {
      Updates.checkForUpdateAsync()
        .then((check) => (check.isAvailable ? Updates.fetchUpdateAsync() : null))
        .catch(() => {});
    }
  }, []);

  if (!blocked) return <>{children}</>;
  return (
    <View style={styles.page}>
      <Wordmark height={30} />
      <Text variant="title">update inrange.</Text>
      <Text variant="body">{blocked}</Text>
      <Button label="Update now" onPress={() => Linking.openURL(storeUrl(iosUrl))} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.bg, padding: space.xl, justifyContent: "center", gap: space.lg },
});
