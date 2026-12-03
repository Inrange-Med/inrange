/**
 * The inrange wordmark (brand kit v2, Nov 2026), the one component for the site and the app. Geometry
 * from brand/assets/inrange_wordmark_ink.svg (wordmarkPaths). The word draws in currentColor, so it is
 * ink #111 on light or white on black and nothing else; the plus is always the kit green on every
 * background. A normal i: the dot never rises or moves. Never under 72px wide on screen.
 * With `sting`, it arrives once when its block is revealed: the word fades in, then the plus settles.
 */

import {
  LOGO_H,
  LOGO_PLUS_PATH,
  LOGO_VIEWBOX,
  LOGO_W,
  LOGO_WORD_PATH,
} from "./wordmarkPaths";

/** the kit's minimum: 72px wide on screen */
export const WORDMARK_MIN_HEIGHT = Math.ceil((72 * LOGO_H) / LOGO_W);

export default function Wordmark({
  className,
  height = 34,
  sting = false,
}: {
  className?: string;
  height?: number;
  sting?: boolean;
}) {
  const h = Math.max(height, WORDMARK_MIN_HEIGHT);
  return (
    <svg
      className={className}
      height={h}
      width={(h * LOGO_W) / LOGO_H}
      viewBox={LOGO_VIEWBOX}
      role="img"
      aria-label="inrange"
      style={{ display: "block", overflow: "visible" }}
    >
      <path
        d={LOGO_WORD_PATH}
        fill="currentColor"
        className={sting ? "sting-word" : undefined}
      />
      <path
        d={LOGO_PLUS_PATH}
        fill="var(--kit-green)"
        className={sting ? "sting-plus" : undefined}
      />
    </svg>
  );
}
