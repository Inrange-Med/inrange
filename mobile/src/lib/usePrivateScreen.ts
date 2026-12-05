import { usePreventScreenCapture } from "expo-screen-capture";
import { API_BASE_URL } from "@/config/env";

/**
 * Health screens (prescriptions, lab results, medicines) block screenshots and screen recording. The one
 * exception is the emulator test build, which talks to the Mac at 10.0.2.2 (a store build never can), so its
 * screens can be captured for design review. Constant per build, so the hook order never changes.
 */
const CAPTURE_ALLOWED = API_BASE_URL.startsWith("http://10.0.2.2");

export const usePrivateScreen: () => void = CAPTURE_ALLOWED ? () => {} : () => usePreventScreenCapture();
