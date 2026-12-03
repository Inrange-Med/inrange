import { router } from "expo-router";
import { Card, Row, Screen } from "@m/kit";

/**
 * Records: the rows under Home's card on the web (Prescriptions, Lab reports, Payments), with the home
 * blood tests beside the reports as the web's Care "Blood tests" card lists them. Each opens its screen.
 */
const ROWS = [
  { href: "/prescriptions", title: "Prescriptions", detail: "Your current prescription and the ones it replaced" },
  { href: "/reports", title: "Lab reports", detail: "Your results and the reports you shared" },
  { href: "/lab-tests", title: "Home blood tests", detail: "Booked tests and where they are" },
  { href: "/payments", title: "Payments", detail: "Every payment, with its receipt number" },
] as const;

export default function Records() {
  return (
    <Screen back={false} title="Records">
      <Card style={{ paddingVertical: 4 }}>
        {ROWS.map((row, i) => (
          <Row key={row.href} title={row.title} detail={row.detail} last={i === ROWS.length - 1} onPress={() => router.push(row.href)} />
        ))}
      </Card>
    </Screen>
  );
}
