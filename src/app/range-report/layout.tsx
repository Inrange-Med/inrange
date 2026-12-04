/**
 * The range report, /range-report/[id], for the patient and their care team alike. No dashboard shell:
 * it is a document. The API decides who may open it. Kept out of search.
 */

import type { Metadata } from "next";
import type { ReactNode } from "react";
import AppTheme from "@/components/ui/AppTheme";

export const metadata: Metadata = {
  title: "Range report | inrange",
  robots: { index: false, follow: false },
};

export default function RangeReportLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <AppTheme>{children}</AppTheme>;
}
