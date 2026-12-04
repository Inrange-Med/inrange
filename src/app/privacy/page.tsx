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
            "When you book a home blood test, the partner lab receives what it needs to collect the sample: name, age, gender, mobile, email and address.",
            "When you pay, the payment provider receives the amount and your mobile number.",
            "On our public pages, never inside your account, Meta's advertising pixel records which pages you visit so we can measure our ads. It never receives your answers, health details or contact details.",
          ],
        },
        {
          heading: "Call recording",
          body: [
            "A video consultation is recorded only if you say yes. When you sign up, the box for it is ticked for you and you can untick it. Before each call you are asked again, and you can say no for that call.",
            "Only your care team can watch a recording. Our video provider keeps it for 15 days.",
          ],
        },
        {
          heading: "Your choices",
          body: [
            "You can change your privacy consent in Profile, under Privacy and security.",
            "To get a copy of your data, message your care team in the app. To delete your account, see Deleting your account below.",
          ],
        },
        {
          heading: "The inrange app",
          body: [
            "The app for iPhone and Android uses the same account and keeps the same records as above. It asks for your mobile number to sign you in, and for your profile and health answers so your doctor can care for you.",
            "To send your sign-in code, the app passes your mobile number to Google Firebase, which checks that the number is yours.",
            "You can upload a lab report as a PDF or a photo. The app opens your camera or your photos only when you choose to, and sends only the file you pick.",
            "Your prescriptions and lab reports stay on our servers. When you open one, the app downloads it to view and deletes the copy on your phone when you close it.",
            "Payments go through Razorpay. You type card or UPI details into Razorpay's own screen, and they never reach us.",
            "Video consultations run on 100ms. The app uses your camera and microphone for the call and for the check just before it.",
            "If the app crashes or hits an error, it sends a crash report to Sentry so we can fix the fault. The report carries no screenshots and no contents of your requests, and phone numbers and fields such as name, email, address, medicines, notes and messages are removed before it leaves the phone. Sentry also receives timings from some sessions that show where the app is slow.",
            "The app shows no ads and does not track you. It does not use an advertising ID, and it sends nothing to Meta or any other advertiser.",
            "Screenshots and screen recording are blocked on screens with health details, such as prescriptions, lab tests and reports.",
          ],
        },
        {
          heading: "Where the app keeps your data",
          body: [
            "Your records are stored in India, in the Mumbai database and file store described above. Everything the app sends and receives is encrypted in transit.",
            "On your phone, the app keeps only your sign-in, in the phone's secure storage (the iPhone Keychain or the Android Keystore). It is not backed up to iCloud or Google.",
            "If you turn on the app lock, Face ID or your fingerprint is checked by the phone. inrange never receives it.",
          ],
        },
        {
          heading: "Deleting your account",
          body: [
            "In the app, go to Profile, then Delete account, and type DELETE to confirm. Without the app, follow the steps at inrangemed.com/delete-account.",
            "Your name, email, mobile number, saved addresses, weight log and progress photos are deleted straight away, and you are signed out on every phone. Upcoming consultations are cancelled.",
            "Medical records (consultation notes, prescriptions and lab results) and payment records are kept for as long as Indian law requires, without your name or number, and then deleted. A record of activity on your account is kept for one year.",
            "While your account is open, we keep your records so your doctor can see your history.",
          ],
        },
        {
          heading: "Grievance officer",
          body: [
            "Under the Digital Personal Data Protection Act 2023 and the Information Technology Rules 2011, you can raise a complaint about how we handle your data with our grievance officer: [GRIEVANCE OFFICER NAME], [GRIEVANCE EMAIL].",
          ],
        },
      ]}
    />
  );
}
