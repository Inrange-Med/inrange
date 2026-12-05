"use client";

/*
  The salesperson's WhatsApp alerts (GET and PUT /api/sales/whatsapp), one switch under the page head. On, inrange
  messages their mobile when a lead is given to them, with the time to call it by, and again if it is not called by
  then; each opens the lead. No lead names or health details. Off by default; a failed save says why and stays as it was.
*/

import { useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { useApiResource } from "@/hooks/useApiResource";
import { errorMessage } from "@/lib/http/apiClient";
import { getSalesWhatsApp, setSalesWhatsApp } from "@/services/salesService";
import formStyles from "@/components/ui/styles/FormControls.module.css";
import styles from "./WhatsAppAlertsSwitch.module.css";

export default function WhatsAppAlertsSwitch() {
  const toast = useToast();
  const alerts = useApiResource("sales-whatsapp", getSalesWhatsApp);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // until it has loaded (or if it cannot), nothing shows: the leads matter more than the switch
  if (alerts.data === null) return null;
  const on = alerts.data;

  const flip = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await setSalesWhatsApp(!on);
      alerts.setData(!on);
      toast(on ? "WhatsApp alerts off" : "WhatsApp alerts on");
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.line}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-busy={busy}
        disabled={busy}
        className={styles.switch}
        onClick={flip}
      >
        <span className={styles.knob} aria-hidden="true" />
        WhatsApp alerts for new leads
      </button>
      {error && (
        <p className={formStyles.err} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
