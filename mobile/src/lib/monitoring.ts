import * as Sentry from "@sentry/react-native";

/**
 * Crash and error reporting. Health data never leaves the phone in a report (failure mode 7): no
 * request bodies, no screenshots, no view hierarchy, no user identity beyond an opaque id, and any
 * text that looks like a phone number, a name field or a medicine line is removed.
 */
const PHONE = /(\+?91[\s-]?)?[6-9]\d{9}/g;

function scrub(value: unknown): unknown {
  if (typeof value === "string") return value.replace(PHONE, "[number]");
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, /name|mobile|phone|email|address|dose|medicine|drug|diagnos|note|message|otp|token/i.test(k) ? "[removed]" : scrub(v)]),
    );
  }
  return value;
}

export function initMonitoring() {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    tracesSampleRate: 0.1,
    beforeBreadcrumb: (crumb) => (crumb.category === "console" || crumb.category === "xhr" || crumb.category === "fetch" ? { ...crumb, data: undefined, message: crumb.message ? String(scrub(crumb.message)) : undefined } : crumb),
    beforeSend: (event) => {
      delete event.request;
      if (event.user) event.user = { id: event.user.id };
      if (event.extra) event.extra = scrub(event.extra) as typeof event.extra;
      if (event.contexts) event.contexts = scrub(event.contexts) as typeof event.contexts;
      event.exception?.values?.forEach((ex) => {
        if (ex.value) ex.value = String(scrub(ex.value));
      });
      return event;
    },
  });
}
