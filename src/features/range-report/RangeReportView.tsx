"use client";

/*
  The range report, laid out as the client's own PDF ("Range Report.pdf", 2 Dec 2026): A4 sheets, each a
  numbered section or two on the report's mist, with the wordmark and "range report · name · page / pages"
  at the foot. On a screen the sheets sit one under another and shrink to fit a phone; "Save as PDF" prints
  them one sheet to a page. Every figure and sentence that depends on the patient comes from the backend,
  kept as it was made; the fixed words here are the sample's.
  A salesperson or an admin also gets the bar at the top: share it, send the link from their own WhatsApp,
  save it as a PDF. The patient opens it only once it is shared.
*/

import { type ReactNode, useEffect, useState } from "react";
import ErrorNotice from "@/components/ui/ErrorNotice";
import LoadingSkeleton from "@/components/ui/LoadingSkeleton";
import Wordmark from "@/components/ui/Wordmark";
import { useApiResource } from "@/hooks/useApiResource";
import { shortDate } from "@/lib/format/dateTime";
import { formatRupees } from "@/lib/format/money";
import { errorMessage } from "@/lib/http/apiClient";
import { getRangeReport, sendRangeReport } from "@/services/rangeReportService";
import type {
  MarkerStatus,
  RangeReport,
  RangeReportPage,
  ReportRow,
} from "@/types/rangeReport";
import r from "./RangeReportView.module.css";

const STATUS: Record<MarkerStatus, string> = {
  IN: "In range",
  EDGE: "Borderline",
  HIGH: "High",
  LOW: "Low",
};
const tone = (status: MarkerStatus) =>
  status === "IN" ? "ok" : status === "EDGE" ? "edge" : "out";
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const WORDS = ["no", "one", "two", "three", "four", "five", "six"];
const count = (n: number) => WORDS[n] ?? String(n);
const chunks = <T,>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );
const initials = (name: string) =>
  name
    .replace(/^dr\.?\s+/i, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

/** A section's head: the numbered pill, then the two-tone heading. */
function Head({
  n,
  tag,
  dark,
  soft,
  sub,
}: {
  n: number;
  tag: string;
  dark: string;
  soft: string;
  sub?: string;
}) {
  return (
    <header className={r.head}>
      <p className={r.pill}>
        <b className="num">{String(n).padStart(2, "0")}</b>
        {tag}
      </p>
      {dark && (
        <h2>
          {dark}
          <span>{soft}</span>
        </h2>
      )}
      {sub && <p className={r.sub}>{sub}</p>}
    </header>
  );
}

function Bar({ row }: { row: ReportRow }) {
  return (
    <span className={r.bar} aria-hidden="true">
      <span
        className={r.band}
        style={{ left: pct(row.from), width: pct(row.to - row.from) }}
      />
      <span
        className={r.dot}
        data-tone={tone(row.status)}
        style={{ left: pct(row.at) }}
      />
    </span>
  );
}

function Rows({ rows, more }: { rows: ReportRow[]; more?: string }) {
  return (
    <div className={r.card}>
      <ul className={r.rows}>
        {rows.map((row) => (
          <li key={row.code || row.name} className={r.row}>
            <span className={r.name}>
              {row.name}
              {row.ref && <small>ref {row.ref}</small>}
            </span>
            <Bar row={row} />
            <span className={`${r.value} num`}>
              {row.value}
              {row.unit && <small> {row.unit}</small>}
            </span>
            <span className={r.status} data-tone={tone(row.status)}>
              {STATUS[row.status]}
            </span>
          </li>
        ))}
      </ul>
      {more && <p className={r.fine}>{more}</p>}
    </div>
  );
}

function Note({ children }: { children: string }) {
  return (
    <div className={r.card}>
      <p className={r.label}>Doctor&apos;s note</p>
      <p className={r.lead}>{children}</p>
    </div>
  );
}

/** BMI on the Indian scale: 15 to 40, healthy 18.5 to 22.9, overweight from 23, obese from 25. */
function BmiScale({ bmi, band }: { bmi: number; band: string }) {
  const at = (v: number) => pct((Math.min(40, Math.max(15, v)) - 15) / 25);
  return (
    <div className={r.card}>
      <div className={r.split}>
        <p className={r.strong}>Body mass index</p>
        <p
          className={r.status}
          data-tone={bmi >= 23 || bmi < 18.5 ? "out" : "ok"}
        >
          {band}
        </p>
      </div>
      <div className={r.scale} aria-hidden="true">
        <span data-part="under" style={{ width: at(18.5) }} />
        <span data-part="ok" style={{ width: pct(4.5 / 25) }} />
        <span data-part="over" style={{ width: pct(2 / 25) }} />
        <span data-part="obese" style={{ flex: 1 }} />
        <b className="num" style={{ left: at(bmi) }}>
          {bmi.toFixed(1)}
        </b>
      </div>
      <div className={r.ticks} aria-hidden="true">
        <span style={{ left: 0 }}>15</span>
        <span style={{ left: at(18.5) }}>18.5</span>
        <span style={{ left: at(23) }}>23</span>
        <span style={{ left: at(25) }}>25</span>
        <span style={{ right: 0 }}>40</span>
      </div>
      <p className={r.fine}>
        Healthy range for Indian adults: 18.5 to 22.9 (WHO Asia-Pacific)
      </p>
    </div>
  );
}

const TOMORROW: [string, string][] = [
  [
    "Protein first",
    "Start every meal with dal, paneer, curd, eggs or chicken. It keeps you full and steadies sugar.",
  ],
  [
    "Walk after meals",
    "Ten to fifteen minutes after lunch and dinner. It's one of the simplest ways to lower sugar spikes.",
  ],
  [
    "Drop sweet drinks",
    "Packaged juices, colas and sweet chai add up fast. Swap them for water, chaas or unsweetened tea.",
  ],
];
const CARE: [string, string, string][] = [
  [
    "Your doctor",
    "A doctor who knows your file",
    "The same doctor every time, with a review every month to adjust your plan.",
  ],
  [
    "Your coach",
    "Weekly check-ins on WhatsApp",
    "One minute a week: weight, meals and how you feel. Same-day replies in English, Hindi or Hinglish.",
  ],
  [
    "Your food",
    "Built around your kitchen",
    "Planned around what's already cooked at home, your fasts and your work hours. Nothing separate to cook.",
  ],
  [
    "Your tests",
    "Progress you can measure",
    "Repeat tests check every target on the last page against a real number.",
  ],
];
const MEDICINE: [string, string][] = [
  [
    "It's your doctor's decision",
    "Whether you need any medicine at all is decided by your doctor, after your consult and history. Many plans start with food, activity and sleep.",
  ],
  [
    "It's billed separately",
    "If a GLP-1 based medicine is prescribed, it's charged at the printed MRP, on top of your programme fee.",
  ],
  [
    "You'll know the cost first",
    "Your doctor tells you the monthly cost before writing anything, and you're free to say no. Your programme runs either way.",
  ],
  [
    "It's genuine, and you can check",
    "From our own licensed pharmacy, sealed, with a code you scan to see the batch, expiry and source. Or use any licensed pharmacy you like.",
  ],
];
const CONTENTS: [string, string][] = [
  ["Your report, line by line", "what's working and what isn't"],
  ["What it adds up to", "the things behind your numbers"],
  ["What your report doesn't print", "hidden markers we worked out"],
  ["Where your numbers are headed", "targets for your programme and month 12"],
  ["How we get you there", "your programme, and your next steps"],
];

/** The last word: what happens next, and the mark. On the plan's sheet, or its own when a medicine pack fills that one. */
function NextSteps({ n, report }: { n: number; report: RangeReport }) {
  return (
    <>
      <Head n={n} tag="next steps" dark="" soft="" />
      <ol className={`${r.card} ${r.next}`}>
        <li>
          Tell {report.counsellor ?? "your counsellor"} you&apos;d like to
          start, on WhatsApp
        </li>
        <li>
          {report.doctor?.name ?? "Your doctor"} finalises your plan, and a
          prescription only if it&apos;s right for you
        </li>
        <li>Your coach calls to set up your food plan and first week</li>
        <li>Your first check-in, at the end of week one</li>
      </ol>
      <div className={r.top}>
        <Wordmark height={30} />
        <p className={r.strong}>get in range now.</p>
      </div>
    </>
  );
}

/** The report as its sheets, in the sample's order. A sheet with nothing to say is left out. */
function sheets(report: RangeReport): ReactNode[] {
  const { patient, counts, doctor } = report;
  const first = patient.first.toLowerCase();
  const out: ReactNode[] = [];
  let n = 0;
  const next = () => ++n;
  const medicine =
    report.plan.medicine &&
    typeof report.plan.medicine === "object" &&
    "priceRupees" in report.plan.medicine
      ? report.plan.medicine
      : null;
  const total = report.plan.total ?? null;
  const months = report.plan.months;

  out.push(
    <>
      <div className={r.top}>
        <Wordmark height={30} />
        <p className={r.plate}>
          range report · {shortDate(report.madeOn)} {report.madeOn.slice(0, 4)}
        </p>
      </div>
      <p className={r.for}>for {first}.</p>
      <h1>
        your range report.
        <span>what&apos;s in range, what isn&apos;t, and how we fix it.</span>
      </h1>
      <dl className={`${r.card} ${r.facts}`}>
        {[
          ["Age", String(patient.age)],
          ["Sex", patient.sex ?? ""],
          ["Height", `${patient.heightCm} cm`],
          ["Weight", `${patient.weightKg} kg`],
          ["BMI", patient.bmi.toFixed(1)],
        ]
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="num">{value}</dd>
            </div>
          ))}
      </dl>
      <BmiScale bmi={patient.bmi} band={patient.bmiBand} />
      <dl className={r.counts}>
        <div className={r.card} data-tone="ok">
          <dt className="num">{counts.in}</dt>
          <dd>in range</dd>
        </div>
        <div className={r.card} data-tone="edge">
          <dt className="num">{counts.edge}</dt>
          <dd>borderline</dd>
        </div>
        <div className={r.card} data-tone="out">
          <dt className="num">{counts.out}</dt>
          <dd>need attention</dd>
        </div>
      </dl>
      <div className={r.card}>
        <p className={r.label}>The short version</p>
        <p className={r.lead}>{report.short}</p>
      </div>
      <p className={r.fine}>
        {[
          doctor ? `Reviewed by ${doctor.name}` : "",
          report.atHome ? "Sample collected at home" : "",
          `${counts.total} biomarkers`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </>,
  );

  out.push(
    <>
      {(doctor || report.counsellor) && (
        <>
          <Head
            n={next()}
            tag="your care team"
            dark="the people looking"
            soft="after you."
          />
          <div className={r.pair}>
            {doctor && (
              <div className={`${r.card} ${r.who}`}>
                <b className={r.avatar}>{initials(doctor.name)}</b>
                <div>
                  <p className={r.label}>Your doctor</p>
                  <p className={r.person}>{doctor.name}</p>
                  {doctor.qualification && (
                    <p className={r.body}>{doctor.qualification}</p>
                  )}
                  <p className={r.fine}>
                    {doctor.registration
                      ? `Registration no. ${doctor.registration}`
                      : "Registration no. on file · NMC / State Medical Council"}
                  </p>
                </div>
              </div>
            )}
            {report.counsellor && (
              <div className={`${r.card} ${r.who}`}>
                <b className={r.avatar} data-tone="ok">
                  {initials(report.counsellor)}
                </b>
                <div>
                  <p className={r.label}>Your counsellor</p>
                  <p className={r.person}>{report.counsellor}</p>
                  <p className={r.body}>
                    Programme counsellor · speaks English · Hindi
                  </p>
                  <p className={r.fine}>
                    Reachable on WhatsApp, with same-day replies
                  </p>
                </div>
              </div>
            )}
          </div>
          {doctor && (
            <div className={r.card}>
              <p className={r.quote}>
                &quot;I&apos;ve read every value on your report myself. This
                plan is written for you, from your numbers, not from a
                form.&quot;
              </p>
              <p className={r.fine}>{doctor.name}</p>
            </div>
          )}
        </>
      )}
      <Head n={next()} tag="in this report" dark="" soft="" />
      <ol className={`${r.card} ${r.contents}`}>
        {CONTENTS.map(([title, text]) => (
          <li key={title}>
            <p className={r.strong}>{title}</p>
            <p className={r.fine}>{text}</p>
          </li>
        ))}
      </ol>
      <p className={r.fine}>
        This is an explanation of your lab report written by your care team. It
        is not a diagnosis. Every value shown comes from your own report.
      </p>
    </>,
  );

  if (report.good.length) {
    const more = report.good.length - 8;
    out.push(
      <>
        <Head
          n={next()}
          tag="the good news"
          dark={`${report.good.length} ${report.good.length === 1 ? "marker is" : "markers are"}`}
          soft="right where they should be."
          sub="These are your strengths, and part of the plan is to keep them here."
        />
        <Rows
          rows={report.good.slice(0, 8)}
          more={
            more > 0
              ? `+ ${more} more in range. All in your full lab report.`
              : undefined
          }
        />
        {report.goodNote && <Note>{report.goodNote}</Note>}
      </>,
    );
  }

  chunks(report.out, 12).forEach((rows, index) =>
    out.push(
      <>
        {index === 0 && (
          <Head
            n={next()}
            tag="what needs attention"
            dark={`${report.out.length} ${report.out.length === 1 ? "value is" : "values are"} out of range.`}
            soft="here they are, one by one."
          />
        )}
        <Rows rows={rows} />
      </>,
    ),
  );

  if (report.edge.length || report.suggest)
    out.push(
      <>
        {report.edge.length > 0 && (
          <>
            <Head
              n={next()}
              tag="close to the edge"
              dark={`${report.edge.length} more ${report.edge.length === 1 ? "sits" : "sit"} right`}
              soft="at the edge of normal."
              sub={
                report.out.length
                  ? "Normal on paper today. Worth watching, because they move together with the values on the last page."
                  : "Normal on paper today, and worth watching."
              }
            />
            <Rows rows={report.edge.slice(0, 12)} />
          </>
        )}
        {report.suggest && (
          <div className={r.card}>
            <p className={r.label}>Worth adding, if your doctor agrees</p>
            <ul className={r.tests}>
              {report.suggest.tests.map((test) => (
                <li key={test}>{test}</li>
              ))}
            </ul>
            <p className={r.body}>{report.suggest.text}</p>
          </div>
        )}
      </>,
    );

  if (report.problems.length)
    out.push(
      <>
        <Head
          n={next()}
          tag="what it adds up to"
          dark={
            report.out.length > report.problems.length
              ? `not ${report.out.length} problems.`
              : "what your numbers"
          }
          soft={
            report.out.length > report.problems.length
              ? `${count(report.problems.length)}.`
              : "are telling us."
          }
        />
        {report.problems.map((problem, index) => (
          <div key={problem.title} className={r.card}>
            <h3 className={r.problem}>
              <b className="num">{index + 1}</b>
              {problem.title}
            </h3>
            <p className={r.body}>{problem.text}</p>
            <ul className={r.chips}>
              {problem.chips.map((chip) => (
                <li key={chip} className="num">
                  {chip}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {report.sumNote && <Note>{report.sumNote}</Note>}
      </>,
    );

  if (report.hidden.length)
    out.push(
      <>
        <Head
          n={next()}
          tag="what your report doesn't print"
          dark={`${count(report.hidden.length)} hidden ${report.hidden.length === 1 ? "marker." : "markers."}`}
          soft="worked out from your numbers."
          sub="Labs don't print these, but they come straight from your values, using standard published formulas."
        />
        <div className={r.pair}>
          {report.hidden.map((marker) => (
            <div key={marker.name} className={r.card}>
              <div className={r.split}>
                <p className={r.strong}>{marker.name}</p>
                <p className={r.status} data-tone={tone(marker.status)}>
                  {STATUS[marker.status]}
                </p>
              </div>
              <p className={r.figure}>
                <b className="num">{marker.value}</b> {marker.target}
              </p>
              <Bar row={marker} />
              <p className={r.body}>{marker.text}</p>
            </div>
          ))}
        </div>
      </>,
    );

  out.push(
    <>
      {report.ahead.length > 0 && (
        <>
          <Head
            n={next()}
            tag="if nothing changes"
            dark="where these numbers"
            soft="usually head."
          />
          <dl className={`${r.card} ${r.ahead}`}>
            {report.ahead.map((step) => (
              <div key={step.text}>
                <dt>{step.when}</dt>
                <dd>{step.text}</dd>
              </div>
            ))}
          </dl>
          <p className={r.fine}>
            This isn&apos;t a diagnosis. It&apos;s the usual direction of travel
            for these values, and the reason to act now, while it&apos;s
            easiest.
          </p>
        </>
      )}
      <Head
        n={next()}
        tag="start today"
        dark="three things you can"
        soft="do from tomorrow."
      />
      <div className={r.three}>
        {TOMORROW.map(([title, text], index) => (
          <div key={title} className={r.card}>
            <b className={`${r.step} num`}>{index + 1}</b>
            <p className={r.strong}>{title}</p>
            <p className={r.body}>{text}</p>
          </div>
        ))}
      </div>
    </>,
  );

  out.push(
    <>
      <Head
        n={next()}
        tag="where your numbers are headed"
        dark="a target for"
        soft="every number."
        sub="Set by your doctor from your own values. Checked against real numbers at each repeat test, and adjusted as you go."
      />
      <div className={r.card}>
        <table className={r.table}>
          <thead>
            <tr>
              <th scope="col">Marker</th>
              <th scope="col">Now</th>
              <th scope="col">Month {report.targets.midMonth}</th>
              <th scope="col">Month 12</th>
            </tr>
          </thead>
          <tbody>
            {report.targets.rows.map((row) => (
              <tr key={row.name}>
                <th scope="row">{row.name}</th>
                <td className="num" data-col="now">
                  {row.now}
                </td>
                <td className="num">{row.mid}</td>
                <td className="num" data-col="end">
                  {row.end}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={r.fine}>
        These are targets, not promises. Everyone&apos;s body responds
        differently, and your doctor reviews them with you at every check-in.
      </p>
    </>,
  );

  out.push(
    <>
      <Head
        n={next()}
        tag="how we get you there"
        dark="one care team."
        soft="everything in one place."
      />
      <div className={r.pair}>
        {CARE.map(([label, title, text]) => (
          <div key={label} className={r.card}>
            <p className={r.label}>{label}</p>
            <p className={r.strong}>{title}</p>
            <p className={r.body}>{text}</p>
          </div>
        ))}
      </div>
      <div className={`${r.card} ${r.timeline}`}>
        <div>
          <p className={r.label}>Month 1</p>
          <p className={r.strong}>Settle in</p>
          <p className={r.body}>
            Your plan starts, the first habits go in, and your doctor checks how
            you&apos;re responding.
          </p>
        </div>
        {months > 2 && (
          <div>
            <p className={r.label}>
              {months === 3 ? "Month 2" : `Months 2 to ${months - 1}`}
            </p>
            <p className={r.strong}>Build momentum</p>
            <p className={r.body}>
              Weight starts moving steadily. Sugar and cholesterol begin to
              follow.
            </p>
          </div>
        )}
        {months > 1 && (
          <div data-tone="ok">
            <p className={r.label}>Month {months}</p>
            <p className={r.strong}>Retest and review</p>
            <p className={r.body}>
              A repeat test, then a full review with your doctor on what&apos;s
              next.
            </p>
          </div>
        )}
      </div>
    </>,
  );

  if (report.possible) {
    const possible = report.possible;
    out.push(
      <>
        <Head
          n={next()}
          tag="what's possible"
          dark="up to 21% lighter."
          soft={`for you, about ${possible.lossKg} kg.`}
        />
        <div className={r.card}>
          <p className={r.fine}>
            your weight (kg) · illustrative, starting at {possible.fromKg} kg
          </p>
          <svg
            className={r.curve}
            viewBox="0 0 600 200"
            role="img"
            aria-label={`Weight from ${possible.fromKg} kg to about ${possible.toKg} kg`}
          >
            <rect
              x="24"
              y="128"
              width="552"
              height="40"
              rx="8"
              className={r.curveBand}
            />
            <text x="36" y="153" className={r.curveBandText}>
              your target range
            </text>
            <path
              d="M 24 34 C 200 120, 380 148, 576 150"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <circle cx="24" cy="34" r="7" fill="currentColor" />
            <circle cx="576" cy="150" r="7" className={r.curveEnd} />
            <text x="34" y="18" className={r.curveStrong}>
              {possible.fromKg} kg
            </text>
            <text x="566" y="186" textAnchor="end" className={r.curveStrong}>
              about {possible.toKg} kg
            </text>
            <text x="24" y="196" className={r.curveSoft}>
              today
            </text>
          </svg>
          <dl className={r.trio}>
            <div>
              <dt className="num">5%</dt>
              <dd>first milestone: {possible.firstKg} kg</dd>
            </div>
            <div>
              <dt className="num">9 in 10</dt>
              <dd>lost at least 5%</dd>
            </div>
            <div>
              <dt className="num">18 cm</dt>
              <dd>off the waist, on average</dd>
            </div>
          </dl>
        </div>
        <p className={r.fine}>
          Based on the highest-dose group in Jastreboff et al., New England
          Journal of Medicine, 2022 (GLP-1 based medication with diet and
          activity, over 72 weeks). Illustrative, not a prediction or guarantee.
          Results vary, medication is prescribed only if clinically appropriate,
          and your doctor sets your target. Losing 5% is linked with better
          blood sugar, blood pressure and blood fats (ADA Standards of Care).
        </p>
      </>,
    );
  }

  out.push(
    <>
      <Head
        n={next()}
        tag="about medicine"
        dark="before we talk price,"
        soft="a word on medicine."
      />
      <div className={r.pair}>
        {MEDICINE.map(([title, text], index) =>
          index === 1 && medicine
            ? ([
                "It's priced with your plan",
                `Your ${medicine.name} for ${medicine.months} months is on the last page, at ${medicine.discountPercent}% below the printed MRP, beside your programme fee.`,
              ] as [string, string])
            : ([title, text] as [string, string]),
        ).map(([title, text], index) => (
          <div key={title} className={r.card}>
            <b className={`${r.step} num`} data-tone="ink">
              {index + 1}
            </b>
            <p className={r.strong}>{title}</p>
            <p className={r.body}>{text}</p>
          </div>
        ))}
      </div>
      <Note>
        Medicine can make a real difference for the right person. But it works
        best alongside the food, movement and habits your coach helps you build,
        so that&apos;s where we always start.
      </Note>
    </>,
  );

  out.push(
    <>
      <Head
        n={next()}
        tag="your plan"
        dark="what we recommend"
        soft={`for you, ${first}.`}
      />
      <div className={r.planCard}>
        <p className={r.planLabel}>
          {doctor ? `Recommended by ${doctor.name}` : "Your programme"}
        </p>
        <p className={r.planName}>
          {/^inrange .*programme$/.test(report.plan.name)
            ? report.plan.name
            : "inrange programme"}
        </p>
        <p className={r.price}>
          <b className="num">
            {formatRupees(total?.priceRupees ?? report.plan.priceRupees)}
          </b>
          {total && total.saveRupees > 0 && (
            <s className="num">{formatRupees(total.mrpRupees)}</s>
          )}
          <span>
            {medicine ? "programme and medicine" : "programme fee"} · {months}{" "}
            {months === 1 ? "month" : "months"}
          </span>
        </p>
        {total && total.saveRupees > 0 && (
          <p className={r.save}>
            <b className="num">You save {formatRupees(total.saveRupees)}</b>
            <span className="num">
              about {formatRupees(total.perMonthRupees)} a month
            </span>
          </p>
        )}
        <ul>
          {report.plan.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {medicine && (
          <dl className={r.bill}>
            <div>
              <dt>
                Programme, {months} {months === 1 ? "month" : "months"}
              </dt>
              <dd className="num">
                {report.plan.mrpRupees && (
                  <s>{formatRupees(report.plan.mrpRupees)}</s>
                )}
                {formatRupees(report.plan.priceRupees)}
              </dd>
            </div>
            <div>
              <dt>
                {medicine.name}, {medicine.months} months
                <small>
                  one pen a month: {medicine.doses.join(", ")}
                  {medicine.discountPercent > 0 &&
                    ` · ${medicine.discountPercent}% off the printed MRP`}
                </small>
              </dt>
              <dd className="num">
                {medicine.mrpRupees > medicine.priceRupees && (
                  <s>{formatRupees(medicine.mrpRupees)}</s>
                )}
                {formatRupees(medicine.priceRupees)}
              </dd>
            </div>
          </dl>
        )}
        {report.plan.also && <p className={r.also}>{report.plan.also}</p>}
      </div>
      {!medicine && <NextSteps n={next()} report={report} />}
    </>,
  );
  if (medicine) out.push(<NextSteps n={next()} report={report} />);
  return out;
}

function Report({ report }: { report: RangeReport }) {
  const pages = sheets(report);
  // a sheet is A4 at its real size (794px wide); a narrower screen shows the whole sheet smaller, as a PDF would
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const fit = () => setZoom(Math.min(1, (window.innerWidth - 16) / 794));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return (
    <article className={r.report} style={{ zoom }}>
      {pages.map((page, index) => (
        <section key={index} className={r.sheet}>
          <div className={r.sheetBody}>{page}</div>
          <footer className={r.foot}>
            <Wordmark height={16} />
            <p className="num">
              range report · {report.patient.name} · {index + 1} /{" "}
              {pages.length}
            </p>
          </footer>
        </section>
      ))}
    </article>
  );
}

function Toolbar({
  page,
  onShared,
}: {
  page: RangeReportPage;
  onShared: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const share = async () => {
    setBusy(true);
    try {
      setSaid(await sendRangeReport(page.id));
      onShared();
    } catch (caught) {
      setSaid(errorMessage(caught, "That did not work. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const first = page.report.patient.first;
  const whatsapp = page.mobile
    ? `https://wa.me/91${page.mobile}?text=${encodeURIComponent(
        `Hi ${first}, your range report from inrange is ready. It explains your blood test results and what comes next. Open it here: ${window.location.origin}/range-report/${page.id}`,
      )}`
    : null;
  return (
    <div className={r.toolbar}>
      {page.canSend && (
        <button
          type="button"
          className={r.quiet}
          onClick={() => window.history.back()}
        >
          Back
        </button>
      )}
      <span className={r.grow}>
        {said ??
          (page.canSend
            ? page.sent
              ? `Shared with ${first}.`
              : `Only you can see this until you share it with ${first}.`
            : "")}
      </span>
      {page.canSend && !page.sent && (
        <button
          type="button"
          className={r.primary}
          disabled={busy}
          onClick={share}
        >
          {busy ? "Sharing" : `Share with ${first}`}
        </button>
      )}
      {page.canSend && page.sent && whatsapp && (
        <a className={r.quiet} href={whatsapp} target="_blank" rel="noreferrer">
          Send the link on WhatsApp
        </a>
      )}
      <button
        type="button"
        className={page.canSend && !page.sent ? r.quiet : r.primary}
        onClick={() => window.print()}
      >
        Save as PDF
      </button>
    </div>
  );
}

export default function RangeReportView({ id }: { id: string }) {
  const page = useApiResource(`range-report-${id}`, () => getRangeReport(id));
  if (page.error && !page.data)
    return (
      <main className={r.page}>
        <ErrorNotice message={page.error} onRetry={page.reload} />
      </main>
    );
  if (!page.data)
    return (
      <main className={r.page}>
        <LoadingSkeleton />
      </main>
    );
  return (
    <main className={r.page}>
      <Toolbar page={page.data} onShared={page.reload} />
      <Report report={page.data.report} />
    </main>
  );
}
