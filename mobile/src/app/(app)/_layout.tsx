import { Redirect, Stack } from "expo-router";
import { useSession } from "@m/lib/useSession";
import { color } from "@m/kit";

/** Everything a patient sees after sign-in. No session: back to sign-in (a 401 anywhere also lands here). */
export default function SignedInLayout() {
  const session = useSession();
  if (!session.token) return <Redirect href="/sign-in" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }} />;
}
