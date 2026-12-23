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
  };
}
