/**
 * Where a visitor first came from (4 Dec 2026, ads starting: "who else is filling out organically"). On the
 * first public page of a visit the site keeps, in this tab only (sessionStorage) and only if nothing is kept
 * yet: the ad tags in the address (utm_source, utm_medium, utm_campaign, utm_content), whether it carried an
 * ad click id (fbclid or gclid: which one, never the id), the referring site's host name (never the full
 * address) and the page landed on. No cookie, nothing sent to anyone until the free check sends it with the
 * lead (`sendLead`), and nothing about health. The server cleans it again and works out one label per lead.
 */

const KEY = "inrange-first-touch";

export type LeadSource = {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  clickId: "fbclid" | "gclid" | null;
  referrer: string | null;
  landing: string;
};

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    // storage blocked (some private modes): the lead is simply not recorded
    return null;
  }
}

/** The first page of the visit: keep where it came from, once. `href` and `referrer` are the browser's own. */
export function rememberLeadSource(href: string, referrer: string): void {
  const store = storage();
  if (!store) return;
  try {
    if (store.getItem(KEY)) return;
    const url = new URL(href);
    const tag = (name: string) =>
      url.searchParams.get(name)?.trim().slice(0, 80) || null;
    let from: string | null = null;
    try {
      from = referrer ? new URL(referrer).hostname : null;
    } catch {
      from = null;
    }
    const source: LeadSource = {
      utmSource: tag("utm_source"),
      utmMedium: tag("utm_medium"),
      utmCampaign: tag("utm_campaign"),
      utmContent: tag("utm_content"),
      clickId: url.searchParams.has("fbclid")
        ? "fbclid"
        : url.searchParams.has("gclid")
          ? "gclid"
          : null,
      // moving between our own pages is no source
      referrer: from && from !== url.hostname ? from : null,
      landing: url.pathname.slice(0, 100),
    };
    store.setItem(KEY, JSON.stringify(source));
  } catch {
    // nothing to do: the lead shows as not recorded
  }
}

/** What was kept on the first page of this visit, or null. */
export function readLeadSource(): LeadSource | null {
  try {
    const raw = storage()?.getItem(KEY);
    return raw ? (JSON.parse(raw) as LeadSource) : null;
  } catch {
    return null;
  }
}
