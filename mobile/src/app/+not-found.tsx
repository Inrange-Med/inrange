import { Redirect } from "expo-router";

/** A link to a screen the app does not have opens Home, never a dead screen. */
export default function NotFound() {
  return <Redirect href="/" />;
}
