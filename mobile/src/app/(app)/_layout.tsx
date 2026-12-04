import { Redirect, Stack } from "expo-router";
import { useEffect } from "react";
import { clearSession } from "@/lib/session/authSession";
import { useSession } from "@m/lib/useSession";
import { color } from "@m/kit";

/** Everything a patient sees after sign-in. No session: back to sign-in (a 401 anywhere also lands here). */
export default function SignedInLayout() {
  const session = useSession();
  // a staff session (from an older build or a role change) never opens the patient app
  const staff = Boolean(session.token && session.user && session.user.role !== "PATIENT");
  useEffect(() => {
    if (staff) clearSession();
  }, [staff]);
  if (!session.token) return <Redirect href="/sign-in" />;
  if (staff) return null;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }} />;
}
