/**
 * Web paths to app routes. WhatsApp buttons, payment-link returns and the web's own hrefs (the next-step
 * card builds them exactly as the web does) all speak in web paths: /patient-dashboard/..., /consultation/:id,
 * /onboarding?step=report, with ?rx= and ?order= on Care and Prescriptions. appPathFor turns any of them,
 * full URL or bare path, into the app route that shows the same thing (AGENTS.md route map), keeping the
 * query. An unknown path opens Home, never a dead screen.
 */

/** Web hosts whose links the app may open as its own screens. */
const OWN_HOSTS = /^(www\.)?(inrangemed\.com|inrange-pilot\.vercel\.app)$/i;

/** /patient-dashboard/<first segment> -> the app's route for it. */
const DASHBOARD: Record<string, string> = {
  prescriptions: "/prescriptions",
  reports: "/reports",
  "lab-tests": "/lab-tests",
  payments: "/payments",
  plans: "/plans",
  care: "/care",
  messages: "/messages",
  appointments: "/appointments",
  checkout: "/checkout",
  profile: "/profile",
};

/** Sub-paths the app has a screen for; anything deeper falls back to the section. */
const KNOWN_SUB = new Set(["/appointments/book", "/care/cart", "/lab-tests/book", "/reports/upload"]);

function split(input: string) {
  let rest = input.trim();
  const scheme = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)/i.exec(rest);
  if (scheme) {
    const [whole, protocol, host] = scheme;
    if (protocol.toLowerCase() === "inrange") {
      // inrange://patient-dashboard/care: the "host" is the first path segment
      rest = `/${host}${rest.slice(whole.length)}`;
    } else if (/^https?$/i.test(protocol) && OWN_HOSTS.test(host)) {
      rest = rest.slice(whole.length) || "/";
    } else {
      return null;
    }
  }
  const hashAt = rest.indexOf("#");
  if (hashAt >= 0) rest = rest.slice(0, hashAt);
  const queryAt = rest.indexOf("?");
  const path = (queryAt >= 0 ? rest.slice(0, queryAt) : rest).replace(/\/+$/, "") || "/";
  const query = new URLSearchParams(queryAt >= 0 ? rest.slice(queryAt + 1) : "");
  return { path: path.startsWith("/") ? path : `/${path}`, query };
}

const segment = (value: string) => encodeURIComponent(decodeURIComponent(value));

function routeFor(path: string): string {
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 0) return "/";
  const [first, second, third] = parts;

  if (first === "consultation" && second) return `/consultation/${segment(second)}`;
  if (first === "onboarding") return "/onboarding";
  if (first === "sign-in") return "/sign-in";
  if (first !== "patient-dashboard") return "/";

  if (!second) return "/";
  const base = DASHBOARD[second];
  if (!base) return "/";
  if (!third) return base;
  const sub = `${base}/${third}`;
  if (KNOWN_SUB.has(sub)) return sub;
  // one item: a lab booking, a doctor's chat
  if (second === "lab-tests" || second === "messages") return `${base}/${segment(third)}`;
  return base;
}

/**
 * The app route for a web path or link, e.g.
 *   /patient-dashboard/care?order=12        -> /care?order=12
 *   https://inrangemed.com/consultation/88  -> /consultation/88
 *   /patient-dashboard/checkout?purpose=PLAN&referenceId=3&returnTo=/patient-dashboard&pay=now
 *                                            -> /checkout?purpose=PLAN&referenceId=3&returnTo=%2F&pay=now
 * A link to anywhere else (another site) gives "/".
 */
export function appPathFor(webPath: string): string {
  const parts = split(webPath);
  if (!parts) return "/";
  const route = routeFor(parts.path);
  const { query } = parts;
  // checkout's way back is itself a web path: map it too, so it can only ever land inside the app
  const returnTo = query.get("returnTo");
  if (returnTo !== null) query.set("returnTo", appPathFor(returnTo));
  // a sign-in link carries where to go next
  const next = query.get("next");
  if (next !== null) query.set("next", appPathFor(next));
  const search = query.toString();
  return search ? `${route}?${search}` : route;
}

/** True for a link the app should open in the browser instead (a Razorpay payment page, another site). */
export function isOutsideLink(href: string) {
  const scheme = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)/i.exec(href.trim());
  if (!scheme) return false;
  const [, protocol, host] = scheme;
  if (protocol.toLowerCase() === "inrange") return false;
  return !(/^https?$/i.test(protocol) && OWN_HOSTS.test(host));
}
