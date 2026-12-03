import * as Application from "expo-application";

/**
 * The app's remote switches, a small public file on the website (public/app-config.json):
 *   minVersion   older builds must update before they open (failure mode 13)
 *   off          features switched off without a release, e.g. ["video"] (the kill switch)
 * A failed fetch never blocks the app: the last good answer, else everything on.
 */
export type RemoteConfig = { minVersion: string; off: string[]; message?: string; iosStoreUrl?: string };
const URL_ = "https://inrangemed.com/app-config.json";
let last: RemoteConfig = { minVersion: "0.0.0", off: [] };

export async function fetchRemoteConfig(): Promise<RemoteConfig> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(URL_, { signal: controller.signal, headers: { Accept: "application/json" } });
    clearTimeout(timer);
    if (res.ok) {
      const body = (await res.json()) as Partial<RemoteConfig>;
      last = { minVersion: body.minVersion ?? "0.0.0", off: Array.isArray(body.off) ? body.off : [], message: body.message, iosStoreUrl: body.iosStoreUrl };
    }
  } catch {
    // keep the last good answer
  }
  return last;
}

export const isOff = (feature: string) => last.off.includes(feature);

export function isOutdated(minVersion: string, current = Application.nativeApplicationVersion ?? "0.0.0") {
  const a = current.split(".").map(Number);
  const b = minVersion.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  }
  return false;
}
