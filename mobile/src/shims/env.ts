/** Native stand-in for src/config/env.ts: the API base URL comes from the app config (app.config.ts). */
import Constants from "expo-constants";

const withoutTrailingSlash = (url: string) => url.replace(/\/+$/, "");
const extra = (Constants.expoConfig?.extra ?? {}) as { apiBaseUrl?: string };

export const API_BASE_URL = withoutTrailingSlash(
  extra.apiBaseUrl || "https://wcsglsrjixfrobujchen.supabase.co/functions/v1",
);

/** The web's Firebase web-app settings are not used: the app signs in with native Firebase. */
export const FIREBASE_CONFIG = { apiKey: "", authDomain: "", projectId: "", appId: "" };
