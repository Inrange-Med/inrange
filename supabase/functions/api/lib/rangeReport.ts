// The range report (3 Dec 2026 call; the client's own sample, "Range Report.pdf", is the design): a patient's
// blood test explained in plain words, with the programme their counsellor recommends. Everything here is
// worked out from values a person has checked, with fixed wording per marker: no sentence is written by a
// model, so nothing can be invented, and the same values always make the same report.
//   - a value's range is the lab's own when the lab printed one (ranges differ by lab and method), else ours
//   - the "hidden markers" use the standard published formulas (HOMA-IR, TG:HDL, TyG, atherogenic index,
//     remnant cholesterol)
//   - targets are halfway to the range by the end of the programme and in range by month 12: targets, not promises
// `deno run lib/rangeReport.ts` checks it against the sample's own figures.
// CONFIRM with the medical lead: every sentence in PROBLEMS and NOTES below, and the default ranges.

export type Sex = "Male" | "Female" | "Other" | null;
/** One value as the salesperson confirmed it. `code` is ours (MARKERS) or "" for a marker we do not know. */
export type Value = { code: string; name: string; value: number; unit: string; low: number | null; high: number | null };
export type Status = "IN" | "EDGE" | "HIGH" | "LOW";
type Group = "sugar" | "heart" | "liver" | "kidney" | "thyroid" | "inflammation" | "vitamins" | "blood" | "other";

export type Marker = { code: string; name: string; unit: string; group: Group; dp: number; low: number | null; high: number | null;
  /** men's range where it differs */ m?: [number | null, number | null];
  /** in range but worth watching above this */ watch?: number; alias: RegExp };

const M = (code: string, name: string, unit: string, group: Group, dp: number, low: number | null, high: number | null, alias: RegExp,
  more: Partial<Marker> = {}): Marker => ({ code, name, unit, group, dp, low, high, alias, ...more });

// Order matters for matching a lab's name: ratios and the longer names come before the names they contain.
export const MARKERS: Marker[] = [
  M("HBA1C", "HbA1c", "%", "sugar", 1, null, 5.6, /hba1c|glyc(osyl)?ated/i),
  M("EAG", "Estimated average glucose", "mg/dL", "sugar", 0, null, 117, /average glucose|\beag\b/i),
  M("FBS", "Fasting blood sugar", "mg/dL", "sugar", 0, 70, 99, /fasting (blood )?(sugar|glucose)|glucose.*fasting|\bfbs\b/i),
  M("HOMA", "HOMA-IR", "", "sugar", 1, null, 2.5, /homa/i),
  M("INSULIN", "Fasting insulin", "µIU/mL", "sugar", 1, 2.6, 24.9, /insulin/i, { watch: 15 }),
  M("TC_HDL", "Total cholesterol / HDL ratio", "", "heart", 1, null, 4.5, /(total )?chol\w*\s*[/:]\s*hdl|chol.*hdl.*ratio/i),
  M("LDL_HDL", "LDL / HDL ratio", "", "heart", 1, null, 3.5, /ldl\s*[/:]\s*hdl|ldl.*hdl.*ratio/i),
  M("NONHDL", "Non-HDL cholesterol", "mg/dL", "heart", 0, null, 130, /non[\s-]*hdl/i),
  M("VLDL", "VLDL cholesterol", "mg/dL", "heart", 0, null, 30, /vldl/i),
  M("LDL", "LDL cholesterol", "mg/dL", "heart", 0, null, 100, /\bldl\b/i),
  M("HDL", "HDL (good cholesterol)", "mg/dL", "heart", 0, 50, null, /\bhdl\b/i, { m: [40, null] }),
  M("TG", "Triglycerides", "mg/dL", "heart", 0, null, 150, /triglycerid/i),
  M("TC", "Total cholesterol", "mg/dL", "heart", 0, null, 200, /cholesterol/i),
  M("SGOT_SGPT", "SGOT / SGPT ratio", "", "liver", 2, null, null, /(sgot|ast)\s*[/:]\s*(sgpt|alt)|ast.*alt.*ratio/i),
  M("SGPT", "SGPT (ALT)", "U/L", "liver", 0, null, 35, /sgpt|\balt\b|alanine/i),
  M("SGOT", "SGOT (AST)", "U/L", "liver", 0, null, 35, /sgot|\bast\b|aspartate/i),
  M("EGFR", "eGFR", "mL/min", "kidney", 0, 90, null, /e\s*gfr|glomerular/i),
  M("CREAT", "Creatinine", "mg/dL", "kidney", 2, 0.5, 1.1, /creatinine/i, { m: [0.7, 1.3] }),
  M("TSH", "TSH", "µIU/mL", "thyroid", 2, 0.4, 4.0, /\btsh\b|thyroid stimulating/i),
  M("T3", "Total T3", "ng/dL", "thyroid", 0, 80, 200, /\bt3\b|triiodothyronine/i),
  M("T4", "Total T4", "µg/dL", "thyroid", 1, 5.1, 14.1, /\bt4\b|thyroxine/i),
  M("HSCRP", "hs-CRP", "mg/L", "inflammation", 1, null, 3.0, /crp|c[\s-]*reactive/i),
  M("VITD", "Vitamin D", "ng/mL", "vitamins", 0, 30, 100, /vitamin\s*d|25[\s-]*oh/i),
  M("B12", "Vitamin B12", "pg/mL", "vitamins", 0, 211, 911, /b\s*12|cobalamin/i),
  M("HB", "Haemoglobin", "g/dL", "blood", 1, 12.0, 15.0, /ha?emoglobin|\bhb\b/i, { m: [13.0, 17.0] }),
  M("RBC", "Total RBC count", "mill/µL", "blood", 2, 3.8, 4.8, /\brbc\b|red (blood )?cell count/i, { m: [4.5, 5.5] }),
  M("WBC", "Total WBC count", "×10³/µL", "blood", 1, 4, 10, /\bwbc\b|\btlc\b|leu[ck]ocyte count|white (blood )?cell/i),
  M("PLT", "Platelet count", "lakh/µL", "blood", 2, 1.5, 4.1, /platelet count|\bplt\b/i),
  M("HCT", "Haematocrit", "%", "blood", 1, 36, 46, /ha?ematocrit|\bhct\b|\bpcv\b/i, { m: [40, 50] }),
  M("MCHC", "MCHC", "g/dL", "blood", 1, 31.5, 34.5, /\bmchc\b/i),
  M("MCH", "MCH", "pg", "blood", 1, 27, 32, /\bmch\b/i),
  M("MCV", "MCV", "fL", "blood", 1, 83, 101, /\bmcv\b/i),
  M("RDW", "RDW", "%", "blood", 1, 11.6, 14.0, /\brdw\b/i),
  M("MPV", "MPV", "fL", "blood", 1, 7.5, 12.5, /\bmpv\b/i),
  M("NEUT", "Neutrophils", "%", "blood", 0, 40, 80, /neutrophil/i),
  M("LYMPH", "Lymphocytes", "%", "blood", 0, 20, 40, /lymphocyte/i),
  M("EOS", "Eosinophils", "%", "blood", 0, 1, 6, /eosinophil/i),
  M("MONO", "Monocytes", "%", "blood", 0, 2, 10, /monocyte/i),
  M("BASO", "Basophils", "%", "blood", 0, 0, 2, /basophil/i),
  M("CORTISOL", "Cortisol (morning)", "µg/dL", "other", 1, 6.2, 19.4, /cortisol/i),
  M("MG", "Magnesium", "mg/dL", "other", 1, 1.6, 2.6, /magnesium/i),
  M("AMYLASE", "Amylase", "U/L", "other", 0, 28, 100, /amylase/i),
  M("LIPASE", "Lipase", "U/L", "other", 0, 13, 60, /lipase/i),
];
const BY_CODE = new Map(MARKERS.map((m) => [m.code, m]));
/** Our marker for a lab's name ("absolute" counts are other markers than the percentages we keep). */
export const markerFor = (name: string) => (/absolute|\babs\b/i.test(name) ? undefined : MARKERS.find((m) => m.alias.test(name)));
/** Our range for a marker, for this patient. */
export function rangeOf(m: Marker, sex: Sex): [number | null, number | null] {
  return sex === "Male" && m.m ? m.m : [m.low, m.high];
}

const EDGE = 0.06; // within 6% of the range's width (or of its one limit) counts as "close to the edge"
export function statusOf(v: number, low: number | null, high: number | null, watch?: number): Status {
  if (high != null && v > high) return "HIGH";
  if (low != null && v < low) return "LOW";
  if (watch != null && v > watch) return "EDGE";
  if (low != null && high != null) return Math.min(high - v, v - low) <= EDGE * (high - low) ? "EDGE" : "IN";
  if (high != null) return high - v <= EDGE * high ? "EDGE" : "IN";
  if (low != null) return v - low <= EDGE * low ? "EDGE" : "IN";
  return "IN";
}

const round = (v: number, dp: number) => Number(v.toFixed(dp));
const show = (v: number, dp: number) => v.toFixed(dp);
const refWords = (low: number | null, high: number | null) =>
  low != null && high != null ? `${low} to ${high}` : high != null ? `up to ${high}` : low != null ? `${low} and above` : "";

export type Row = { code: string; name: string; value: string; unit: string; ref: string; status: Status;
  /** where the value and the range sit on the bar, 0 to 1 */ at: number; from: number; to: number };

/** Where things sit on a row's bar: the range in the middle part, room either side for values outside it. */
function bar(v: number, low: number | null, high: number | null) {
  const [a, b] = low != null && high != null ? [low - (high - low) * 0.6, high + (high - low) * 0.6]
    : high != null ? [0, high * 1.8] : low != null ? [low * 0.3, low * 1.9] : [0, v * 2 || 1];
  const pos = (x: number) => Math.min(0.97, Math.max(0.03, (x - a) / (b - a)));
  return { at: pos(v), from: low != null ? pos(low) : 0, to: high != null ? pos(high) : 1 };
}

export type Plan = { name: string; months: number; priceRupees: number; mrpRupees?: number | null; doctorConsults: number | null; coachCalls: number | null };
/**
 * The medicine the plan is sold with (pricing sheet "With Medication", 5 Dec 2026): a pack of 3 or 6 months, one
 * pen a month on the usual step-up, at the printed MRP and at the customer's price after the pack's discount.
 * Only what a customer is shown: never a cost, a floor or a margin.
 */
export type Medicine = { name: string; months: number; doses: string[]; mrpRupees: number; priceRupees: number; discountPercent: number };
export type Input = {
  patient: { name: string; age: number; sex: Sex; heightCm: number; weightKg: number };
  values: Value[];
  plan: Plan;
  /** the other plan lengths on sale, for "Also available as" */
  otherMonths?: number[];
  /** the medicine the doctor named on the call, chosen by the counsellor (5 Dec 2026 call) */
  medicine: Medicine | null;
  doctor: { name: string; qualification: string | null; registration: string | null } | null;
  counsellor: string | null;
  /** the sample was collected at home through us */
  atHome?: boolean;
  madeOn: string;
};

type Problem = { title: string; text: string; chips: string[] };
export type RangeReport = {
  v: 2; madeOn: string;
  patient: Input["patient"] & { first: string; bmi: number; bmiBand: string };
  doctor: Input["doctor"]; counsellor: string | null;
  counts: { in: number; edge: number; out: number; total: number };
  short: string; goodNote: string | null; sumNote: string | null;
  good: Row[]; out: Row[]; edge: Row[];
  problems: Problem[];
  hidden: (Row & { target: string; text: string })[];
  ahead: { when: string; text: string }[];
  targets: { midMonth: number; rows: { name: string; now: string; mid: string; end: string }[] };
  /** only with a medicine: what the published trial saw, for their weight */
  possible: { fromKg: number; toKg: number; lossKg: number; firstKg: number } | null;
  plan: { name: string; months: number; priceRupees: number; mrpRupees: number | null; lines: string[]; medicine: Medicine | null; also: string | null;
    /** the programme and the medicine pack together: the printed price, what they pay and what they save */
    total: { mrpRupees: number; priceRupees: number; saveRupees: number; perMonthRupees: number } };
  /** tests worth adding, from what the values suggest */
  suggest: { tests: string[]; text: string } | null;
  atHome: boolean;
};

/** Indian adults (WHO Asia-Pacific): healthy 18.5 to 22.9, overweight from 23, obese from 25. */
export const bmiBand = (bmi: number) => (bmi < 18.5 ? "Underweight" : bmi < 23 ? "Healthy range" : bmi < 25 ? "Overweight range" : "Obese range");
/** Share of weight lost by a month: 5% by month 4, 12% by month 12, straight lines between (the sample's own targets). */
const lossAt = (month: number) => (month <= 4 ? (5 * month) / 4 : 5 + (7 * (Math.min(month, 12) - 4)) / 8) / 100;

const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const firstName = (name: string) => name.trim().split(/\s+/)[0] || "you";

export function buildReport(input: Input): RangeReport {
  const { patient: p } = input;
  const bmi = round(p.weightKg / (p.heightCm / 100) ** 2, 1);
  const got = new Map<string, number>();
  for (const v of input.values) if (v.code && BY_CODE.has(v.code)) got.set(v.code, v.value);
  const has = (...codes: string[]) => codes.every((c) => got.has(c));
  const g = (c: string) => got.get(c)!;

  // HOMA-IR belongs on the report even when the lab did not print it
  const values = [...input.values];
  if (!got.has("HOMA") && has("FBS", "INSULIN")) {
    const homa = round((g("FBS") * g("INSULIN")) / 405, 1);
    got.set("HOMA", homa);
    values.push({ code: "HOMA", name: "HOMA-IR", value: homa, unit: "", low: null, high: null });
  }

  const rows: Row[] = values.map((v) => {
    const m = BY_CODE.get(v.code);
    const [dl, dh] = m ? rangeOf(m, p.sex) : [null, null];
    const high = v.high ?? (v.low == null ? dh : null);
    // a lower limit of 0 with an upper one is "up to" (the lab prints HbA1c 0 to 5.6, SGPT 0 to 50, 4 Dec 2026): no
    // lower bound for the words, the status or the bar, so a low value is never "close to the edge"
    // ... and a low eosinophil or basophil count is no finding (labs print a lower limit; doctors do not act on it)
    const from = v.low ?? (v.high == null ? dl : null), low = (from === 0 || /eosinophil|basophil/i.test(m?.name ?? v.name)) && high != null ? null : from;
    // the value reads as the lab printed it (0.02 stays 0.02, never "0.0"); only what we work out is rounded
    return { code: v.code, name: m?.name ?? v.name, value: v.code === "HOMA" ? show(v.value, 1) : String(v.value),
      unit: v.unit || m?.unit || "", ref: refWords(low, high), status: statusOf(v.value, low, high, m?.watch), ...bar(v.value, low, high) };
  });
  const st = new Map(rows.filter((r) => r.code).map((r) => [r.code, r.status]));
  const off = (...codes: string[]) => codes.filter((c) => st.has(c) && st.get(c) !== "IN" && st.get(c) !== "EDGE");
  const flagged = (...codes: string[]) => codes.filter((c) => st.has(c) && st.get(c) !== "IN");
  const chip = (c: string) => { const r = rows.find((x) => x.code === c)!; return `${r.name.replace(/ \(.*\)$/, "")} ${r.value}${r.unit === "%" ? "%" : ""}`; };

  // ---- what it adds up to: fixed wording per situation
  const problems: Problem[] = [];
  const ahead: RangeReport["ahead"] = [];
  const sugar = flagged("HBA1C", "FBS", "INSULIN", "HOMA");
  if (off("HBA1C", "FBS", "HOMA").length || sugar.length > 1) {
    const diabetes = (got.get("HBA1C") ?? 0) >= 6.5 || (got.get("FBS") ?? 0) >= 126;
    problems.push(diabetes
      ? { title: "Blood sugar in the diabetes range", chips: sugar.map(chip),
          text: "Your sugar readings are in the range doctors call diabetes. Your doctor confirms this and plans the treatment with you. It responds well to steady weight loss, changes in food and, where needed, medicine." }
      : { title: "Early insulin resistance", chips: sugar.map(chip),
          text: "Your body is producing more insulin than it should to keep your sugar steady. This is what drives hunger, cravings and weight around the middle, and it's why dieting alone hasn't held." });
    ahead.push(diabetes
      ? { when: "Over time", text: "Sugar that stays high slowly strains the eyes, kidneys, nerves and heart. Bringing it down early protects them." }
      : (got.get("HBA1C") ?? 0) >= 5.7
        ? { when: "1 to 2 years", text: `Your HbA1c of ${show(g("HBA1C"), 1)}% is in the prediabetes range. Without changes, it often keeps rising toward type 2 diabetes.` }
        : { when: "1 to 2 years", text: "Insulin that stays high makes weight easier to gain, and often shows up later as rising sugar." });
  }
  const heart = off("TC", "TG", "HDL", "LDL", "NONHDL", "HSCRP");
  if (heart.length) {
    const lipids = heart.filter((c) => c !== "HSCRP");
    const pattern = st.get("TG") === "HIGH" && st.get("HDL") === "LOW";
    problems.push({ title: "Heart and cholesterol risk", chips: heart.map(chip),
      text: [pattern ? "Your cholesterol pattern, high triglycerides with low HDL, is the one most linked to excess weight."
        : lipids.length ? "Some of your cholesterol values are outside the range that protects the heart." : "",
        st.get("HSCRP") === "HIGH" ? (lipids.length ? "Your raised hs-CRP shows low-grade inflammation on top of it." : "Your raised hs-CRP shows low-grade inflammation in the body.") : ""].filter(Boolean).join(" ") });
    ahead.push({ when: "2 to 5 years", text: pattern && st.get("HSCRP") === "HIGH" ? "High triglycerides, low HDL and inflammation together steadily raise the risk of heart disease."
      : "Cholesterol and inflammation values like these, left as they are, steadily raise the risk of heart disease." });
  }
  const liver = off("SGPT", "SGOT");
  if (liver.length) {
    problems.push({ title: "Liver under strain", chips: liver.map(chip),
      text: "A raised SGPT often reflects fat building up in the liver. It usually improves as weight comes down." });
    ahead.push({ when: "Over time", text: "A raised SGPT with extra weight often means a fatty liver, which can progress if the weight stays on." });
  }
  const low = off("VITD", "B12", "HB");
  if (low.length)
    problems.push({ title: "Low nutrients", chips: low.map(chip),
      text: [low.includes("VITD") ? "Your vitamin D is low." : "", low.includes("B12") ? "Your vitamin B12 is low." : "",
        low.includes("HB") ? "Your haemoglobin is low, which can leave you tired and low on energy." : "",
        "These are simple to correct once your doctor confirms the cause."].filter(Boolean).join(" ") });
  if (off("TSH", "T3", "T4").length)
    problems.push({ title: "Thyroid needs a look", chips: off("TSH", "T3", "T4").map(chip),
      text: "A thyroid value is outside its range. The thyroid affects weight and energy, so your doctor checks this before planning your treatment." });
  if (off("CREAT", "EGFR").length)
    problems.push({ title: "Kidneys need a look", chips: off("CREAT", "EGFR").map(chip),
      text: "A kidney value is outside its range. Your doctor reviews this first, because it decides which treatments are safe for you." });

  // ---- what the lab report does not print
  const hidden: RangeReport["hidden"] = [];
  const hide = (name: string, v: number, dp: number, target: number, text: string) =>
    hidden.push({ code: "", name, value: v.toFixed(dp), unit: "", ref: "", status: v > target ? "HIGH" : "IN", target: `target below ${target}`, text, ...bar(v, null, target) });
  if (has("TG", "HDL")) {
    hide("Triglyceride : HDL ratio", g("TG") / g("HDL"), 1, 3.0, "One of the clearest early signs of insulin resistance. It shows up even when sugar readings still look fine.");
    hide("Atherogenic index", Math.log10(g("TG") / 88.57 / (g("HDL") / 38.67)), 2, 0.11, "Shows how harmful your cholesterol particles are likely to be. Above 0.21 is the higher-risk band.");
  }
  if (has("TG", "FBS")) hide("TyG index", Math.log((g("TG") * g("FBS")) / 2), 2, 8.5, "Combines your triglycerides and fasting sugar. It tracks closely with detailed insulin resistance tests.");
  if (has("TC", "LDL", "HDL")) hide("Remnant cholesterol", g("TC") - g("LDL") - g("HDL"), 0, 30, "Cholesterol carried in triglyceride-rich particles. Linked to heart risk even when LDL looks manageable.");

  // ---- targets
  const midMonth = input.plan.months >= 12 ? 6 : input.plan.months;
  const targets: RangeReport["targets"]["rows"] = [
    { name: "Weight", now: `${round(p.weightKg, 1)} kg`, mid: `< ${(p.weightKg * (1 - lossAt(midMonth))).toFixed(1)}`, end: `< ${(p.weightKg * 0.88).toFixed(1)} kg` },
    { name: "BMI", now: bmi.toFixed(1), mid: `< ${(bmi * (1 - lossAt(midMonth))).toFixed(1)}`, end: `< ${(bmi * 0.88).toFixed(1)}` },
  ];
  for (const code of ["HBA1C", "FBS", "HOMA", "TG", "HDL", "LDL", "NONHDL", "SGPT", "HSCRP", "VITD", "B12", "HB"]) {
    const s = st.get(code);
    if (s !== "HIGH" && s !== "LOW") continue;
    const m = BY_CODE.get(code)!, v = g(code), row = rows.find((r) => r.code === code)!;
    const given = values.find((x) => x.code === code)!;
    const [dl, dh] = rangeOf(m, p.sex);
    const goal = s === "HIGH" ? (given.high ?? dh)! : (given.low ?? dl)!;
    const sign = s === "HIGH" ? "<" : ">";
    targets.push({ name: m.name.replace(/ \(.*\)$/, ""), now: `${row.value}${row.unit ? ` ${row.unit}` : ""}`,
      mid: `${sign} ${show(round(v + (goal - v) / 2, m.dp), m.dp)}`, end: `${sign} ${show(goal, m.dp)}` });
  }

  // ---- the counts and the notes
  const out = rows.filter((r) => r.status === "HIGH" || r.status === "LOW");
  const edge = rows.filter((r) => r.status === "EDGE");
  const good = rows.filter((r) => r.status === "IN");
  const fine = (label: string, ...codes: string[]) => (codes.some((c) => st.has(c)) && !flagged(...codes).length ? label : "");
  const strengths = [fine("kidneys", "CREAT", "EGFR"), fine("thyroid", "TSH"), fine("liver", "SGPT", "SGOT"), fine("blood sugar", "HBA1C", "FBS")].filter(Boolean);
  const count = (k: number) => ["no", "one", "two", "three", "four", "five", "six"][k] ?? String(k);
  const n = problems.length;
  const short = !rows.length ? ""
    : !out.length ? `This is a good report. All ${rows.length} of your values are in range${edge.length ? `, with ${edge.length} close to the edge` : ""}. The plan is to keep them there while your weight comes down.`
    : `This isn't a bad report.${strengths.length ? ` Your ${list(strengths)} ${strengths.length === 1 && !/s$/.test(strengths[0]) ? "is" : "are"} healthy.` : ""} But ${out.length} ${out.length === 1 ? "value is" : "values are"} out of range${
        n > 1 ? `, and they aren't random. They point to ${count(n)} things, and all ${count(n)} can be improved.` : n === 1 ? `, and ${out.length === 1 ? "it" : "they"} can be improved.` : "."}`;
  const openOptions = fine("kidneys", "CREAT", "EGFR") && fine("thyroid", "TSH");

  // a patient with no consultation yet has no doctor: the lines then name none ("4 doctor reviews, one every month")
  // tests worth adding (the sample's "worth adding, if your doctor agrees")
  const iron = st.get("HB") === "LOW" || st.get("MCV") === "LOW";
  const fatty = st.get("SGPT") === "HIGH";
  const suggest = iron || fatty ? {
    tests: [iron ? "Ferritin and iron studies" : "", fatty ? "Liver ultrasound" : ""].filter(Boolean),
    text: [iron ? `Your haemoglobin${st.has("MCV") && st.get("MCV") !== "IN" ? " and MCV suggest" : " suggests"} your iron stores may be low` : "",
      fatty ? `${iron ? "and your" : "Your"} SGPT suggests looking at your liver` : ""].filter(Boolean).join(", ") + ".",
  } : null;
  const plan = input.plan, mrp = Math.max(plan.mrpRupees ?? 0, plan.priceRupees), pay = plan.priceRupees + (input.medicine?.priceRupees ?? 0);
  return {
    v: 2, madeOn: input.madeOn,
    patient: { ...p, first: firstName(p.name), bmi, bmiBand: bmiBand(bmi) },
    doctor: input.doctor, counsellor: input.counsellor,
    counts: { in: good.length, edge: edge.length, out: out.length, total: rows.length },
    short,
    goodNote: openOptions ? "Your kidneys and thyroid are working well, which matters: it means we have every option open when we plan your treatment." : null,
    sumNote: n > 1 ? `The good news is that ${n === 2 ? "both" : `all ${count(n)}`} respond to the same things: steady weight loss, better food, more movement and, if needed, the right medicine. Fix the first one and the other${n === 2 ? " usually follows" : ` ${count(n - 1)} usually follow`}.` : null,
    good, out, edge, problems, hidden, ahead,
    targets: { midMonth, rows: targets },
    // Jastreboff et al., NEJM 2022: 20.9% at 72 weeks in the highest-dose group; the page says so and that results vary
    possible: input.medicine ? { fromKg: p.weightKg, toKg: Math.round(p.weightKg * 0.79), lossKg: Math.round(p.weightKg * 0.21), firstKg: round(p.weightKg * 0.05, 1) } : null,
    plan: {
      name: input.medicine ? "inrange GLP-1 programme" : "inrange programme", months: plan.months, priceRupees: plan.priceRupees,
      mrpRupees: mrp > plan.priceRupees ? mrp : null, medicine: input.medicine,
      also: input.otherMonths?.length ? `Also available as ${list(input.otherMonths.map(String))} month plans` : null,
      total: { mrpRupees: mrp + (input.medicine?.mrpRupees ?? 0), priceRupees: pay, saveRupees: mrp + (input.medicine?.mrpRupees ?? 0) - pay,
        perMonthRupees: Math.round(pay / plan.months) },
      // the sample's own five lines
      lines: [
        `Monthly doctor reviews${input.doctor ? ` with ${input.doctor.name}` : ""}`,
        "Your coach, with weekly WhatsApp check-ins",
        "A food plan built around your home kitchen",
        "Repeat tests to measure your progress",
        input.medicine ? `${input.medicine.name} for ${input.medicine.months} months, from our own licensed pharmacy` : "Medicine only if prescribed, at printed MRP",
      ],
    },
    suggest,
    atHome: Boolean(input.atHome),
  };
}

/** What the salesperson sent, made safe: numbers in sane bounds, text short, at most 120 values. */
export function cleanValues(raw: unknown): Value[] {
  const num = (x: unknown) => (x === null || x === undefined || x === "" || !Number.isFinite(Number(x)) ? null : Number(x));
  const out: Value[] = [];
  for (const r of Array.isArray(raw) ? raw.slice(0, 120) : []) {
    const value = num(r?.value);
    const code = BY_CODE.has(String(r?.code)) ? String(r.code) : "";
    const name = String(r?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || BY_CODE.get(code)?.name || "";
    if (value === null || value < 0 || value > 100000 || !name) continue;
    if (code && out.some((o) => o.code === code)) continue;
    out.push({ code, name, value, unit: String(r?.unit ?? "").trim().slice(0, 20), low: num(r?.low), high: num(r?.high) });
  }
  return out;
}

// deno run lib/rangeReport.ts: the client's sample (Priya, 2 Dec 2026) must come out with its own figures
if (import.meta.main) {
  const sample: Record<string, number> = { TSH: 3.1, CREAT: 0.78, EGFR: 98, B12: 310, WBC: 7.2, PLT: 2.6, RDW: 13.4, MCHC: 32.6,
    HBA1C: 5.9, FBS: 104, TC: 212, TG: 186, HDL: 39, LDL: 136, NONHDL: 173, SGPT: 48, HSCRP: 4.2, VITD: 14, HB: 11.6,
    INSULIN: 18.6, MCV: 83.4, SGOT: 33, LDL_HDL: 3.5, EOS: 6 };
  const r = buildReport({
    patient: { name: "Priya Sharma", age: 38, sex: "Female", heightCm: 162, weightKg: 84 },
    values: Object.entries(sample).map(([code, value]) => ({ code, name: "", value, unit: "", low: null, high: null })),
    plan: { name: "inrange 3 months", months: 3, priceRupees: 16999, mrpRupees: 20000, doctorConsults: 3, coachCalls: 12 }, otherMonths: [6, 12],
    medicine: { name: "Wegovy FlexTouch", months: 3, doses: ["0.25 mg", "0.5 mg", "1 mg"], mrpRupees: 22860, priceRupees: 19888, discountPercent: 13 },
    doctor: { name: "Dr. Rohan Verma", qualification: "MBBS, MD", registration: null }, counsellor: "Ananya", madeOn: "2026-12-02",
  });
  const eq = (what: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
  eq("bmi", r.patient.bmi, 32); eq("band", r.patient.bmiBand, "Obese range");
  eq("out", r.out.map((x) => x.code).sort(), ["FBS", "HB", "HBA1C", "HDL", "HOMA", "HSCRP", "LDL", "NONHDL", "SGPT", "TC", "TG", "VITD"]);
  eq("edge", r.edge.map((x) => x.code).sort(), ["EOS", "INSULIN", "LDL_HDL", "MCV", "SGOT"]);
  eq("in", r.good.map((x) => x.code).sort(), ["B12", "CREAT", "EGFR", "MCHC", "PLT", "RDW", "TSH", "WBC"]);
  eq("homa", r.out.find((x) => x.code === "HOMA")!.value, "4.8");
  eq("hidden", r.hidden.map((h) => h.value), ["4.8", "0.32", "9.18", "37"]);
  eq("weight", r.targets.rows[0], { name: "Weight", now: "84 kg", mid: "< 80.9", end: "< 73.9 kg" });
  eq("possible", r.possible, { fromKg: 84, toKg: 66, lossKg: 18, firstKg: 4.2 });
  eq("problems", r.problems.map((x) => x.title), ["Early insulin resistance", "Heart and cholesterol risk", "Liver under strain", "Low nutrients"]);
  eq("men", statusOf(45, ...rangeOf(BY_CODE.get("HDL")!, "Male")), "IN");
  eq("names", [markerFor("LDL/HDL Ratio")?.code, markerFor("Non - HDL Cholesterol")?.code, markerFor("Cholesterol - Total")?.code, markerFor("Absolute Eosinophil Count")?.code, markerFor("SGPT/ALT")?.code], ["LDL_HDL", "NONHDL", "TC", undefined, "SGPT"]);
  eq("clean", cleanValues([{ code: "TG", value: "186" }, { code: "TG", value: 1 }, { name: "x", value: "abc" }, { name: "Uric acid", value: 5.1, high: 6 }]).length, 2);
  // the first real lab report (4 Dec 2026): one-sided ranges sent as 0 to <high>, and a patient with no doctor yet
  const lab = (code: string, value: number, low: number | null, high: number | null) => ({ code, name: "", value, unit: "", low, high });
  const realInput: Input = {
    patient: { name: "Ravi Kumar", age: 44, sex: "Male", heightCm: 172, weightKg: 92 },
    values: [lab("HBA1C", 5.2, 0, 5.6), lab("TC", 210, 0, 200), lab("SGPT", 2, 0, 50), lab("BASO", 0.5, null, null), lab("HB", 14, 13, 17)],
    plan: { name: "inrange 4 months", months: 4, priceRupees: 9999, doctorConsults: 4, coachCalls: 4 }, medicine: null,
    doctor: null, counsellor: "Sahista", madeOn: "2026-12-04",
  };
  const real = buildReport(realInput);
  const row = (code: string) => [...real.good, ...real.edge, ...real.out].find((x) => x.code === code)!;
  eq("up to", ["HBA1C", "TC", "SGPT", "BASO"].map((c) => row(c).ref), ["up to 5.6", "up to 200", "up to 50", "up to 2"]);
  eq("up to status", ["HBA1C", "TC", "SGPT", "BASO", "HB"].map((c) => row(c).status), ["IN", "HIGH", "IN", "IN", "IN"]);
  eq("up to bar", [row("SGPT").from, row("HB").from > 0], [0, true]);
  eq("no doctor", real.plan.lines[0], "Monthly doctor reviews");
  eq("plan card", [r.plan.name, r.plan.also, r.plan.lines[0], r.plan.lines[4]], ["inrange GLP-1 programme", "Also available as 6 and 12 month plans", "Monthly doctor reviews with Dr. Rohan Verma", "Wegovy FlexTouch for 3 months, from our own licensed pharmacy"]);
  // the pricing sheet's own row: 3M Program + 3M Wegovy, package MRP 42,860, to the customer 36,887
  eq("package", r.plan.total, { mrpRupees: 42860, priceRupees: 36887, saveRupees: 5973, perMonthRupees: 12296 });
  eq("short", r.short, "This isn't a bad report. Your kidneys and thyroid are healthy. But 12 values are out of range, and they aren't random. They point to four things, and all four can be improved.");
  eq("suggest", r.suggest, { tests: ["Ferritin and iron studies", "Liver ultrasound"], text: "Your haemoglobin and MCV suggest your iron stores may be low, and your SGPT suggests looking at your liver." });
  console.log("range report: ok");
}
