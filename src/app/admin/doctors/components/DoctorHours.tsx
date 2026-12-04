"use client";

/*
  A doctor's working hours, set by admin (3 Dec 2026 call: the client adds a doctor, for example 5 pm to 8 pm every
  day, from the admin screens alone). The same hours the doctor sets on their own Availability page
  (GET/PUT /api/doctor/availability?doctorId=), kept to one choice: which days, from when, until when. A week with
  different hours on different days still shows in words; saving here sets the same hours on every day ticked. Days
  off and split days stay on the doctor's own page.
*/

import { useState } from "react";
import { ArrowRight } from "@phosphor-icons/react";
import ErrorNotice from "@/components/ui/ErrorNotice";
import LoadingSkeleton from "@/components/ui/LoadingSkeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { useApiResource } from "@/hooks/useApiResource";
import { errorMessage } from "@/lib/http/apiClient";
import {
  getMyAvailability,
  saveWeeklyHours,
} from "@/services/doctorPortalService";
import { clockWords } from "@/features/medicine-queue/words";
import type { AdminDoctor } from "@/types/admin";
import type { DoctorAvailability } from "@/types/doctor";
import formStyles from "@/components/ui/styles/FormControls.module.css";
import adminStyles from "@/components/ui/styles/StaffSurfaces.module.css";
import s from "@/components/ui/styles/StaffPanels.module.css";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
/** The backend's standard week, for a doctor nobody has set hours for (routes/care.ts prepareSlots). */
const STANDARD = [1, 2, 3, 4, 5, 6].flatMap((weekday) => [
  { weekday, start: "10:00", end: "13:00" },
  { weekday, start: "15:00", end: "19:00" },
]);
/** Half hours from 6 am to 10 pm, as the doctor's own page offers. */
const TIMES = Array.from({ length: 33 }, (_, i) => {
  const minutes = 6 * 60 + i * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${minutes % 60 ? "30" : "00"}`;
});

/** "Every day, 5 pm to 8 pm", or "Mon, Tue: 10 am to 1 pm, 3 pm to 7 pm. Sat: 10 am to 1 pm". */
function hoursInWords(availability: DoctorAvailability) {
  const weekly = availability.usesDefault ? STANDARD : availability.weekly;
  const byDay = EVERY_DAY.map((day) =>
    weekly
      .filter((range) => range.weekday === day)
      .map((range) => `${clockWords(range.start)} to ${clockWords(range.end)}`)
      .join(", "),
  );
  const groups = new Map<string, string[]>();
  byDay.forEach(
    (hours, i) =>
      hours && groups.set(hours, [...(groups.get(hours) ?? []), DAYS[i]]),
  );
  if (groups.size === 0) return "No hours set.";
  return [...groups]
    .map(
      ([hours, days]) =>
        `${days.length === 7 ? "Every day" : days.join(", ")}: ${hours}`,
    )
    .join(". ");
}

/** The editor's starting point: the doctor's own single range on the days they work, else Mon to Sat, 10 am to 7 pm. */
function startFrom(availability: DoctorAvailability) {
  const weekly = availability.usesDefault ? [] : availability.weekly;
  const first = weekly[0];
  const simple =
    Boolean(first) &&
    weekly.every((r) => r.start === first.start && r.end === first.end) &&
    new Set(weekly.map((r) => r.weekday)).size === weekly.length;
  return simple
    ? {
        days: weekly.map((r) => r.weekday),
        from: first.start,
        to: first.end,
        simple: true,
      }
    : { days: [1, 2, 3, 4, 5, 6], from: "10:00", to: "19:00", simple: false };
}

function Editor({
  doctor,
  availability,
  onSaved,
  onClose,
}: {
  doctor: AdminDoctor;
  availability: DoctorAvailability;
  onSaved: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const start = startFrom(availability);
  const [days, setDays] = useState<number[]>(start.days);
  const [from, setFrom] = useState(start.from);
  const [to, setTo] = useState(start.to);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const save = async () => {
    if (busy) return;
    if (!days.length) return setProblem("Choose at least one day.");
    if (to <= from)
      return setProblem("The end time has to be after the start time.");
    setBusy(true);
    setProblem(null);
    try {
      await saveWeeklyHours(
        [...days]
          .sort((a, b) => a - b)
          .map((weekday) => ({ weekday, start: from, end: to })),
        doctor.id,
      );
      toast(`Hours saved for ${doctor.fullName}`);
      onSaved();
    } catch (caught) {
      setProblem(errorMessage(caught, "The hours were not saved. Try again."));
      setBusy(false);
    }
  };

  const toggle = (day: number) =>
    setDays(
      days.includes(day) ? days.filter((d) => d !== day) : [...days, day],
    );
  const everyDay = days.length === 7;

  return (
    <div className={adminStyles.form}>
      <p className={adminStyles.muted}>Now: {hoursInWords(availability)}</p>
      <div className={formStyles.field}>
        <span className={formStyles.label} id={`hours-${doctor.id}-days`}>
          Days
        </span>
        <span
          className={s.chips}
          role="group"
          aria-labelledby={`hours-${doctor.id}-days`}
        >
          <button
            type="button"
            className={s.chip}
            aria-pressed={everyDay}
            data-on={everyDay || undefined}
            onClick={() => setDays(everyDay ? [] : EVERY_DAY)}
          >
            Every day
          </button>
          {DAYS.map((name, i) => (
            <button
              key={name}
              type="button"
              className={s.chip}
              aria-pressed={days.includes(i + 1)}
              data-on={days.includes(i + 1) || undefined}
              onClick={() => toggle(i + 1)}
            >
              {name}
            </button>
          ))}
        </span>
      </div>
      <div className={s.formGrid} data-cols="2">
        <label className={formStyles.field}>
          <span className={formStyles.label}>From</span>
          <select
            className={s.input}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          >
            {TIMES.slice(0, -1).map((time) => (
              <option key={time} value={time}>
                {clockWords(time)}
              </option>
            ))}
          </select>
        </label>
        <label className={formStyles.field}>
          <span className={formStyles.label}>Until</span>
          <select
            className={s.input}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          >
            {TIMES.slice(1).map((time) => (
              <option key={time} value={time}>
                {clockWords(time)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className={formStyles.hint}>
        {start.simple ? "" : "Saving replaces the hours above. "}
        Patients book 20-minute times within these hours. India time.
      </p>
      {problem && (
        <p className={formStyles.err} role="alert">
          {problem}
        </p>
      )}
      <div className={adminStyles.actions}>
        <button
          type="button"
          className="btn"
          data-busy={busy}
          disabled={busy}
          onClick={save}
        >
          <span>{busy ? "Saving" : "Save hours"}</span>
          <span className="well" aria-hidden="true">
            {busy ? (
              <span className={formStyles.spin} />
            ) : (
              <ArrowRight size={18} />
            )}
          </span>
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          disabled={busy}
          data-busy={false}
          onClick={onClose}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function DoctorHours({
  doctor,
  onSaved,
  onClose,
}: {
  doctor: AdminDoctor;
  /** the hours changed: the roster reloads ("Own hours") */
  onSaved: () => void;
  onClose: () => void;
}) {
  const availability = useApiResource(`admin-hours-${doctor.id}`, () =>
    getMyAvailability(doctor.id),
  );
  if (availability.error && !availability.data)
    return (
      <ErrorNotice message={availability.error} onRetry={availability.reload} />
    );
  if (!availability.data) return <LoadingSkeleton />;
  return (
    <Editor
      doctor={doctor}
      availability={availability.data}
      onSaved={onSaved}
      onClose={onClose}
    />
  );
}
