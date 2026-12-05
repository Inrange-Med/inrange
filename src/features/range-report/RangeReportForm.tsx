"use client";

/*
  Making a range report, for the patient's salesperson (3 Dec 2026 call). Three things, in the order of the
  call with the patient:
    1  Check their details   age, height and weight as they said them at sign-up, corrected here if wrong
                             (BMI works itself out)
    2  Blood test values     filled in from the report where it can be read (the lab's own values for our
                             booking, else read off the file), and always checked line by line against the
                             report: a wrong number here is a wrong sentence to a patient
    3  Programme             the plan to recommend, and the medicine the doctor named on the call, if any
  Then "Make the report" opens it, ready to share.
*/

import { useState } from "react";
import { useRouter } from "next/navigation";
import BackLink from "@/components/ui/BackLink";
import ErrorNotice from "@/components/ui/ErrorNotice";
import LoadingSkeleton from "@/components/ui/LoadingSkeleton";
import { useApiResource } from "@/hooks/useApiResource";
import { shortDate } from "@/lib/format/dateTime";
import { formatRupees } from "@/lib/format/money";
import { errorMessage } from "@/lib/http/apiClient";
import {
  getRangeReportDraft,
  makeRangeReport,
  readReportValues,
} from "@/services/rangeReportService";
import type { LabValue, RangeReportDraft } from "@/types/rangeReport";
import surfaceStyles from "@/components/ui/styles/StaffSurfaces.module.css";
import s from "@/components/ui/styles/StaffPanels.module.css";
import p from "@/features/sales/LeadPage.module.css";
import f from "./RangeReportForm.module.css";

const GROUPS: [string, string][] = [
  ["sugar", "Blood sugar and insulin"],
  ["heart", "Heart and cholesterol"],
  ["liver", "Liver"],
  ["kidney", "Kidney"],
  ["thyroid", "Thyroid"],
  ["inflammation", "Inflammation"],
  ["vitamins", "Vitamins"],
  ["blood", "Blood count"],
  ["other", "Other tests"],
];

type Cell = { value: string; low: string; high: string };
const text = (n: number | null | undefined) => (n == null ? "" : String(n));
const num = (t: string) => (t.trim() === "" ? null : Number(t));

/** The table's cells from a list of values: ours by code, the rest kept as they came. */
function cellsFrom(values: LabValue[]) {
  const cells: Record<string, Cell> = {};
  for (const v of values)
    if (v.code)
      cells[v.code] = {
        value: text(v.value),
        low: text(v.low),
        high: text(v.high),
      };
  return { cells, extras: values.filter((v) => !v.code) };
}

function Form({
  patientId,
  back,
  draft,
}: {
  patientId: string;
  back: string;
  draft: RangeReportDraft;
}) {
  const router = useRouter();
  const [age, setAge] = useState(text(draft.age));
  const [heightCm, setHeightCm] = useState(text(draft.heightCm));
  const [weightKg, setWeightKg] = useState(text(draft.weightKg));
  const [start] = useState(() => cellsFrom(draft.values));
  const [cells, setCells] = useState(start.cells);
  const [extras, setExtras] = useState(start.extras);
  const [reportId, setReportId] = useState(draft.reports[0]?.id ?? "");
  const [planId, setPlanId] = useState(
    draft.plans.some((plan) => plan.id === draft.planId)
      ? draft.planId!
      : (draft.plans[0]?.id ?? ""),
  );
  const [medicine, setMedicine] = useState(
    draft.medicines.some((m) => m.id === draft.medicineId)
      ? draft.medicineId!
      : "",
  );
  const [busy, setBusy] = useState<"read" | "make" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [readNote, setReadNote] = useState<string | null>(null);

  const plan = draft.plans.find((x) => x.id === planId) ?? null;
  // a medicine pack is never longer than the programme it goes with
  const packs = draft.medicines.filter((m) => m.months <= (plan?.months ?? 0));
  const pack = packs.find((m) => m.id === medicine) ?? null;
  const h = Number(heightCm);
  const w = Number(weightKg);
  const bmi = h >= 120 && w >= 30 ? (w / (h / 100) ** 2).toFixed(1) : null;
  const filled =
    Object.values(cells).filter((c) => c.value.trim() !== "").length +
    extras.length;
  const set = (code: string, key: keyof Cell, value: string) =>
    setCells((now) => ({
      ...now,
      [code]: {
        ...(now[code] ?? { value: "", low: "", high: "" }),
        [key]: value,
      },
    }));

  const read = async () => {
    setBusy("read");
    setProblem(null);
    try {
      const next = cellsFrom(await readReportValues(patientId, reportId));
      setCells(next.cells);
      setExtras(next.extras);
      setReadNote(
        `${Object.keys(next.cells).length + next.extras.length} values filled in. Check each one against the report before you go on.`,
      );
    } catch (caught) {
      setProblem(errorMessage(caught, "The report could not be read."));
    } finally {
      setBusy(null);
    }
  };

  const make = async () => {
    setBusy("make");
    setProblem(null);
    const values: LabValue[] = [
      ...draft.markers.flatMap((m) => {
        const c = cells[m.code];
        const value = c ? num(c.value) : null;
        return value == null || Number.isNaN(value)
          ? []
          : [
              {
                code: m.code,
                name: m.name,
                value,
                unit: m.unit,
                low: num(c.low),
                high: num(c.high),
              },
            ];
      }),
      ...extras,
    ];
    try {
      const id = await makeRangeReport(patientId, {
        age: Number(age),
        heightCm: h,
        weightKg: w,
        values,
        planId,
        medicineId: pack?.id ?? null,
      });
      router.push(`/range-report/${id}`);
    } catch (caught) {
      setProblem(errorMessage(caught, "The report could not be made."));
      setBusy(null);
    }
  };

  return (
    <div className={`${surfaceStyles.page} ${f.page}`}>
      <BackLink href={back} label={draft.name} />
      <div className={surfaceStyles.pageHead}>
        <h1>Range report</h1>
        <p>
          For {draft.name}. Check the details, check the values, pick the
          programme.
        </p>
      </div>

      <div className={surfaceStyles.stack}>
        {draft.last && (
          <p className={f.last}>
            Last made {shortDate(draft.last.madeAt)}
            {draft.last.sent ? ", shared with them" : ", not shared yet"}.{" "}
            <a href={`/range-report/${draft.last.id}`}>Open it</a>
          </p>
        )}

        <section className={surfaceStyles.panel} aria-labelledby="rr-who">
          <h2 id="rr-who" className={surfaceStyles.h2}>
            1. Check their details
          </h2>
          <p className={surfaceStyles.muted}>
            Ask them on the call. Fix anything that is wrong.
          </p>
          <div className={f.trio}>
            <label className={p.field}>
              Age
              <input
                className={`${s.input} num`}
                inputMode="numeric"
                value={age}
                onChange={(e) => setAge(e.target.value)}
              />
            </label>
            <label className={p.field}>
              Height, cm
              <input
                className={`${s.input} num`}
                inputMode="decimal"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
              />
            </label>
            <label className={p.field}>
              Weight, kg
              <input
                className={`${s.input} num`}
                inputMode="decimal"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
              />
            </label>
          </div>
          <p className={`${p.big} num`}>BMI {bmi ?? "?"}</p>
        </section>

        <section className={surfaceStyles.panel} aria-labelledby="rr-values">
          <h2 id="rr-values" className={surfaceStyles.h2}>
            2. Blood test values
          </h2>
          {draft.reports.length > 0 && draft.canRead ? (
            <div className={p.form}>
              {draft.reports.length > 1 && (
                <label className={p.field}>
                  Report
                  <select
                    className={s.input}
                    value={reportId}
                    onChange={(e) => setReportId(e.target.value)}
                  >
                    {draft.reports.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}, {shortDate(r.addedOn)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className={p.actions}>
                <button
                  type="button"
                  className={p.btnQuiet}
                  disabled={busy !== null}
                  onClick={read}
                >
                  {busy === "read"
                    ? "Reading, about a minute"
                    : "Fill in from the report"}
                </button>
              </div>
              {readNote && <p className={f.note}>{readNote}</p>}
            </div>
          ) : (
            <p className={surfaceStyles.muted}>
              {draft.reports.length
                ? "Type the values in from their report. Leave a test empty if it is not on the report."
                : "No report is on their record yet. Type the values in from the report they sent you."}
            </p>
          )}

          {GROUPS.map(([group, label], index) => {
            const markers = draft.markers.filter((m) => m.group === group);
            const rows = group === "other" ? extras : [];
            if (!markers.length && !rows.length) return null;
            const has =
              markers.some((m) => cells[m.code]?.value) || rows.length;
            return (
              <details
                key={group}
                className={f.group}
                open={index < 7 || Boolean(has)}
              >
                <summary>{label}</summary>
                <div className={f.rows}>
                  <div className={f.head} aria-hidden="true">
                    <span>Test</span>
                    <span>Value</span>
                    <span>Normal from</span>
                    <span>to</span>
                  </div>
                  {markers.map((m) => (
                    <div key={m.code} className={f.row}>
                      <span className={f.name}>
                        {m.name}
                        {m.unit && <small> {m.unit}</small>}
                      </span>
                      <input
                        className={`${f.cell} num`}
                        inputMode="decimal"
                        aria-label={`${m.name} value`}
                        value={cells[m.code]?.value ?? ""}
                        onChange={(e) => set(m.code, "value", e.target.value)}
                      />
                      <input
                        className={`${f.cell} ${f.range} num`}
                        inputMode="decimal"
                        aria-label={`${m.name} normal from`}
                        placeholder={text(m.low)}
                        value={cells[m.code]?.low ?? ""}
                        onChange={(e) => set(m.code, "low", e.target.value)}
                      />
                      <input
                        className={`${f.cell} ${f.range} num`}
                        inputMode="decimal"
                        aria-label={`${m.name} normal to`}
                        placeholder={text(m.high)}
                        value={cells[m.code]?.high ?? ""}
                        onChange={(e) => set(m.code, "high", e.target.value)}
                      />
                    </div>
                  ))}
                  {rows.map((v) => (
                    <div key={v.name} className={f.row}>
                      <span className={f.name}>
                        {v.name}
                        {v.unit && <small> {v.unit}</small>}
                      </span>
                      <span className={`${f.fixed} num`}>{v.value}</span>
                      <span className={`${f.fixed} num`}>{text(v.low)}</span>
                      <span className={`${f.fixed} num`}>
                        {text(v.high)}
                        <button
                          type="button"
                          className={f.drop}
                          aria-label={`Remove ${v.name}`}
                          onClick={() =>
                            setExtras((now) => now.filter((x) => x !== v))
                          }
                        >
                          Remove
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            );
          })}
          <p className={surfaceStyles.muted}>
            The normal range is the one printed on their report. Leave it empty
            to use ours (shown in grey).
          </p>
        </section>

        <section className={surfaceStyles.panel} aria-labelledby="rr-plan">
          <h2 id="rr-plan" className={surfaceStyles.h2}>
            3. Programme
          </h2>
          <label className={p.field}>
            Programme to recommend
            <select
              className={s.input}
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
            >
              {draft.plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.months} {plan.months === 1 ? "month" : "months"}:{" "}
                  {formatRupees(plan.priceRupees)}
                  {plan.mrpRupees && plan.mrpRupees > plan.priceRupees
                    ? ` (MRP ${formatRupees(plan.mrpRupees)})`
                    : ""}
                </option>
              ))}
            </select>
          </label>
          <label className={p.field}>
            Medicine the doctor named
            <select
              className={s.input}
              value={packs.some((m) => m.id === medicine) ? medicine : ""}
              onChange={(e) => setMedicine(e.target.value)}
            >
              <option value="">Without medicine</option>
              {packs.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}, {m.months} months: {formatRupees(m.priceRupees)}{" "}
                  (MRP {formatRupees(m.mrpRupees)})
                </option>
              ))}
            </select>
          </label>
          {plan && (
            <p className={`${p.big} num`}>
              They pay{" "}
              {formatRupees(plan.priceRupees + (pack?.priceRupees ?? 0))}
              {(plan.mrpRupees ?? 0) + (pack?.mrpRupees ?? 0) >
                plan.priceRupees + (pack?.priceRupees ?? 0) &&
                `, MRP ${formatRupees((plan.mrpRupees ?? plan.priceRupees) + (pack?.mrpRupees ?? 0))}`}
            </p>
          )}
          <p className={surfaceStyles.muted}>
            Pick the medicine the doctor said on the call. A pack is one pen a
            month, stepped up month by month, and no longer than the programme.
          </p>
        </section>

        {problem && (
          <p className={s.problem} role="alert">
            {problem}
          </p>
        )}
        <div className={p.actions}>
          <button
            type="button"
            className={p.btn}
            disabled={busy !== null || filled < 3 || !planId}
            onClick={make}
          >
            {busy === "make" ? "Making" : "Make the report"}
          </button>
          <span className={`${surfaceStyles.muted} num`}>
            {filled} {filled === 1 ? "value" : "values"} filled in
          </span>
        </div>
      </div>
    </div>
  );
}

export default function RangeReportForm({
  patientId,
  back,
}: {
  patientId: string;
  /** the lead's page */
  back: string;
}) {
  const draft = useApiResource(`range-draft-${patientId}`, () =>
    getRangeReportDraft(patientId),
  );
  if (draft.error && !draft.data)
    return (
      <div className={surfaceStyles.page}>
        <BackLink href={back} label="Back" />
        <ErrorNotice message={draft.error} onRetry={draft.reload} />
      </div>
    );
  if (!draft.data)
    return (
      <div className={surfaceStyles.page}>
        <LoadingSkeleton />
      </div>
    );
  return <Form patientId={patientId} back={back} draft={draft.data} />;
}
