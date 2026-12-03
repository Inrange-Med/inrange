import { Redirect, Stack } from "expo-router";
import { useSession } from "@m/lib/useSession";
import { color } from "@m/kit";

export default function AuthLayout() {
  const session = useSession();
  if (session.token) return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }} />;
}
