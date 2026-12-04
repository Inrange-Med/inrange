/**
 * Native stand-in for src/lib/session/authSession.ts, with the same functions and behaviour.
 * The token lives in the iOS Keychain / Android Keystore (expo-secure-store), never in plain storage.
 * The web's functions are synchronous, so the session is read once at launch (loadSession) and held in
 * memory; every change is written through to secure storage.
 */
import { File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";

export type UserRole = "PATIENT" | "DOCTOR" | "ADMIN" | "COACH" | "SALES" | "OPS";
export type Desk = "BLOOD_TESTS" | "CONSULTATIONS" | "MEDICINE";

type SessionUser = {
  userId: number | null;
  role: UserRole;
  fullName: string;
  mobile: string;
  desks?: Desk[];
};

const KEYS = { accessToken: "inrange_auth_token", user: "inrange_user" } as const;
const STORE_OPTS: SecureStore.SecureStoreOptions = {
  // readable only while the phone is unlocked, never synced to iCloud or another device
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

let token: string | null = null;
let user: SessionUser | null = null;
const listeners = new Set<() => void>();
const announce = () => listeners.forEach((listener) => listener());

/** Reads the stored session once, before the first screen renders. */
export async function loadSession() {
  // iOS keeps Keychain items after the app is deleted: a fresh install must never open a previous
  // patient's account (a reinstall, or a phone handed on). The sandbox marker goes with the app.
  try {
    const marker = new File(Paths.document, ".inrange-installed");
    if (!marker.exists) {
      await SecureStore.deleteItemAsync(KEYS.accessToken, STORE_OPTS).catch(() => {});
      await SecureStore.deleteItemAsync(KEYS.user, STORE_OPTS).catch(() => {});
      marker.create();
    }
  } catch {
    // no marker possible: keep going; the server still checks every session
  }
  try {
    token = await SecureStore.getItemAsync(KEYS.accessToken, STORE_OPTS);
    const raw = await SecureStore.getItemAsync(KEYS.user, STORE_OPTS);
    user = raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    token = null;
    user = null;
  }
  if (!token) user = null;
}

export function subscribeToSession(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function decodeTokenPayload(value: string): Record<string, unknown> {
  try {
    const payload = value.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(globalThis.atob(payload)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

const persist = () => {
  if (token) SecureStore.setItemAsync(KEYS.accessToken, token, STORE_OPTS).catch(() => {});
  else SecureStore.deleteItemAsync(KEYS.accessToken, STORE_OPTS).catch(() => {});
  if (user) SecureStore.setItemAsync(KEYS.user, JSON.stringify(user), STORE_OPTS).catch(() => {});
  else SecureStore.deleteItemAsync(KEYS.user, STORE_OPTS).catch(() => {});
};

export function getAccessToken(): string | null {
  return token;
}

export function getSessionUser(): SessionUser | null {
  return user;
}

export function isSignedIn(): boolean {
  return Boolean(token);
}

export function saveSession(params: {
  accessToken: string;
  refreshToken?: string | null;
  mobile: string;
  user?: { id?: number | string; userId?: number | string; fullName?: string; name?: string; desks?: Desk[] } | null;
}): SessionUser {
  const claims = decodeTokenPayload(params.accessToken);
  const claimed = String(claims.role ?? "").toUpperCase();
  const role: UserRole = (["DOCTOR", "ADMIN", "COACH", "SALES", "OPS"] as const).includes(claimed as never)
    ? (claimed as UserRole)
    : "PATIENT";
  const rawId = params.user?.userId ?? params.user?.id ?? claims.userId ?? claims.id ?? claims.sub;
  const next: SessionUser = {
    userId: rawId != null && !Number.isNaN(Number(rawId)) ? Number(rawId) : null,
    role,
    fullName: String(params.user?.fullName ?? params.user?.name ?? claims.name ?? claims.fullName ?? ""),
    mobile: params.mobile,
    desks: params.user?.desks ?? [],
  };
  token = params.accessToken;
  user = next;
  persist();
  announce();
  return next;
}

export function updateSessionUser(changes: Partial<SessionUser>) {
  if (!user) return;
  user = { ...user, ...changes };
  persist();
  announce();
}

/** Signs out on this phone: the token and every cached record go (failure mode 1 in the plan). */
export function clearSession(reason?: "ended") {
  endedNotice = reason === "ended";
  token = null;
  user = null;
  persist();
  announce();
}

let endedNotice = false;

/** True once after the server ended the session (expired, revoked or signed out elsewhere), so sign-in can say why. */
export function takeSessionEndedNotice(): boolean {
  const shown = endedNotice;
  endedNotice = false;
  return shown;
}

export function homePathFor(role: UserRole) {
  return role === "PATIENT" ? "/patient-dashboard" : "/";
}
