/**
 * A price with the real price of the parts crossed out before it, and how much less that is ("55% off")
 * (the web's features/lab-booking/components/WasNow.tsx). Only the backend's genuine mrpRupees is ever
 * crossed out.
 */

import { formatRupees } from "@/lib/format/money";
import { Text } from "@m/kit";

export const offPercent = (price: number, mrp: number | null | undefined) => (mrp && mrp > price ? Math.round((1 - price / mrp) * 100) : 0);

export function WasNow({ price, mrp, showOff = false }: { price: number; mrp: number | null | undefined; showOff?: boolean }) {
  const off = offPercent(price, mrp);
  const spoken = off > 0 ? `Was ${formatRupees(mrp!)}, now ${formatRupees(price)}${showOff ? `, ${off}% off` : ""}` : formatRupees(price);
  return (
    <Text variant="bodyStrong" accessibilityLabel={spoken}>
      {off > 0 ? (
        <Text variant="small" tone="ink3" style={{ textDecorationLine: "line-through" }}>
          {`${formatRupees(mrp!)} `}
        </Text>
      ) : null}
      {showOff && off > 0 ? <Text variant="smallStrong" tone="green">{`${off}% off `}</Text> : null}
      {formatRupees(price)}
    </Text>
  );
}
