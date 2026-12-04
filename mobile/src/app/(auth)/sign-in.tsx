import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { errorMessage } from "@/lib/http/apiClient";
import { takeSessionEndedNotice } from "@/lib/session/authSession";
import { sendOtp } from "@/services/authService";
import { Button, Headline, Notice, PhoneField, Screen, Text, Wordmark, color, space } from "@m/kit";

const SITE = "https://inrangemed.com";

/** Sign in, step 1: the mobile number. The code goes by SMS (Firebase) or, for test numbers, from the API. */
export default function SignIn() {
  const [mobile, setMobile] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // signed out by the server (expired or revoked): say so once, or the patient wonders why they are back here
  const [ended] = useState(takeSessionEndedNotice);
  const valid = /^[6-9]\d{9}$/.test(mobile);

  const send = async () => {
    if (!valid) {
      setError("Enter your 10-digit mobile number, starting with 6, 7, 8 or 9.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const hint = await sendOtp(mobile);
      router.push({ pathname: "/code", params: { mobile, hint: hint ?? "" } });
    } catch (caught) {
      setError(errorMessage(caught, "The code could not be sent. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen back={false} footer={<Button label="Send code" busy={busy} disabled={!valid} onPress={send} testID="send-code" />}>
      <View style={styles.top}>
        <Wordmark height={30} />
      </View>
      {ended ? (
        <View style={styles.notice}>
          <Notice tone="info" title="You were signed out" body="For your privacy, sign in again to continue." />
        </View>
      ) : null}
      <Headline first="see what's in range." second="and what isn't." />
      <Text variant="body">Sign in with your mobile number. We text you a 6-digit code.</Text>
      <PhoneField value={mobile} onChange={(v) => { setMobile(v); setError(null); }} error={error} onSubmit={send} />
      <Text variant="small" tone="ink3">
        By continuing you agree to our{" "}
        <Text variant="small" style={styles.link} accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/terms/`)}>Terms</Text> and{" "}
        <Text variant="small" style={styles.link} accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/privacy/`)}>Privacy notice</Text>. inrange is for adults 18 and over.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { paddingTop: space.xl, paddingBottom: space.xxl },
  notice: { paddingBottom: space.lg },
  link: { color: color.ink, textDecorationLine: "underline" },
});
