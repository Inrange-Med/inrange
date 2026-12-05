import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { Button, Text, Wordmark, color, space } from "@m/kit";
import { clearSession, getAccessToken } from "@/lib/session/authSession";
import { logout } from "@/services/authService";

const KEY = "inrange_app_lock";
let lockEnabled = false;

/** Whether the patient turned on Face ID / fingerprint lock (Profile). */
export async function readAppLock() {
  lockEnabled = (await SecureStore.getItemAsync(KEY).catch(() => null)) === "1";
  return lockEnabled;
}
export async function setAppLock(on: boolean) {
  if (on) {
    const ok = await LocalAuthentication.authenticateAsync({ promptMessage: "Turn on the inrange lock" });
    if (!ok.success) return false;
  }
  lockEnabled = on;
  await SecureStore.setItemAsync(KEY, on ? "1" : "0");
  return true;
}

/**
 * Covers the app when it leaves the screen, so the app switcher never shows health records
 * (failure mode 7), and, if the patient turned it on, asks for Face ID / fingerprint on return after a
 * minute away (failure mode 8).
 */
export function AppLock({ children }: { children: ReactNode }) {
  // covered until the lock setting is read, so Home never shows for a frame before the lock
  const [covered, setCovered] = useState(true);
  const [locked, setLocked] = useState(false);
  const leftAt = useRef<number | null>(null);

  useEffect(() => {
    readAppLock().then((on) => {
      setLocked(on && Boolean(getAccessToken()));
      setCovered(false);
    });
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        setCovered(false);
        if (lockEnabled && getAccessToken() && leftAt.current && Date.now() - leftAt.current > 60_000) setLocked(true);
        leftAt.current = null;
      } else {
        setCovered(true);
        if (!leftAt.current) leftAt.current = Date.now();
      }
    });
    return () => sub.remove();
  }, []);

  const unlock = async () => {
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: "Unlock inrange", fallbackLabel: "Use passcode" });
    if (result.success) {
      setLocked(false);
      return;
    }
    // the phone has no screen lock or biometrics any more: the lock cannot work, so it turns itself off
    // instead of locking the patient out for good (found in review)
    if (!result.success && ["not_enrolled", "passcode_not_set", "not_available"].includes(result.error)) {
      lockEnabled = false;
      await SecureStore.setItemAsync(KEY, "0").catch(() => {});
      setLocked(false);
    }
  };
  // the way out when unlocking keeps failing: sign out on this phone (the account and its data stay safe)
  const signOut = () => {
    const token = getAccessToken();
    if (token) logout(token);
    setLocked(false);
    clearSession();
  };

  useEffect(() => {
    if (locked) unlock();
  }, [locked]);

  return (
    <View style={{ flex: 1 }}>
      {children}
      {covered || locked ? (
        <View style={styles.cover} accessibilityViewIsModal={locked}>
          <Wordmark height={30} />
          {locked ? (
            <View style={styles.lock}>
              <Text variant="body" style={{ textAlign: "center" }}>inrange is locked.</Text>
              <Button label="Unlock" onPress={unlock} />
              <Button kind="quiet" label="Sign out" onPress={signOut} accessibilityHint="Signs out on this phone. Sign in again with your mobile number." />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFillObject, backgroundColor: color.bg, alignItems: "center", justifyContent: "center", gap: space.xl, padding: space.xl },
  lock: { alignSelf: "stretch", gap: space.lg },
});
