/**
 * Native stand-in for src/lib/auth/firebasePhone.ts, with the same three functions, so the web's
 * authService runs unchanged. Firebase proves the phone number natively (silent push on iOS, Play
 * Integrity on Android; no reCAPTCHA), then the backend trades Firebase's ID token for its own session.
 * Until inrange's Firebase config files are in the build (app.config.ts: hasFirebase), the API's own
 * code path is used, as the web does when Firebase is not configured.
 */
import Constants from "expo-constants";

type Confirmation = { confirm: (code: string) => Promise<{ user: { getIdToken: () => Promise<string> } } | null> };

const hasFirebase = Boolean((Constants.expoConfig?.extra as { hasFirebase?: boolean } | undefined)?.hasFirebase);
let pending: { mobile: string; confirmation: Confirmation } | null = null;
/** Firebase's proof of this number, kept briefly so a failed backend step can be retried with the same code. */
let proven: { mobile: string; idToken: string; at: number } | null = null;
const PROVEN_MS = 10 * 60 * 1000;

function auth() {
  // required lazily: the native module exists only in builds made with the config files
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require("@react-native-firebase/auth");
  return mod.getAuth ? mod.getAuth() : mod.default();
}

export function warmFirebaseSignIn(): void {}

export async function sendFirebaseCode(mobile: string): Promise<void> {
  proven = null;
  if (!hasFirebase) throw new Error("Sign-in by SMS is not set up in this build yet. Use the test number, or try again after the next update.");
  const confirmation = (await auth().signInWithPhoneNumber(`+91${mobile}`)) as Confirmation;
  pending = { mobile, confirmation };
}

/** The Firebase ID token for a code Firebase sent, or null when the code came from the API. */
export async function confirmFirebaseCode(mobile: string, code: string): Promise<string | null> {
  if (proven && proven.mobile === mobile && Date.now() - proven.at < PROVEN_MS) return proven.idToken;
  if (!pending || pending.mobile !== mobile) return null;
  try {
    const credential = await pending.confirmation.confirm(code);
    if (!credential) throw new Error("That code did not work. Check it and try again.");
    const idToken = await credential.user.getIdToken();
    pending = null;
    proven = { mobile, idToken, at: Date.now() };
    // Firebase keeps no session: the backend's token is the only one (as on the web)
    auth().signOut().catch(() => {});
    return idToken;
  } catch (caught) {
    const codeName = String((caught as { code?: string }).code ?? "");
    if (codeName.includes("invalid-verification-code")) throw new Error("That code did not work. Check it and try again.");
    if (codeName.includes("session-expired") || codeName.includes("code-expired")) throw new Error("This code has expired. Ask for a new one.");
    throw caught;
  }
}
