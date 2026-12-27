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

export function parseSampleRate(raw: string | undefined): number | undefined {
  const rate = Number(raw);
  return rate > 0 && rate <= 1 ? rate : undefined;
}

/** Drizzle puts the values of a failed query in its message, they can be user data. */
function withoutQueryParams(text: string): string {
  return text.replace(/(Failed query:[\s\S]*?)\nparams: [\s\S]*$/, "$1");
}

export function stripQueryParams<E extends { exception?: { values?: { value?: string }[] } }>(event: E): E {
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = withoutQueryParams(exception.value);
  }
  return event;
}

/** Console output is attached to events. The raw arguments go too: a logged database error holds the values in its fields. */
export function stripConsoleBreadcrumb<B extends { category?: string; message?: string; data?: Record<string, unknown> }>(breadcrumb: B): B {
  if (breadcrumb.category !== "console") return breadcrumb;
  return {
    ...breadcrumb,
    message: breadcrumb.message && withoutQueryParams(breadcrumb.message),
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
    beforeSend: stripQueryParams,
    beforeBreadcrumb: stripConsoleBreadcrumb,
  };
}
