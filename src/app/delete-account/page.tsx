/** /delete-account: how a patient deletes their inrange account (Google Play asks for this page; Apple for the in-app path). */
import type { Metadata } from "next";
import PilotLegalPage from "@/components/ui/PilotLegalPage";

export const metadata: Metadata = { title: "Delete your account | inrange" };

export default function DeleteAccountPage() {
  return (
    <PilotLegalPage
      title="Delete your account"
      intro="You can delete your inrange account at any time, from the app or by asking your care team. This page says how, and what happens to your details."
      sections={[
        {
          heading: "In the app",
          body: [
            "Open the inrange app, go to Profile, then Delete account. Type DELETE to confirm. Your account closes straight away and you are signed out on every phone.",
          ],
        },
        {
          heading: "Without the app",
          body: [
            "Message your care team on WhatsApp from the number you signed up with and ask them to delete your account. We confirm once it is done, within 7 days.",
          ],
        },
        {
          heading: "What is deleted",
          body: [
            "Your name, email and mobile number, your saved addresses, your weight log and progress photos, and every signed-in session.",
            "Upcoming consultations are cancelled. Any open blood test booking or medicine order that has not been sent is cancelled and refunded.",
          ],
        },
        {
          heading: "What the law makes us keep",
          body: [
            "Medical records (consultation notes, prescriptions and lab results) and payment records are kept for as long as Indian law requires doctors, pharmacies and companies to keep them. They no longer carry your name or number, only the people treating patients and the law can see them, and they are deleted when that period ends.",
          ],
        },
        {
          heading: "Signing up again",
          body: [
            "If you sign up later with the same number, you start a new account. Nothing from the deleted one comes back.",
          ],
        },
      ]}
    />
  );
}
