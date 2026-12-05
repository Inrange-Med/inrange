"use client";

/*
  The sales dashboard (23 and 24 Nov 2026 calls). For a salesperson: the leads assigned to them and nobody
  else's. For an admin (`admin`): every lead, by salesperson, with the same page for each. A sales lead (`everyone`,
  on /sales) sees every lead the same way, with whose each one is.
  The list is the team's sheet: one row a lead, one column a fact (Nano plan paid or not, blood test booked or
  not, consultation, call status), the thing to do next on the right. The lists: Not paid (call them, get the Nano
  plan paid), Paid (the care team's turn until the consultation), On a plan. It opens
  on "To do": a new lead to call (within 30 minutes of sign-up; after that the row says Late), a follow-up that
  is due, a call today or tomorrow (with Join on the row), a sale to close, a sales form to fill in. A row opens
  the lead's own page (LeadPage). On top: the day's count (new leads, calls, links sent, payments), 1 Dec 2026.
  3 Dec 2026 call ("give a filter for every part"): under the search, one dropdown per column (Nano plan, blood
  test, consultation, sales call), how many leads they leave, and one Clear. Leads the team put through without the
  Nano plan have their own tab. Filters and the tab stay in the address, so Back from a lead finds the list as it was.
  4 Dec 2026 (ads starting): one more filter, where they came from, and the count says how many came from ads.
*/

import { useDeferredValue, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import ErrorNotice from "@/components/ui/ErrorNotice";
import LoadingSkeleton from "@/components/ui/LoadingSkeleton";
import SegmentedControl from "@/components/ui/SegmentedControl";
import { useToast } from "@/components/ui/ToastProvider";
import { useApiResource } from "@/hooks/useApiResource";
import { shortDate, relativeDayName } from "@/lib/format/dateTime";
import { formatRupees } from "@/lib/format/money";
import { spacedMobile } from "@/lib/format/phone";
import { errorMessage } from "@/lib/http/apiClient";
import {
  getSalesCallLink,
  listLeads,
  listSalesDays,
  listSalesTeam,
} from "@/services/salesService";
import {
  bloodTestWords,
  callDue,
  callWhen,
  FILTERS,
  inView,
  nanoWords,
  nextAction,
  passes,
  REASON_WORDS,
  STATUS_WORDS,
  VIEWS,
  type View,
} from "./leadWords";
import surfaceStyles from "@/components/ui/styles/StaffSurfaces.module.css";
import s from "@/components/ui/styles/StaffPanels.module.css";
import p from "./LeadPage.module.css";
import b from "./LeadsBoard.module.css";

export default function LeadsBoard({
  admin = false,
  everyone = false,
}: {
  /** every lead, with who has each; the page and its actions are the same */
  admin?: boolean;
  /** a sales lead on /sales: every lead, with who has each */
  everyone?: boolean;
}) {
  const byPerson = admin || everyone;
  const toast = useToast();
  const [query, setQuery] = useState("");
  const q = useDeferredValue(query.trim());
  // the list chosen and whose leads stay in the address, so coming back from a lead finds them as they were
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const asked = params.get("view") as View | null;
  const view: View =
    asked && VIEWS.some((v) => v.value === asked)
      ? asked
      : admin
        ? "all"
        : "todo";
  const seller = byPerson ? (params.get("seller") ?? "") : "";
  // the filters set, by their key ("status" is the sales call, as before)
  const filters = Object.fromEntries(
    FILTERS.map((f) => [f.key, params.get(f.key) ?? ""]),
  );
  const filtering = FILTERS.some((f) => filters[f.key]);
  const put = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    router.replace(next.size ? `${pathname}?${next}` : pathname, {
      scroll: false,
    });
  };
  const setView = (value: View) => put({ view: value });
  const setSeller = (value: string) => put({ seller: value });
  const leads = useApiResource(`leads-${q}-${seller}`, () =>
    listLeads(q, seller),
  );
  const team = useApiResource(byPerson ? "sales-team" : null, listSalesTeam);
  const days = useApiResource("sales-days", listSalesDays);
  const base = admin ? "/admin/medicine/leads" : "/sales/leads";

  const join = async (callId: string) => {
    // opened before the wait, so the browser treats the new tab as the person's own click
    const tab = window.open("", "_blank");
    try {
      (tab ?? window).location.assign(await getSalesCallLink(callId));
    } catch (caught) {
      tab?.close();
      toast(errorMessage(caught, "The call could not be opened."));
    }
  };

  const all = leads.data ?? [];
  const shown = all.filter(
    (lead) => inView(lead, view) && passes(lead, filters),
  );
  const late = all.filter((lead) => callDue(lead)?.late).length;
  const today = days.data?.[0];
  // "Came from" offers the sources the leads carry, and keeps one chosen that the list no longer has
  const sources = [
    ...new Set([...all.map((lead) => lead.source), filters.source]),
  ]
    .filter(Boolean)
    .sort()
    .map((value) => ({ value, label: value }));

  return (
    <section className={surfaceStyles.panel} aria-label="Leads">
      {today && (
        <details className={p.days}>
          <summary className="num">
            Today: {today.leads} new ({today.fromAds} from ads), {today.calls}{" "}
            calls, {today.links} links sent, {today.payments} paid
            {late > 0 && <strong> {late} not called in 30 minutes</strong>}
          </summary>
          {/* seven columns: on a phone the table scrolls inside its own box, never the page */}
          <div className={p.tableWrap}>
            <table className={p.dayTable}>
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">New leads</th>
                  <th scope="col">From ads</th>
                  <th scope="col">Calls</th>
                  <th scope="col">Links sent</th>
                  <th scope="col">Payments</th>
                  <th scope="col">Received</th>
                </tr>
              </thead>
              <tbody className="num">
                {days.data!.map((d) => (
                  <tr key={d.day}>
                    <td>{shortDate(d.day)}</td>
                    <td>{d.leads}</td>
                    <td>{d.fromAds}</td>
                    <td>{d.calls}</td>
                    <td>{d.links}</td>
                    <td>{d.payments}</td>
                    <td>{formatRupees(d.rupees)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <div className={s.tabs}>
        <SegmentedControl
          label="Which leads"
          value={view}
          options={VIEWS.map((v) => ({
            value: v.value,
            label: (
              <>
                {v.label}
                {leads.data && (
                  <span className="num">
                    {" "}
                    {all.filter((lead) => inView(lead, v.value)).length}
                  </span>
                )}
              </>
            ),
          }))}
          onChange={setView}
        />
      </div>
      {VIEWS.find((v) => v.value === view)?.help && (
        <p className={surfaceStyles.muted}>
          {VIEWS.find((v) => v.value === view)!.help}
        </p>
      )}
      <div className={s.formGrid} data-cols="2">
        <input
          className={s.search}
          type="search"
          value={query}
          placeholder="Name or mobile"
          aria-label="Find a lead by name or mobile"
          onChange={(e) => setQuery(e.target.value)}
        />
        {byPerson && (
          <select
            className={s.input}
            value={seller}
            aria-label="Whose leads"
            onChange={(e) => setSeller(e.target.value)}
          >
            <option value="">Everyone&apos;s leads</option>
            <option value="none">Not assigned to anyone</option>
            {(team.data ?? [])
              .filter((x) => x.active)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.fullName}
                </option>
              ))}
          </select>
        )}
      </div>
      <div className={b.filters}>
        {FILTERS.map((f) => {
          const options: readonly { value: string; label: string }[] =
            f.key === "source" ? sources : f.options;
          return (
            <label key={f.key} className={b.filter}>
              {f.label}
              <select
                className={s.input}
                value={filters[f.key]}
                data-set={Boolean(filters[f.key])}
                onChange={(e) => put({ [f.key]: e.target.value })}
              >
                <option value="">Any</option>
                {options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </div>
      {leads.data && (
        <p className={b.count}>
          <span role="status">
            <span className="num">{shown.length}</span>{" "}
            {shown.length === 1 ? "lead" : "leads"}
          </span>
          {filtering && (
            <button
              type="button"
              className={surfaceStyles.textBtn}
              onClick={() =>
                put(Object.fromEntries(FILTERS.map((f) => [f.key, ""])))
              }
            >
              Clear
            </button>
          )}
        </p>
      )}
      {leads.error && !leads.data ? (
        <ErrorNotice message={leads.error} onRetry={leads.reload} />
      ) : !leads.data ? (
        <LoadingSkeleton />
      ) : shown.length === 0 ? (
        <p className={surfaceStyles.empty}>
          {q
            ? "No lead matches that."
            : filtering
              ? "No lead matches these filters."
              : all.length === 0
                ? admin
                  ? "No leads here."
                  : "No leads yet. New ones come here by themselves."
                : view === "todo"
                  ? "Nothing to do right now. See All."
                  : "None in this list."}
        </p>
      ) : (
        <div className={p.tableWrap}>
          <table className={p.table}>
            <thead>
              <tr>
                <th scope="col">Lead</th>
                <th scope="col">Nano plan</th>
                <th scope="col">Blood test</th>
                <th scope="col">Consultation</th>
                <th scope="col">Call status</th>
                {byPerson && <th scope="col">Salesperson</th>}
                <th scope="col">Do next</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((lead) => {
                const step = nextAction(lead);
                const callToday =
                  lead.nextCallId &&
                  lead.nextCallAt &&
                  relativeDayName(lead.nextCallAt) === "Today";
                return (
                  <tr
                    key={lead.id}
                    onClick={(e) => {
                      // the name is the link (keyboard, new tab); a click anywhere else on the row opens it too
                      if (!(e.target as HTMLElement).closest("a, button"))
                        router.push(`${base}/${lead.id}`);
                    }}
                  >
                    <td>
                      <Link href={`${base}/${lead.id}`} className={p.name}>
                        {lead.name}
                      </Link>
                      <small className="num">{spacedMobile(lead.mobile)}</small>
                    </td>
                    <td>
                      {nanoWords(lead)}
                      {lead.nanoPaid
                        ? lead.nanoPaidAt && (
                            <small className="num">
                              {shortDate(lead.nanoPaidAt)}
                            </small>
                          )
                        : lead.nanoLinkAt && (
                            <small className="num">
                              Link sent {shortDate(lead.nanoLinkAt)}
                            </small>
                          )}
                    </td>
                    <td className="num" data-hide={!lead.nanoPaid || undefined}>
                      {bloodTestWords(lead)}
                    </td>
                    <td
                      className="num"
                      data-hide={
                        !(lead.nextCallAt || lead.lastConsultAt) || undefined
                      }
                    >
                      {lead.nextCallAt
                        ? callWhen(lead.nextCallAt)
                        : lead.lastConsultAt
                          ? `Done ${shortDate(lead.lastConsultAt)}`
                          : "Not booked"}
                    </td>
                    <td data-hide={!lead.status || undefined}>
                      {lead.status ? STATUS_WORDS[lead.status] : "Not called"}
                      {lead.reason && (
                        <small>{REASON_WORDS[lead.reason]}</small>
                      )}
                      {lead.status === "FOLLOW_UP" && lead.followUpOn && (
                        <small className="num">
                          Call {shortDate(lead.followUpOn)}
                        </small>
                      )}
                    </td>
                    {byPerson && (
                      <td data-hide="true">
                        {lead.salesperson ?? "Not assigned"}
                      </td>
                    )}
                    <td>
                      {callToday ? (
                        <button
                          type="button"
                          className={s.chip}
                          data-on="true"
                          onClick={() => join(lead.nextCallId!)}
                        >
                          Join the call
                        </button>
                      ) : (
                        <span
                          className={surfaceStyles.pill}
                          data-tone={step.tone}
                        >
                          {step.words}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
