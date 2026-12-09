/** Opt-in Sentry: real-user Core Web Vitals plus error tracking, wired only
 *  when a DSN is present. Unset `VITE_SENTRY_DSN` and this module does
 *  nothing at all — no network call, no dependency code running — so the
 *  site keeps working with zero configuration. Called once, client-side
 *  only, from __root.tsx alongside the existing SpeedInsights mount.
 *
 *  No PII: Sentry 11 replaced `sendDefaultPii` with `dataCollection` and
 *  made the unset default permissive, so every category is switched off
 *  here explicitly (the MIGRATION.md "keep the v10 default" baseline), and
 *  nothing here ever attaches a user id, email or IP to an event. */
export async function initMonitoring(): Promise<void> {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;
  const Sentry = await import("@sentry/react");
  Sentry.init({
    dsn,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: {
        request: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
        response: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
      },
      httpBodies: [],
      urlQueryParams: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      graphQL: { document: false, variables: false },
    },
    integrations: [Sentry.browserTracingIntegration()],
    // Real-user Core Web Vitals sampling. 20% keeps the free-tier quota safe
    // on a portfolio site while still giving a representative RUM sample —
    // fixed rate, revisit if traffic ever outgrows Sentry's quota.
    tracesSampleRate: 0.2,
  });
}
