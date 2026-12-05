"use client";

/*
  The admins (5 Dec 2026): everyone who reaches the whole admin area, added here with a name and a mobile number
  (their sign-in). "Real data only" hides the test accounts from that admin everywhere. Remove signs them out at
  once; nobody removes themselves, and the last admin stays (the server says so in words).
*/

import { useState } from "react";
import { ArrowRight } from "@phosphor-icons/react";
import ErrorNotice from "@/components/ui/ErrorNotice";
import LoadingSkeleton from "@/components/ui/LoadingSkeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { useApiResource } from "@/hooks/useApiResource";
import {
  isValidMobile,
  mobileDigitsFrom,
  spacedMobile,
} from "@/lib/format/phone";
import { errorMessage } from "@/lib/http/apiClient";
import {
  addAdmin,
  listAdmins,
  removeAdmin,
  setAdminLiveOnly,
} from "@/services/medicineOpsService";
import formStyles from "@/components/ui/styles/FormControls.module.css";
import adminStyles from "@/components/ui/styles/StaffSurfaces.module.css";
import s from "@/components/ui/styles/StaffPanels.module.css";

export default function AdminsPanel() {
  const admins = useApiResource("admins", listAdmins);
  const toast = useToast();
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [liveOnly, setLiveOnly] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Remove asks once more on the same button
  const [removing, setRemoving] = useState<string | null>(null);

  const run = async (work: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    try {
      toast(await work());
      admins.reload();
      return true;
    } catch (caught) {
      toast(errorMessage(caught, "That could not be saved."));
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  };

  const add = async () => {
    if (name.trim().length < 2) return setProblem("Add their full name.");
    if (!isValidMobile(mobile))
      return setProblem("Enter a 10-digit mobile number.");
    setProblem(null);
    if (busy) return;
    setBusy(true);
    try {
      toast(await addAdmin({ fullName: name.trim(), mobile, liveOnly }));
      admins.reload();
      setName("");
      setMobile("");
      setLiveOnly(false);
    } catch (caught) {
      setProblem(errorMessage(caught, "That could not be saved."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={adminStyles.panel} aria-labelledby="admins-h">
      <div className={adminStyles.panelHead}>
        <h2 id="admins-h" className={adminStyles.h2}>
          Admins
        </h2>
      </div>
      <div className={s.sheet}>
        {admins.error && !admins.data ? (
          <ErrorNotice message={admins.error} onRetry={admins.reload} />
        ) : !admins.data ? (
          <LoadingSkeleton />
        ) : (
          <ul className={s.rows}>
            {admins.data.map((a) => (
              <li key={a.id} className={s.row}>
                <span className={s.open}>
                  <span className={s.what}>
                    {a.fullName ?? spacedMobile(a.mobile)}
                    {a.you && <span className={adminStyles.pill}>You</span>}
                  </span>
                  <span className={`${s.sub} num`}>
                    {spacedMobile(a.mobile)}
                  </span>
                  <span className={s.chips}>
                    <button
                      type="button"
                      className={s.chip}
                      role="switch"
                      aria-checked={a.liveOnly}
                      data-on={a.liveOnly || undefined}
                      disabled={busy}
                      onClick={() =>
                        run(() => setAdminLiveOnly(a.id, !a.liveOnly))
                      }
                    >
                      Real data only
                    </button>
                    {!a.you && (
                      <button
                        type="button"
                        className={s.chip}
                        data-on={removing === a.id || undefined}
                        disabled={busy}
                        aria-label={
                          removing === a.id
                            ? `Yes, remove ${a.fullName ?? "this admin"}`
                            : `Remove ${a.fullName ?? "this admin"}`
                        }
                        onClick={() =>
                          removing === a.id
                            ? run(() => removeAdmin(a.id))
                            : setRemoving(a.id)
                        }
                      >
                        {removing === a.id ? "Yes, remove" : "Remove"}
                      </button>
                    )}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className={s.section}>
          <h3 className={s.sectionHead}>Add an admin</h3>
          <div className={s.formGrid} data-cols="2">
            <label className={formStyles.field}>
              <span className={formStyles.label}>Full name</span>
              <input
                className={s.input}
                value={name}
                maxLength={80}
                autoComplete="off"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className={formStyles.field}>
              <span className={formStyles.label}>Mobile</span>
              <input
                className={s.input}
                type="tel"
                inputMode="numeric"
                value={spacedMobile(mobile)}
                placeholder="98765 43210"
                onChange={(e) => setMobile(mobileDigitsFrom(e.target.value))}
              />
            </label>
          </div>
          <span className={s.chips}>
            <button
              type="button"
              className={s.chip}
              role="switch"
              aria-checked={liveOnly}
              data-on={liveOnly || undefined}
              onClick={() => setLiveOnly(!liveOnly)}
            >
              Real data only
            </button>
          </span>
          {problem && (
            <p className={formStyles.err} role="alert">
              {problem}
            </p>
          )}
          <button
            type="button"
            className={`btn ${formStyles.go}`}
            data-busy={busy}
            aria-busy={busy}
            disabled={busy}
            onClick={add}
          >
            <span>Add admin</span>
            <span className="well" aria-hidden="true">
              {busy ? (
                <i className={formStyles.spin} />
              ) : (
                <ArrowRight size={18} />
              )}
            </span>
          </button>
          <p className={formStyles.hint}>
            An admin reaches everything. With Real data only on, they see no
            test accounts.
          </p>
        </div>
      </div>
    </section>
  );
}
