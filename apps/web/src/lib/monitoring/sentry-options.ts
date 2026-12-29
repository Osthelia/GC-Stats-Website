/**
 * GC-Stats - Error tracking options
 *
 * Shared by the server and browser Sentry SDK init. Events go to the DSN given at runtime (Rustrak,
 * which speaks the Sentry protocol), without cookies, headers, bodies, query strings or user data.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

export type SentrySettings = {
  dsn: string;
  environment?: string;
  /** Share of requests and page loads traced, between 0 and 1. Errors are always sent. */
  tracesSampleRate?: number;
};

// Kubernetes probes, too frequent to be worth tracing.
export const PROBE_PATH = /\/api\/(healthz|readyz)(?![\w-])/;

// Browser extensions and in app browsers: their scripts run in the page, their errors are not ours.
export const FOREIGN_SCRIPTS = [/\/executors\/\d+\.js/, /^(chrome|moz|safari-web)-extension:/];
export const FOREIGN_ERRORS = [/window\.webkit\.messageHandlers/];

export function parseSampleRate(raw: string | undefined): number | undefined {
  const rate = Number(raw);
  return rate > 0 && rate <= 1 ? rate : undefined;
}

const FAILED_QUERY = "Failed query: ";
// Drizzle appends the bound values to its message: personal data, and different on every occurrence.
const QUERY_PARAMS = /\nparams:[\s\S]*$/;

type ScrubbableEvent = {
  exception?: { values?: { value?: string }[] };
  breadcrumbs?: { message?: string; data?: unknown }[];
  fingerprint?: string[];
};

/** Removes the bound values of failed queries and groups them by statement and cause. */
export function scrubFailedQuery<T extends ScrubbableEvent>(event: T): T {
  for (const crumb of event.breadcrumbs ?? []) {
    if (!crumb.message?.includes(FAILED_QUERY)) continue;
    crumb.message = crumb.message.replace(QUERY_PARAMS, "");
    // The console arguments repeat the values.
    delete crumb.data;
  }

  const values = event.exception?.values ?? [];
  let query: string | undefined;
  for (const exception of values) {
    if (!exception.value?.startsWith(FAILED_QUERY)) continue;
    exception.value = exception.value.replace(QUERY_PARAMS, "");
    query = exception.value;
  }
  // The deepest cause comes first.
  if (query) event.fingerprint = [query, values[0]?.value ?? ""];
  return event;
}

/** Same for console output before it is recorded: traces carry it too, and they skip `beforeSend`. The raw arguments go, a logged database error holds the values in its fields. */
export function stripConsoleBreadcrumb<B extends { category?: string; message?: string; data?: Record<string, unknown> }>(breadcrumb: B): B {
  if (breadcrumb.category !== "console") return breadcrumb;
  return {
    ...breadcrumb,
    message: breadcrumb.message?.includes(FAILED_QUERY) ? breadcrumb.message.replace(QUERY_PARAMS, "") : breadcrumb.message,
    data: { ...breadcrumb.data, arguments: undefined },
  };
}

export function sentryOptions({ dsn, environment, tracesSampleRate }: SentrySettings) {
  return {
    dsn,
    environment,
    // Left undefined, tracing stays off.
    tracesSampleRate,
    // Rustrak ingests whole transactions, not the streamed span format.
    traceLifecycle: "static" as const,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
      genAI: { inputs: false, outputs: false },
    },
    ignoreSpans: [PROBE_PATH],
    denyUrls: FOREIGN_SCRIPTS,
    ignoreErrors: FOREIGN_ERRORS,
    beforeSend: <T extends ScrubbableEvent>(event: T) => scrubFailedQuery(event),
    beforeBreadcrumb: stripConsoleBreadcrumb,
  };
}
