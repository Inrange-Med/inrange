"use client";

/*
  Off the dashboards (5 Dec 2026): the team members an admin took off every staff screen (they signed up with their
  own numbers to try the product), with when and by whom. Bring back puts them on the lists again, given to no
  salesperson. They are taken off from the patient's sheet or the lead's page.
*/

import { useState } from "react";
import ErrorNotice from "@/components/ui/ErrorNotice";
import LoadingSkeleton from "@/components/ui/LoadingSkeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { useApiResource } from "@/hooks/useApiResource";
import { shortDate } from "@/lib/format/dateTime";
import { spacedMobile } from "@/lib/format/phone";
import { errorMessage } from "@/lib/http/apiClient";
import { bringBackPatient, listHiddenPatients } from "@/services/adminService";
import adminStyles from "@/components/ui/styles/StaffSurfaces.module.css";
import s from "@/components/ui/styles/StaffPanels.module.css";

export default function HiddenPanel() {
  const hidden = useApiResource("hidden-patients", listHiddenPatients);
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const bringBack = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      toast(await bringBackPatient(id));
      hidden.reload();
    } catch (caught) {
      toast(errorMessage(caught, "They could not be brought back."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={adminStyles.panel} aria-labelledby="hidden-h">
      <div className={adminStyles.panelHead}>
        <h2 id="hidden-h" className={adminStyles.h2}>
          Off the dashboards
        </h2>
      </div>
      {hidden.error && !hidden.data ? (
        <ErrorNotice message={hidden.error} onRetry={hidden.reload} />
      ) : !hidden.data ? (
        <LoadingSkeleton />
      ) : !hidden.data.length ? (
        <p className={adminStyles.empty}>Nobody is off the dashboards.</p>
      ) : (
        <ul className={s.rows}>
          {hidden.data.map((h) => (
            <li key={h.id} className={s.row}>
              <span className={s.open}>
                <span className={s.what}>
                  {h.name ?? spacedMobile(h.mobile)}
                </span>
                <span className={s.sub}>
                  <span className="num">{spacedMobile(h.mobile)}</span>
                  <span>
                    Taken off {shortDate(h.hiddenAt)}
                    {h.hiddenBy ? ` by ${h.hiddenBy}` : ""}
                  </span>
                </span>
              </span>
              <button
                type="button"
                className={s.chip}
                disabled={busy}
                aria-label={`Bring back ${h.name ?? "this person"}`}
                onClick={() => bringBack(h.id)}
              >
                Bring back
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
