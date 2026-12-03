import { StyleSheet, View } from "react-native";
import { Text } from "./Text";
import { color, space } from "./theme";

type BillLine = { key: string; label: string; note?: string; amount: string };

/**
 * An itemised price (the web's ItemisedBill): each line with an optional note under it, the amount on
 * the right, and the total last in bold. Amounts arrive already worded (formatRupees); the bill never
 * adds anything up. Screen readers hear each line as one sentence.
 */
export function Bill({ lines, total }: { lines: BillLine[]; total: { label: string; amount: string } }) {
  return (
    <View style={styles.bill}>
      {lines.map((line) => (
        <View key={line.key} style={styles.line} accessible accessibilityLabel={`${line.label}${line.note ? `, ${line.note}` : ""}, ${line.amount}`}>
          <View style={styles.label}>
            <Text variant="small" tone="ink">{line.label}</Text>
            {line.note ? <Text variant="small" tone="ink3">{line.note}</Text> : null}
          </View>
          <Text variant="small" tone="ink" style={styles.amount}>{line.amount}</Text>
        </View>
      ))}
      <View style={[styles.line, styles.total]} accessible accessibilityLabel={`${total.label}, ${total.amount}`}>
        <Text variant="bodyStrong" style={styles.label}>{total.label}</Text>
        <Text variant="cardTitle" style={styles.amount}>{total.amount}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bill: { gap: space.sm, paddingTop: space.xs },
  line: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
  label: { flex: 1, gap: 2 },
  amount: { fontVariant: ["tabular-nums"], textAlign: "right" },
  total: { alignItems: "center", marginTop: space.xs, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: color.hairCard },
});
