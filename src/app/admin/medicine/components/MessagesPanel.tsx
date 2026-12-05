"use client";

/*
  Every WhatsApp message, to patients and doctors, newest first: what it was, to whom, and whether it
  went (and why not: WhatsApp off, already paid, a failure from WhatsApp). In test mode an admin can
  play the patient's reply here. `version` reloads the list after an action elsewhere on the page.
  On top (5 Dec 2026): "Send templates to WhatsApp for approval" and each template's state at WhatsApp; while
  WhatsApp is not connected (test mode) a sentence says so instead.
*/

import { useState } from "react";
import ErrorNotice from "@/components/ui/ErrorNotice";
import LoadingSkeleton from "@/components/ui/LoadingSkeleton";
import SegmentedControl from "@/components/ui/SegmentedControl";
import { useToast } from "@/components/ui/ToastProvider";
import { useApiResource } from "@/hooks/useApiResource";
import { timeAgo } from "@/lib/format/dateTime";
import { errorMessage } from "@/lib/http/apiClient";
import {
  listMessages,
  playReply,
  syncWhatsAppTemplates,
} from "@/services/medicineOpsService";
import type { OpsMessage, TemplateStatus } from "@/types/medicineOps";
import {
  MESSAGE_WORDS,
  REPLIES_FOR,
  STATUS_WORDS,
} from "@/features/medicine-queue/words";
import adminStyles from "@/components/ui/styles/StaffSurfaces.module.css";
import s from "@/components/ui/styles/StaffPanels.module.css";

const notSent = (m: OpsMessage) =>
  m.status === "FAILED" || m.status === "SKIPPED";

/** A template's state at WhatsApp, in words. */
const TEMPLATE_WORDS: Record<string, string> = {
  APPROVED: "Approved",
  PENDING: "Waiting for WhatsApp",
  IN_APPEAL: "Waiting for WhatsApp",
  REJECTED: "Refused",
  PAUSED: "Paused",
  DISABLED: "Switched off",
  NOT_SUBMITTED: "Not sent",
};

/** The button that sends the templates to Meta, and what came back. */
function TemplateSync({ mock }: { mock: boolean }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [templates, setTemplates] = useState<TemplateStatus[] | null>(null);

  if (mock)
    return (
      <p className={adminStyles.muted}>
        WhatsApp is not connected yet, so the message templates cannot be sent
        for approval. They can be sent once it is.
      </p>
    );
  const send = async () => {
    setBusy(true);
    try {
      const done = await syncWhatsAppTemplates();
      setTemplates(done.templates);
      setSaid(done.message);
    } catch (caught) {
      setSaid(errorMessage(caught, "The templates could not be sent."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={s.section}>
      <button
        type="button"
        className={adminStyles.textBtn}
        disabled={busy}
        aria-busy={busy}
        onClick={send}
      >
        {busy ? "Sending" : "Send templates to WhatsApp for approval"}
      </button>
      {said && (
        <p className={adminStyles.muted} role="status">
          {said}
        </p>
      )}
      {templates && templates.length > 0 && (
        <ul className={s.rows}>
          {templates.map((t) => (
            <li key={t.name} className={s.row}>
              <span className={s.open}>
                <span className={s.what}>{t.name}</span>
                {t.note && <span className={s.sub}>{t.note}</span>}
              </span>
              <span className={s.side}>
                <span className={adminStyles.muted}>
                  {TEMPLATE_WORDS[t.status] ?? t.status}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function MessagesPanel({
  now,
  mock,
  version,
  onOpenPatient,
}: {
  now: number;
  mock: boolean;
  version: number;
  onOpenPatient: (id: string) => void;
}) {
  const messages = useApiResource(`medicine-messages-${version}`, listMessages);
  const toast = useToast();
  const [show, setShow] = useState<"all" | "unsent">("all");
  const [busy, setBusy] = useState<string | null>(null);

  if (messages.error && !messages.data)
    return <ErrorNotice message={messages.error} onRetry={messages.reload} />;
  if (!messages.data) return <LoadingSkeleton />;
  const unsent = messages.data.filter(notSent);
  const rows = show === "unsent" ? unsent : messages.data;

  return (
    <section className={adminStyles.panel} aria-labelledby="messages-h">
      <div className={`${adminStyles.panelHead} ${s.headWrap}`}>
        <h2 id="messages-h" className={adminStyles.h2}>
          WhatsApp
        </h2>
        {/* kept while "Not sent" is chosen, so an emptied list never strands the filter */}
        {(unsent.length > 0 || show === "unsent") && (
          <span className={s.seg}>
            <SegmentedControl
              label="Which messages"
              value={show}
              options={[
                { value: "all", label: "All" },
                {
                  value: "unsent",
                  label: (
                    <>
                      Not sent <span className="num">{unsent.length}</span>
                    </>
                  ),
                },
              ]}
              onChange={setShow}
            />
          </span>
        )}
      </div>
      <TemplateSync mock={mock} />
      {rows.length === 0 ? (
        <p className={adminStyles.empty}>No messages yet.</p>
      ) : (
        <ul className={s.rows}>
          {rows.map((m) => {
            const replies = m.choices?.length
              ? m.choices
              : (REPLIES_FOR[m.kind] ?? []);
            return (
              <li key={m.id}>
                <div className={s.row}>
                  {/* a doctor's notice has no patient record to open */}
                  <button
                    type="button"
                    className={s.open}
                    disabled={m.kind.startsWith("DR_")}
                    onClick={() =>
                      m.patientId &&
                      !m.kind.startsWith("DR_") &&
                      onOpenPatient(m.patientId)
                    }
                  >
                    <span className={s.what}>
                      {m.kind === "REPLY"
                        ? `Reply: ${m.text ?? ""}`
                        : (MESSAGE_WORDS[m.kind] ?? m.kind)}
                    </span>
                    <span className={s.sub}>
                      <span>{m.patientName}</span>
                      {notSent(m) && (
                        <span>
                          {m.status === "SKIPPED"
                            ? m.skipReason
                            : (m.error ?? "WhatsApp refused it")}
                        </span>
                      )}
                    </span>
                  </button>
                  <span className={s.side}>
                    <span className={adminStyles.muted}>
                      {STATUS_WORDS[m.status]}
                    </span>
                    <span className={`${adminStyles.muted} num`}>
                      {timeAgo(m.sentAt ?? m.createdAt, now)}
                    </span>
                  </span>
                </div>
                {mock &&
                  replies.length > 0 &&
                  (m.status === "SENT" ||
                    m.status === "DELIVERED" ||
                    m.status === "READ") && (
                    <span
                      className={s.chips}
                      aria-label="Test the patient's reply"
                    >
                      {replies.map((r) => (
                        <button
                          key={r.code}
                          type="button"
                          className={s.chip}
                          disabled={busy === m.id}
                          onClick={async () => {
                            setBusy(m.id);
                            try {
                              toast(await playReply(m.id, { code: r.code }));
                              messages.reload();
                            } catch (caught) {
                              toast(
                                errorMessage(
                                  caught,
                                  "That reply could not be played.",
                                ),
                              );
                            } finally {
                              setBusy(null);
                            }
                          }}
                        >
                          {r.label}
                        </button>
                      ))}
                    </span>
                  )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
