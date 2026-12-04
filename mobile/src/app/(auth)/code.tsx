import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/http/apiClient";
import { clearSession, saveSession } from "@/lib/session/authSession";
import { logout, sendOtp, verifyOtp } from "@/services/authService";
import { Button, Notice, OtpField, Screen, Text } from "@m/kit";

const RESEND_AFTER = 30;

/** Sign in, step 2: the code. It checks itself as soon as all six digits are in. */
export default function Code() {
  const { mobile = "", hint } = useLocalSearchParams<{ mobile: string; hint?: string }>();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_AFTER);
  const checking = useRef(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const check = async (value: string) => {
    if (checking.current) return;
    checking.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await verifyOtp(mobile, value);
      const user = saveSession({ accessToken: result.accessToken, refreshToken: result.refreshToken, mobile, user: result.user });
      // this app is for patients; staff accounts work on the website (found in the production smoke test:
      // a doctor's login landed on a patient Home that could not load anything)
      if (user.role !== "PATIENT") {
        logout(result.accessToken);
        clearSession();
        setError("This app is for patients. Doctors and the care team sign in at inrangemed.com.");
        setCode("");
        return;
      }
      router.replace(result.nextScreen === "ONBOARDING" ? "/onboarding" : "/");
    } catch (caught) {
      setError(errorMessage(caught, "That code did not work. Check it and try again."));
      setCode("");
    } finally {
      checking.current = false;
      setBusy(false);
    }
  };

  const resend = async () => {
    setError(null);
    setWait(RESEND_AFTER);
    try {
      await sendOtp(mobile);
    } catch (caught) {
      setError(errorMessage(caught, "The code could not be sent. Try again in a minute."));
    }
  };

  const masked = `+91 ${mobile.slice(0, 5)} ${mobile.slice(5)}`;
  return (
    <Screen title="Enter the code" subtitle={`We sent a 6-digit code to ${masked}. It expires in 5 minutes.`} footer={<Button label="Continue" busy={busy} disabled={code.length < 6} onPress={() => check(code)} testID="verify-code" />}>
      {hint ? <Notice title={hint} /> : null}
      <OtpField
        value={code}
        error={error}
        onChange={(value) => {
          setCode(value);
          if (value.length === 6) check(value);
        }}
      />
      <Button kind="quiet" full={false} label={wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"} disabled={wait > 0} onPress={resend} />
      <Button kind="quiet" full={false} label="Change number" onPress={() => router.back()} />
      <Text variant="small" tone="ink3">Codes come by SMS from inrange. We never ask for this code on a call.</Text>
    </Screen>
  );
}
