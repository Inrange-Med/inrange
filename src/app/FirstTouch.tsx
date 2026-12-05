"use client";

/* Mounted once in the root layout, beside the Meta pixel: on the first public page of a visit it keeps where
   the visitor came from, in this tab only (lib/onboarding/leadSource.ts). Signed-in pages never match the
   public paths, so nothing is kept there. Renders nothing and sends nothing. */

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { isPixelPath } from "@/components/landing/MetaPixel";
import { rememberLeadSource } from "@/lib/onboarding/leadSource";

export default function FirstTouch() {
  const pathname = usePathname();
  useEffect(() => {
    if (isPixelPath(pathname))
      rememberLeadSource(window.location.href, document.referrer);
  }, [pathname]);
  return null;
}
