/** /privacy: the pilot's privacy notice, describing what this build stores and who sees it. */
import type { Metadata } from "next";
import PilotLegalPage from "@/components/ui/PilotLegalPage";

export const metadata: Metadata = { title: "Privacy notice | inrange" };

export default function PrivacyPage() {
  return (
    <PilotLegalPage
      title="Privacy notice"
      intro="inrange is a doctor-led programme for weight and type 2 diabetes. This notice says what the pilot stores about you, where it is kept and who can see it."
      sections={[
        {
          heading: "What we keep",
          body: [
            "Your mobile number, and the answers you give when you join: name, email, gender, age, height, weight, health conditions and what you have tried before.",
            "If you leave your number on the free check, how you reached our website: the ad or website you came from, and the first page you opened. No cookie is used for this.",
            "The consents you give, with the date of each, and any you later withdraw.",
            "Weights you log, reports you upload and results from home blood tests.",
            "What your doctor writes after a consultation: notes, prescriptions and plan suggestions. Messages between you and your care team.",
            "Payment records: what was paid, when and the invoice number. Card and bank details go to the payment provider and never reach us.",
          ],
        },
        {
          heading: "Where it is kept",
          body: [
            "In India, in a database and private file store in Mumbai. Data is encrypted in transit and at rest.",
            "Files such as reports and prescriptions open only through links that expire within minutes.",
          ],
        },
        {
          heading: "Who sees it",
          body: [
            "You, and the doctor caring for you. Every time a doctor opens or changes your record, it is logged.",
            "Your counsellor and the care team, who arrange your blood tests and consultations, see what they need for that, including your blood reports. When they open your record or a report, it is logged.",
            "When you book a home blood test, the partner lab receives what it needs to collect the sample: name, age, gender, mobile, email and address.",
            "When you pay, the payment provider receives the amount and your mobile number.",
            "On our public pages, never inside your account, Meta's advertising pixel records which pages you visit so we can measure our ads. It never receives your answers, health details or contact details.",
          ],
        },
        {
          heading: "Call recording",
          body: [
            "When you sign up, the box for call recording is ticked for you and you can untick it. Before each call the box is there again, ticked unless you said no, and you can untick it for that call. You can turn recording off for every call in Profile, under Privacy and security.",
            "Only your care team can watch a recording. Our video provider keeps it for 15 days.",
          ],
        },
        {
          heading: "Your choices",
          body: [
            "You can change your privacy consent in Profile, under Privacy and security.",
            "To get a copy of your data or have it deleted, message your care team in the app.",
          ],
        },
      ]}
    />
  );
}
