"use client";

/*
  The "Privacy and security" sheet (Arhaan AccountSheet.tsx PrivacySettings): the patient's consents, each saved as
  it is flipped through PATCH /api/patient/privacy, and how signing in works. Call recording (client, 5 Dec 2026)
  is the RECORDING consent: off, every Join screen's recording box starts empty; on, ticked. As easy to withdraw as
  to give (DPDP Act 2023), and a failed save puts the switch back and says why.
*/

import { useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { errorMessage } from "@/lib/http/apiClient";
import {
  updatePrivacyConsent,
  updateRecordCalls,
} from "@/services/patientProfileService";
import type { PatientProfile } from "@/types/patientProfile";
import formStyles from "@/components/ui/styles/FormControls.module.css";
import styles from "../ProfilePage.module.css";

export default function PrivacySettings({
  profile,
  onSaved,
}: {
  profile: PatientProfile;
  onSaved: (changes: Partial<PatientProfile>) => void;
}) {
  const toast = useToast();
  const [consentGiven, setConsentGiven] = useState(profile.consentGiven);
  const [recordCalls, setRecordCalls] = useState(profile.recordCalls);

  const flip = async () => {
    const next = !consentGiven;
    setConsentGiven(next);
    try {
      await updatePrivacyConsent(next);
      onSaved({ consentGiven: next });
    } catch (error) {
      setConsentGiven(!next);
      toast(errorMessage(error));
    }
  };

  const flipRecording = async () => {
    const next = !recordCalls;
    setRecordCalls(next);
    try {
      await updateRecordCalls(next);
      onSaved({ recordCalls: next });
    } catch (error) {
      setRecordCalls(!next);
      toast(errorMessage(error));
    }
  };

  return (
    <div className={styles.acct}>
      <section className={styles.acctGroup} aria-labelledby="consent-heading">
        <h3 id="consent-heading" className={styles.subHead}>
          What you agreed to
        </h3>
        <ul className={styles.toggles}>
          <li>
            <label className={styles.toggleRow}>
              <span>
                <strong>
                  I consent to the applicable data-processing terms
                </strong>
              </span>
              <span className={styles.switch}>
                <input type="checkbox" checked={consentGiven} onChange={flip} />
                <i aria-hidden="true" />
              </span>
            </label>
          </li>
          <li>
            <label className={styles.toggleRow}>
              <span>
                <strong>Record my video consultations</strong>
              </span>
              <span className={styles.switch}>
                <input
                  type="checkbox"
                  checked={recordCalls}
                  onChange={flipRecording}
                />
                <i aria-hidden="true" />
              </span>
            </label>
          </li>
        </ul>
        <p className={formStyles.hint}>
          Only your care team can watch a recording. You can still change this
          for one call on its Join screen.
        </p>
      </section>

      <section className={styles.acctGroup} aria-labelledby="signin-heading">
        <h3 id="signin-heading" className={styles.subHead}>
          Signing in
        </h3>
        <p className={styles.acctText}>
          A one-time code to your mobile. No password.
        </p>
      </section>
    </div>
  );
}
