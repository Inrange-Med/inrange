"use client";

/* Meta pixel, for measuring ads. It runs on the public pages only and only ever sends page views.
   It never runs inside anyone's account, and it never receives answers or health details (the
   2026 FTC case against Hims & Hers is about exactly that leak; docs/backend/medicine-cart.md, item 7).

   How it stays that way:
   - Loaded and called only on the PUBLIC paths below. Signed-in pages (onboarding, dashboards,
     consultation, admin, sales and the rest) never match, so a visitor who starts there never loads it.
   - autoConfig off: Meta's automatic events would otherwise read button and form text on the page.
   - disablePushState: Meta would otherwise send a page view on every history change, including the
     free check's steps and the move into /onboarding. We send page views ourselves, public paths only.
   - Also needed in Events Manager: Automatic advanced matching OFF (it hashes phone and email from forms). */

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** inrange's pixel (from marketing, 27 Nov 2026). Public by nature: it is in every page's source. */
export const META_PIXEL_ID = "";

const PUBLIC_PREFIXES = [
  "/programmes",
  "/doctors",
  "/guides",
  "/tools",
  "/assessment",
  "/editorial-standards",
  "/privacy",
  "/terms",
  "/refund",
  "/grievance",
];

export function isPixelPath(pathname: string | null): boolean {
  if (!pathname) return false;
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return true;
  return PUBLIC_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[][];
  push: Fbq;
  loaded: boolean;
  version: string;
  disablePushState?: boolean;
};
type PixelWindow = Window & { fbq?: Fbq; _fbq?: Fbq };

/** Meta's base code, as a function: a queue stub now, fbevents.js loads in the background. */
function ensurePixel(id: string): Fbq {
  const w = window as PixelWindow;
  if (w.fbq) return w.fbq;
  const n = function (...args: unknown[]) {
    if (n.callMethod) n.callMethod(...args);
    else n.queue.push(args);
  } as Fbq;
  n.push = n;
  n.loaded = true;
  n.version = "2.0";
  n.queue = [];
  n.disablePushState = true;
  w.fbq = n;
  if (!w._fbq) w._fbq = n;
  const t = document.createElement("script");
  t.async = true;
  t.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(t);
  n("set", "autoConfig", false, id);
  n("init", id);
  return n;
}

export default function MetaPixel() {
  const pathname = usePathname();
  const lastTracked = useRef<string | null>(null);

  useEffect(() => {
    if (!META_PIXEL_ID || !isPixelPath(pathname)) return;
    if (lastTracked.current === pathname) return;
    lastTracked.current = pathname;
    ensurePixel(META_PIXEL_ID)("track", "PageView");
  }, [pathname]);

  return null;
}
