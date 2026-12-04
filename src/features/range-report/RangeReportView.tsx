"use client";

/*
  The range report as the patient reads it (the client's sample, "Range Report.pdf", 2 Dec 2026, is the
  design): what is in range, what is not, what it adds up to, where the numbers are headed and the programme
  their counsellor recommends. One page that reads well on a phone and prints to A4 ("Save as PDF").
  Every figure and sentence comes from the backend, kept as it was made; nothing is worked out here.
  A salesperson or an admin also gets the bar at the top: share it, send the link from their own WhatsApp,
  save it as a PDF. The patient opens it only once it is shared.
*/

import { useState } from "react";
import ErrorNotice from "@/components/ui/ErrorNotice";
import LoadingSkeleton from "@/components/ui/LoadingSkeleton";
import Wordmark from "@/components/ui/Wordmark";
import { useApiResource } from "@/hooks/useApiResource";
import { longDate } from "@/lib/format/dateTime";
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

function Head({
  tag,
  dark,
  soft,
}: {
  tag: string;
  dark: string;
  soft: string;
}) {
  return (
    <header className={r.head}>
      <p className={r.tag}>{tag}</p>
      <h2>
        {dark} <span>{soft}</span>
      </h2>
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

function Rows({ rows }: { rows: ReportRow[] }) {
  return (
    <ul className={r.rows}>
      {rows.map((row) => (
        <li key={row.code || row.name} className={r.row}>
          <span className={r.name}>
            {row.name}
            {row.ref && <small>normal {row.ref}</small>}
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
  );
}

function Note({ children }: { children: string }) {
  return (
    <div className={r.card}>
      <p className={r.label}>From your care team</p>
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
      <p className={r.fine}>
        Healthy range for Indian adults: 18.5 to 22.9 (WHO Asia-Pacific)
      </p>
    </div>
  );
}

/** The trial's average, drawn for their weight: a curve from today's weight to about 21% less. */
function Possible({ report }: { report: RangeReport }) {
  const possible = report.possible!;
  return (
    <section className={r.section}>
      <Head
        tag="What is possible"
        dark="up to 21% lighter."
        soft={`for you, about ${possible.lossKg} kg.`}
      />
      <div className={r.card}>
        <svg
          className={r.curve}
          viewBox="0 0 600 220"
          role="img"
          aria-label={`Weight from ${possible.fromKg} kg to about ${possible.toKg} kg`}
        >
          <path
            d="M 24 40 C 220 150, 380 176, 576 180"
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle cx="24" cy="40" r="8" fill="currentColor" />
          <circle cx="576" cy="180" r="8" className={r.curveEnd} />
          <text x="24" y="20" className={r.curveStrong}>
            {possible.fromKg} kg
          </text>
          <text x="576" y="210" textAnchor="end" className={r.curveStrong}>
            about {possible.toKg} kg
          </text>
          <text x="24" y="210" className={r.curveSoft}>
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
        Journal of Medicine, 2022 (medication with diet and activity, over 72
        weeks). An average from a published trial. It is no prediction or
        promise: results vary, medicine is prescribed only if clinically
        appropriate, and your doctor sets your target.
      </p>
    </section>
  );
}

const TOMORROW: [string, string][] = [
  [
    "Protein first",
    "Start every meal with dal, paneer, curd, eggs or chicken. It keeps you full and steadies sugar.",
  ],
  [
    "Walk after meals",
    "Ten to fifteen minutes after lunch and dinner. One of the simplest ways to lower sugar spikes.",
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
    "There when you need them",
    "Check-ins every week, and someone to ask any day about food, the medicine or a side effect.",
  ],
  [
    "Your food",
    "Built around your kitchen",
    "Planned around what is already cooked at home, your fasts and your work hours.",
  ],
  [
    "Your app",
    "Everything in one place",
    "Your tracker, reminders, prescription and reports, with your care team a message away.",
  ],
];
const MEDICINE: [string, string][] = [
  [
    "It is your doctor's decision",
    "Whether you need any medicine at all is decided by your doctor, after your consultation and history. Many plans start with food, activity and sleep.",
  ],
  [
    "It is billed separately",
    "If a medicine is prescribed, it is charged at the printed MRP, on top of your programme fee.",
  ],
  [
    "You know the cost first",
    "You see the monthly cost before you pay for anything, and you are free to say no. Your programme runs either way.",
  ],
  [
    "It is genuine, and you can check",
    "From our own licensed pharmacy, sealed, with a code you scan to see the batch and source. Or use any licensed pharmacy you like.",
  ],
];

function Report({ report }: { report: RangeReport }) {
  const { patient, counts } = report;
  const moreGood = Math.max(0, report.good.length - 8);
  const things =
    ["", "one", "two", "three", "four", "five", "six"][
      report.problems.length
    ] ?? String(report.problems.length);
  return (
    <article className={r.report}>
      <section className={r.section}>
        <div className={r.top}>
          <Wordmark height={34} />
          <p className={r.plate}>range report · {longDate(report.madeOn)}</p>
        </div>
        <p className={r.for}>for {patient.first.toLowerCase()}.</p>
        <h1>
          your range report.{" "}
          <span>
            what is in range, what is outside it, and what comes next.
          </span>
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
      </section>

      {(report.doctor || report.counsellor) && (
        <section className={r.section}>
          <Head
            tag="Your care team"
            dark="the people looking"
            soft="after you."
          />
          <div className={r.pair}>
            {report.doctor && (
              <div className={r.card}>
                <p className={r.label}>Your doctor</p>
                <p className={r.person}>{report.doctor.name}</p>
                {report.doctor.qualification && (
                  <p className={r.body}>{report.doctor.qualification}</p>
                )}
                {report.doctor.registration && (
                  <p className={r.fine}>
                    Registration {report.doctor.registration}
                  </p>
                )}
              </div>
            )}
            {report.counsellor && (
              <div className={r.card}>
                <p className={r.label}>Your counsellor</p>
                <p className={r.person}>{report.counsellor}</p>
                <p className={r.body}>
                  Explains your results and answers your questions on WhatsApp
                  and on call.
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {report.good.length > 0 && (
        <section className={r.section}>
          <Head
            tag="The good news"
            dark={`${report.good.length} ${report.good.length === 1 ? "marker is" : "markers are"}`}
            soft="right where they should be."
          />
          <div className={r.card}>
            <Rows rows={report.good.slice(0, 8)} />
            {moreGood > 0 && (
              <p className={r.fine}>
                + {moreGood} more in range. All of them are in your full lab
                report.
              </p>
            )}
          </div>
          {report.goodNote && <Note>{report.goodNote}</Note>}
        </section>
      )}

      {report.out.length > 0 && (
        <section className={r.section}>
          <Head
            tag="What needs attention"
            dark={`${report.out.length} ${report.out.length === 1 ? "value is" : "values are"} out of range.`}
            soft="here they are, one by one."
          />
          <div className={r.card}>
            <Rows rows={report.out} />
          </div>
        </section>
      )}

      {report.edge.length > 0 && (
        <section className={r.section}>
          <Head
            tag="Close to the edge"
            dark={`${report.edge.length} more ${report.edge.length === 1 ? "sits" : "sit"} right`}
            soft="at the edge of normal."
          />
          <p className={r.sub}>Normal on paper today, and worth watching.</p>
          <div className={r.card}>
            <Rows rows={report.edge} />
          </div>
        </section>
      )}

      {report.problems.length > 0 && (
        <section className={r.section}>
          <Head
            tag="What it adds up to"
            dark={
              report.out.length > report.problems.length
                ? `${report.out.length} values.`
                : "what your numbers"
            }
            soft={
              report.out.length > report.problems.length
                ? `${things} ${report.problems.length === 1 ? "thing" : "things"} behind them.`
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
        </section>
      )}

      {report.hidden.length > 0 && (
        <section className={r.section}>
          <Head
            tag="What your report does not print"
            dark={`${report.hidden.length} hidden ${report.hidden.length === 1 ? "marker." : "markers."}`}
            soft="worked out from your numbers."
          />
          <p className={r.sub}>
            Labs do not print these. They come straight from your values, using
            standard published formulas.
          </p>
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
        </section>
      )}

      {report.ahead.length > 0 && (
        <section className={r.section}>
          <Head
            tag="If nothing changes"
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
            This is no diagnosis. It is the usual direction for values like
            these, and the reason to act now, while it is easiest.
          </p>
        </section>
      )}

      <section className={r.section}>
        <Head
          tag="Start today"
          dark="three things you can"
          soft="do from tomorrow."
        />
        <ol className={`${r.card} ${r.steps}`}>
          {TOMORROW.map(([title, text]) => (
            <li key={title}>
              <p className={r.strong}>{title}</p>
              <p className={r.body}>{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={r.section}>
        <Head
          tag="Where your numbers are headed"
          dark="a target for"
          soft="every number."
        />
        <p className={r.sub}>
          Set from your own values, checked at each repeat test, and adjusted by
          your doctor as you go.
        </p>
        <div className={`${r.card} ${r.tableWrap}`}>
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
          These are targets and no promise. Every body responds differently, and
          your doctor reviews them with you at every check-in.
        </p>
      </section>

      <section className={r.section}>
        <Head
          tag="How we get you there"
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
      </section>

      {report.possible && <Possible report={report} />}

      <section className={r.section}>
        <Head
          tag="About medicine"
          dark="before we talk price,"
          soft="a word on medicine."
        />
        <div className={r.pair}>
          {MEDICINE.map(([title, text]) => (
            <div key={title} className={r.card}>
              <p className={r.strong}>{title}</p>
              <p className={r.body}>{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className={r.section}>
        <Head
          tag="Your plan"
          dark="what we recommend"
          soft={`for you, ${patient.first.toLowerCase()}.`}
        />
        <div className={r.planCard}>
          <p className={r.planLabel}>
            {report.doctor ? `With ${report.doctor.name}` : "Your programme"}
          </p>
          <p className={r.planName}>
            inrange programme
            {report.plan.medicine ? ", with medicine" : ""}
          </p>
          <p className={r.price}>
            <b className="num">{formatRupees(report.plan.priceRupees)}</b>
            programme fee · {report.plan.months}{" "}
            {report.plan.months === 1 ? "month" : "months"}
          </p>
          <ul>
            {report.plan.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
        <ol className={`${r.card} ${r.next}`}>
          <li>
            Tell {report.counsellor ?? "your counsellor"} you would like to
            start
          </li>
          <li>Pay for the programme on the link they send, or in the app</li>
          <li>Your coach calls to set up your food plan and first week</li>
          <li>Your first check-in, at the end of week one</li>
        </ol>
        <div className={r.top}>
          <Wordmark height={34} />
          <p className={r.strong}>get in range now.</p>
        </div>
        <p className={r.fine}>
          This is an explanation of your lab report written by your care team.
          It is not a diagnosis. Every value shown comes from your own report.
          Any prescription is decided only by your doctor after consultation.
          Results vary and no outcome is guaranteed. Not for emergencies: call
          112.
        </p>
      </section>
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
