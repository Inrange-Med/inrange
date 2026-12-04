/**
 * The app's design tokens, read from the same generated file as the website (brand/tokens.json ->
 * src/lib/brand/tokens.ts), so the app and the site can never drift. Brand kit v2: sage page, white
 * cards, ink type, green only for the plus, "in range" moments and the main button.
 */
import { Platform } from "react-native";
import { tokens } from "@/lib/brand/tokens";

const c = tokens.color;

export const color = {
  bg: c.bg,
  bg2: c["bg-2"],
  paper: c.paper,
  ink: c.ink,
  ink2: c["ink-2"],
  ink3: c["ink-3"],
  headSoft: c["head-soft"],
  soft: c.soft,
  hair: c.hair,
  hair2: c["hair-2"],
  hairCard: c["hair-card"],
  green: c.signal,
  greenInk: c["signal-ink"],
  greenWash: c["signal-wash"],
  greenText: c["green-text"],
  ok: c["status-ok"],
  border: c["status-border"],
  borderText: c["status-border-text"],
  high: c["status-high"],
  onDark: c["on-dark"],
} as const;

/** Static weights cut from the brand font (tools/fonts.py); React Native cannot pick weights from a variable font. */
export const font = {
  regular: "InrangeText-Regular",
  semibold: "InrangeText-SemiBold",
  bold: "InrangeText-Bold",
} as const;

export const radius = { card: tokens.radius.surface, media: tokens.radius.media, pill: 999 } as const;

/** 4-point spacing; screens use 20 at the edges (the web's phone gutter). */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, xxxl: 40 } as const;

/** Nothing tappable under the platform minimum: 44 points on iPhone (HIG), 48 dp on Android (Material). */
export const TAP = Platform.OS === "android" ? 48 : 44;

export const type = {
  title: { fontFamily: font.bold, fontSize: 30, lineHeight: 33, letterSpacing: -1.2 },
  section: { fontFamily: font.bold, fontSize: 22, lineHeight: 26, letterSpacing: -0.7 },
  cardTitle: { fontFamily: font.bold, fontSize: 18, lineHeight: 23, letterSpacing: -0.3 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: font.semibold, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
  smallStrong: { fontFamily: font.semibold, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: font.bold, fontSize: 11.5, lineHeight: 15, letterSpacing: 1.5 },
  number: { fontFamily: font.bold, fontSize: 34, lineHeight: 38, letterSpacing: -1 },
} as const;
