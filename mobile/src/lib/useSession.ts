import { useSyncExternalStore } from "react";
import { getAccessToken, getSessionUser, subscribeToSession } from "@/lib/session/authSession";

let snapshot = { token: getAccessToken(), user: getSessionUser() };
const read = () => {
  const token = getAccessToken();
  const user = getSessionUser();
  if (token !== snapshot.token || user !== snapshot.user) snapshot = { token, user };
  return snapshot;
};

/** The signed-in person, re-rendering on sign-in, sign-out or a 401 anywhere in the app. */
export function useSession() {
  return useSyncExternalStore(subscribeToSession, read, read);
}
