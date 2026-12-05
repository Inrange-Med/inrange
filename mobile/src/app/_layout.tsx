import * as Sentry from "@sentry/react-native";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { loadSession } from "@/lib/session/authSession";
import { color } from "@m/kit";
import { initMonitoring } from "@m/lib/monitoring";
import { AppLock } from "@m/lib/AppLock";
import { UpdateGate } from "@m/lib/UpdateGate";
import { installSignOutReset } from "@m/lib/signOutReset";

installSignOutReset();

SplashScreen.preventAutoHideAsync().catch(() => {});
initMonitoring();

function RootLayout() {
  const [fontsReady] = useFonts({
    "InrangeText-Regular": require("../../assets/fonts/InrangeText-Regular.ttf"),
    "InrangeText-SemiBold": require("../../assets/fonts/InrangeText-SemiBold.ttf"),
    "InrangeText-Bold": require("../../assets/fonts/InrangeText-Bold.ttf"),
  });
  const [sessionReady, setSessionReady] = useState(false);

  useEffect(() => {
    loadSession().finally(() => setSessionReady(true));
  }, []);

  const ready = fontsReady && sessionReady;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <KeyboardProvider>
        <StatusBar style="dark" />
        <UpdateGate>
          <AppLock>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }} />
          </AppLock>
        </UpdateGate>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default Sentry.wrap(RootLayout);
