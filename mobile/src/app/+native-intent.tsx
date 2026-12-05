/**
 * Links from outside the app (WhatsApp buttons, the web's own paths, payment-link returns) speak in web
 * paths: inrange://patient-dashboard/care, https://inrangemed.com/consultation/88. They are mapped to the
 * app's routes here before the router sees them; the app's own paths pass through unchanged.
 */
import { appPathFor } from "@m/lib/links";

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const bare = path.replace(/^inrange:\/\//i, "/").replace(/^\/+/, "/");
    if (/^https?:\/\//i.test(path) || /^\/(patient-dashboard|consultation|onboarding)(\/|\?|$)/i.test(bare)) return appPathFor(path);
    return path;
  } catch {
    return "/";
  }
}
