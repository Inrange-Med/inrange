"use client";

/*
  "Take off the dashboards" (5 Dec 2026), for an admin on the patient's sheet and on the lead's page: someone from the
  team who signed up with their own number to try the product leaves every staff screen, and their salesperson's
  list. The button asks once more, with one sentence on what it does. The Team page lists them to bring back.
*/

import { useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { errorMessage } from "@/lib/http/apiClient";
import { hidePatient } from "@/services/adminService";
import formStyles from "@/components/ui/styles/FormControls.module.css";
import s from "@/components/ui/styles/StaffPanels.module.css";

export default function TakeOffDashboards({
  patientId,
  onDone,
}: {
  patientId: string;
  /** they are off: the screen showing them closes */
  onDone: () => void;
}) {
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  const takeOff = async () => {
    if (!asking) return setAsking(true);
    setBusy(true);
    try {
      toast(await hidePatient(patientId));
      onDone();
    } catch (caught) {
      toast(errorMessage(caught, "They could not be taken off."));
      setBusy(false);
    }
  };

  return (
    <>
      <span className={s.chips}>
        <button
          type="button"
          className={s.chip}
          data-on={asking || undefined}
          disabled={busy}
          onClick={takeOff}
        >
          {asking ? "Yes, take them off" : "Take off the dashboards"}
        </button>
        {asking && (
          <button
            type="button"
            className={s.chip}
            disabled={busy}
            onClick={() => setAsking(false)}
          >
            Keep them
          </button>
        )}
      </span>
      {asking && (
        <p className={formStyles.hint}>
          They stay a patient and can still sign in. Nobody on the team will see
          them.
        </p>
      )}
    </>
  );
}
