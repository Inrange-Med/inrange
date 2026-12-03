import { shortDate } from "@/lib/format/dateTime";
import { formatRupees } from "@/lib/format/money";
import { listPayments } from "@/services/paymentService";
import { Card, Empty, Notice, Row, Screen, Skeleton, useLoad } from "@m/kit";

/**
 * Payments (web: patient-dashboard/payments/PaymentsView): every payment, newest first, each with what it
 * was for, the date, the receipt number and the amount. Anything still to pay is on Home's card.
 */
export default function Payments() {
  const payments = useLoad(listPayments);
  return (
    <Screen title="Payments" onRefresh={payments.reload}>
      {payments.error && !payments.data ? (
        <Notice tone="error" title="Your payments did not load." body={payments.error} action="Try again" onAction={payments.reload} />
      ) : !payments.data ? (
        <Skeleton height={180} />
      ) : payments.data.length === 0 ? (
        <Empty title="No payments yet" body="When something is due, Home shows the bill and Pay." />
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {payments.data.map((p, i) => (
            <Row
              key={p.id}
              title={p.title}
              detail={`Paid ${shortDate(p.paidAt)} ${new Date(p.paidAt).getFullYear()}${p.invoiceNumber ? `. Receipt ${p.invoiceNumber}` : ""}`}
              value={formatRupees(p.amountPaise / 100)}
              last={i === payments.data!.length - 1}
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}
