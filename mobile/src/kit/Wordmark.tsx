import Svg, { Path } from "react-native-svg";
import { LOGO_H, LOGO_PLUS_PATH, LOGO_VIEWBOX, LOGO_W, LOGO_WORD_PATH } from "@/components/ui/wordmarkPaths";
import { color } from "./theme";

/** The kit wordmark (same geometry file as the website): the word in ink or white, the plus always green. */
export function Wordmark({ height = 28, onDark = false }: { height?: number; onDark?: boolean }) {
  const h = Math.max(height, Math.ceil((72 * LOGO_H) / LOGO_W));
  return (
    <Svg height={h} width={(h * LOGO_W) / LOGO_H} viewBox={LOGO_VIEWBOX} accessibilityLabel="inrange" accessibilityRole="image">
      <Path d={LOGO_WORD_PATH} fill={onDark ? color.paper : color.ink} />
      <Path d={LOGO_PLUS_PATH} fill={color.green} />
    </Svg>
  );
}
