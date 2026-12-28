/**
 * GC-Stats - page
 *
 * API guide: what the interactive reference does not say (keys, rate limits,
 * errors, webhooks). Limits are read from the code and the live settings.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { StepNav, type Step } from "@/components/docs/step-nav";
import { SectionCard, SectionList, SectionText, Callout, icons } from "@/components/legal/ui";
import { getPublicApiConfig } from "@/lib/public-api/config";
import { PUBLIC_API_KEY_FIELD_LIMITS } from "@/lib/public-api/config-shared";
import { TEAM_PLAYER_ENTITY_COST } from "@/lib/api/v2/rate-limit-costs";
import { WEBHOOK_EVENTS, WEBHOOK_LIMITS } from "@/lib/webhooks/shared";
import { staticTitleMetadata } from "@/lib/page-metadata";

export const generateMetadata = staticTitleMetadata("apiGuide.title");

const SECTIONS = ["basics", "auth", "limits", "errors", "partnerKeys", "publicKeys", "webhooks"] as const;
const WEBHOOK_PARTS = ["manage", "url", "kind", "events", "filters", "request", "signature", "retry"] as const;
const ERROR_CODES = ["400", "401", "403", "404", "429", "500"] as const;

const REQUEST_EXAMPLE = `curl https://gc-stats.app/api/valorant/v2/teams/123 \\
  -H "x-api-key: <your_key>"`;

const ERROR_EXAMPLE = `{
  "error": "a message describing the error"
}`;

const LIMIT_EXAMPLE = `HTTP/1.1 429 Too Many Requests
Retry-After: 42
X-RateLimit-Scope: account
X-RateLimit-Limit: 60

{
  "error": "Account rate limit exceeded, shared by all the API keys of this account",
  "scope": "account",
  "limit": 60,
  "windowSeconds": 60
}`;

const PAYLOAD_EXAMPLE = `{
  "event": "match.updated",
  "event_id": 18342,
  "occurred_at": "2026-10-30T18:42:07.000Z",
  "region": "EMEA",
  "official": true,
  "data": {
    "id": 5521,
    "status": "live",
    "tournament_id": 412,
    "team_a_id": 87,
    "score_a": 1,
    "score_b": 0,
    "team_b_id": 93
  }
}`;

const ROSTER_EXAMPLE = `{
  "event": "roster.updated",
  "event_id": 204,
  "occurred_at": "2026-10-30T18:42:07.000Z",
  "data": {
    "signal_id": 204,
    "team_id": 87,
    "team_name": "…",
    "tweet_url": "https://x.com/…",
    "tweet_text": "…",
    "tweeted_at": "2026-10-30T17:00:00.000Z",
    "topic": null,
    "players": ["…"],
    "media": []
  }
}`;

const PING_EXAMPLE = `{
  "event": "ping",
  "occurred_at": "2026-10-30T18:42:07.000Z",
  "data": { "webhook_id": 12, "message": "GC Stats webhook test" }
}`;

const NODE_EXAMPLE = `import crypto from "node:crypto";

function verify(secret, headers, rawBody) {
  const timestamp = headers["x-gcs-timestamp"];
  const expected = Buffer.from("sha256=" + crypto.createHmac("sha256", secret).update(\`\${timestamp}.\${rawBody}\`).digest("hex"));
  const received = Buffer.from(headers["x-gcs-signature"] ?? "");
  const fresh = Math.abs(Date.now() / 1000 - Number(timestamp)) < 300;
  return fresh && received.length === expected.length && crypto.timingSafeEqual(received, expected);
}`;

const PYTHON_EXAMPLE = `import hashlib, hmac, time

def verify(secret: str, headers, raw_body: bytes) -> bool:
    timestamp = headers["X-GCS-Timestamp"]
    expected = "sha256=" + hmac.new(secret.encode(), f"{timestamp}.".encode() + raw_body, hashlib.sha256).hexdigest()
    fresh = abs(time.time() - int(timestamp)) < 300
    return fresh and hmac.compare_digest(headers.get("X-GCS-Signature", ""), expected)`;

function Code({ children, label }: { children: string; label?: string }) {
  return (
    <div className="space-y-1.5">
      {label && <p className="text-xs font-semibold text-neutral-500">{label}</p>}
      <pre
        dir="ltr"
        className="overflow-x-auto rounded-lg border border-neutral-800 bg-black/30 px-3 py-2.5 font-mono text-[12.5px] leading-relaxed text-neutral-200"
      >
        <code>{children}</code>
      </pre>
    </div>
  );
}

function Heading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h3 id={id} className="scroll-mt-24 pt-2 text-sm font-semibold text-neutral-50">
      {children}
    </h3>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-neutral-800">
      <table className="w-full text-start text-sm">
        <thead className="bg-black/20 text-xs uppercase tracking-wide text-neutral-500">
          <tr>
            {head.map((cell) => (
              <th key={cell} scope="col" className="px-3 py-2 text-start font-semibold">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-800 text-neutral-300">
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j} className="px-3 py-2 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const mono = (value: string) => (
  <code dir="ltr" className="font-mono text-[12.5px] whitespace-nowrap text-neutral-200">
    {value}
  </code>
);

export default async function ApiGuidePage() {
  const t = await getTranslations("apiGuide");
  const publicApi = await getPublicApiConfig();
  const { clientName, usageDescription } = PUBLIC_API_KEY_FIELD_LIMITS;
  const steps: Step[] = SECTIONS.map((section) => ({
    id: section,
    title: t(`${section}.title`),
    children: section === "webhooks" ? WEBHOOK_PARTS.map((part) => ({ id: `webhooks-${part}`, title: t(`webhooks.${part}Title`) })) : undefined,
  }));
  const linkClass = "font-semibold text-[#e4ae22] underline-offset-4 hover:underline active:opacity-70";

  return (
    <div className="mx-auto max-w-[clamp(1500px,88vw,2400px)] space-y-6 px-6 py-9 pb-[72px]">
      <Link
        href="/developers-doc"
        className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold tracking-wide text-neutral-500 uppercase transition-colors hover:text-[#e4ae22] active:opacity-70"
      >
        <ArrowLeft className="size-3.5 rtl:rotate-180" />
        {t("back")}
      </Link>
      <div>
        <h1 className="mb-2 text-[28px] font-bold tracking-tight text-neutral-50">{t("title")}</h1>
        <p className="max-w-2xl text-[14.5px] text-neutral-400">{t("subtitle")}</p>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-10">
        <aside className="space-y-4 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:p-1">
          <StepNav steps={steps} label={t("title")} />
          <Link
            href="/developers-doc/api"
            className="flex w-fit items-center gap-1.5 rounded-full border border-[#e4ae22] bg-[#e4ae22] px-3 py-1.5 text-xs font-bold text-[#0e0e0e] transition-all hover:bg-[#f0bc33] active:scale-[0.96]"
          >
            {t("reference")}
            <ArrowRight className="size-3.5 rtl:rotate-180" />
          </Link>
        </aside>
        <div className="min-w-0 space-y-6">
          <div id="basics" className="scroll-mt-24">
            <SectionCard stacked icon={icons.globe} title={t("basics.title")}>
              <SectionText>{t("basics.intro")}</SectionText>
              <Code>{"https://gc-stats.app/api/{game}/{version}/..."}</Code>
              <SectionList items={[t("basics.versions"), t("basics.legacy"), t("basics.cache")]} />
            </SectionCard>
          </div>

          <div id="auth" className="scroll-mt-24">
            <SectionCard stacked icon={icons.key} title={t("auth.title")}>
              <SectionText>{t("auth.intro")}</SectionText>
              <Code>{REQUEST_EXAMPLE}</Code>
              <SectionList items={[t("auth.kinds"), t("auth.unauthorized"), t("auth.forbidden")]} />
            </SectionCard>
          </div>

          <div id="limits" className="scroll-mt-24">
            <SectionCard stacked icon={icons.layers} title={t("limits.title")}>
              <SectionText>{t("limits.intro")}</SectionText>
              <SectionList
                items={[
                  t("limits.partner"),
                  t("limits.public", { rate: publicApi.ratePerMinute }),
                  t("limits.cost", { cost: TEAM_PLAYER_ENTITY_COST }),
                  t("limits.retry"),
                ]}
              />
              <Code>{LIMIT_EXAMPLE}</Code>
            </SectionCard>
          </div>

          <div id="errors" className="scroll-mt-24">
            <SectionCard stacked icon={icons.ban} title={t("errors.title")}>
              <SectionText>{t("errors.intro")}</SectionText>
              <Code>{ERROR_EXAMPLE}</Code>
              <Table head={[t("errors.code"), t("errors.meaning")]} rows={ERROR_CODES.map((code) => [mono(code), t(`errors.status${code}`)])} />
            </SectionCard>
          </div>

          <div id="partnerKeys" className="scroll-mt-24">
            <SectionCard stacked icon={icons.shield} title={t("partnerKeys.title")}>
              <SectionText>{t("partnerKeys.intro")}</SectionText>
              <SectionList
                items={[t("partnerKeys.manage"), t("partnerKeys.permission"), t("partnerKeys.secret"), t("partnerKeys.stats"), t("partnerKeys.remove")]}
              />
              <Link href="/dashboard/api-keys" className={linkClass}>
                {t("partnerKeys.link")}
              </Link>
            </SectionCard>
          </div>

          <div id="publicKeys" className="scroll-mt-24">
            <SectionCard stacked icon={icons.users} title={t("publicKeys.title")}>
              <SectionText>{t("publicKeys.intro")}</SectionText>
              <SectionList
                items={[
                  t("publicKeys.fields", {
                    nameMin: clientName.min,
                    nameMax: clientName.max,
                    usageMin: usageDescription.min,
                    usageMax: usageDescription.max,
                  }),
                  t("publicKeys.max", { max: publicApi.maxKeysPerUser }),
                  t("publicKeys.secret"),
                  t("publicKeys.noWebhooks"),
                ]}
              />
              <Table
                head={[t("publicKeys.status"), t("publicKeys.effect")]}
                rows={[
                  [t("publicKeys.active"), t("publicKeys.activeEffect")],
                  [t("publicKeys.revoked"), t("publicKeys.revokedEffect")],
                  [t("publicKeys.suspended"), t("publicKeys.suspendedEffect")],
                ]}
              />
              <Callout>{t("publicKeys.blocked")}</Callout>
              <Link href="/settings/api" className={linkClass}>
                {t("publicKeys.link")}
              </Link>
            </SectionCard>
          </div>

          <div id="webhooks" className="scroll-mt-24">
            <SectionCard stacked icon={icons.link} title={t("webhooks.title")}>
              <SectionText>{t("webhooks.intro")}</SectionText>

              <Heading id="webhooks-manage">{t("webhooks.manageTitle")}</Heading>
              <SectionList
                items={[
                  t("webhooks.managePersonal"),
                  t("webhooks.manageOrganization"),
                  t("webhooks.endpointLimit", { max: WEBHOOK_LIMITS.endpointsPerAccount }),
                  t("webhooks.actions"),
                  t("webhooks.keyRemoved"),
                ]}
              />

              <Heading id="webhooks-url">{t("webhooks.urlTitle")}</Heading>
              <SectionList
                items={[
                  t("webhooks.urlHttps"),
                  t("webhooks.urlPublic"),
                  t("webhooks.urlFormat", { max: WEBHOOK_LIMITS.urlMaxLength }),
                  t("webhooks.urlRedirect"),
                ]}
              />

              <Heading id="webhooks-kind">{t("webhooks.kindTitle")}</Heading>
              <SectionList items={[t("webhooks.kindStandard"), t("webhooks.kindDiscord")]} />

              <Heading id="webhooks-events">{t("webhooks.eventsTitle")}</Heading>
              <Table
                head={[t("webhooks.event"), t("webhooks.sentWhen")]}
                rows={WEBHOOK_EVENTS.map((event) => [mono(event), t(`webhooks.events.${event.replace(".", "_")}`)])}
              />
              <SectionList items={[t("webhooks.delivery"), t("webhooks.order"), t("webhooks.valorantOnly")]} />

              <Heading id="webhooks-filters">{t("webhooks.filtersTitle")}</Heading>
              <SectionText>{t("webhooks.filtersIntro")}</SectionText>
              <SectionList
                items={[
                  t("webhooks.filterRegions", { max: WEBHOOK_LIMITS.filterRegions }),
                  t("webhooks.filterOfficial"),
                  t("webhooks.filterTeams", { max: WEBHOOK_LIMITS.filterTeams }),
                  t("webhooks.filterNoTournament"),
                ]}
              />

              <Heading id="webhooks-request">{t("webhooks.requestTitle")}</Heading>
              <Table
                head={[t("webhooks.header"), t("webhooks.value")]}
                rows={[
                  [mono("Content-Type"), mono("application/json")],
                  [mono("User-Agent"), mono("GCStats-Webhook/1.0")],
                  [mono("X-GCS-Event"), t("webhooks.headerEvent")],
                  [mono("X-GCS-Delivery"), t("webhooks.headerDelivery")],
                  [mono("X-GCS-Timestamp"), t("webhooks.headerTimestamp")],
                  [mono("X-GCS-Signature"), t("webhooks.headerSignature")],
                ]}
              />
              <Code label={t("webhooks.payloadExample")}>{PAYLOAD_EXAMPLE}</Code>
              <SectionText>{t("webhooks.payloadData")}</SectionText>
              <Code label={t("webhooks.rosterExample")}>{ROSTER_EXAMPLE}</Code>
              <Code label={t("webhooks.pingExample")}>{PING_EXAMPLE}</Code>

              <Heading id="webhooks-signature">{t("webhooks.signatureTitle")}</Heading>
              <SectionText>{t("webhooks.signatureIntro")}</SectionText>
              <Code>{"HMAC_SHA256(secret, <X-GCS-Timestamp>.<raw body>)"}</Code>
              <SectionList items={[t("webhooks.verifyRaw"), t("webhooks.verifyCompare"), t("webhooks.verifyAge")]} />
              <Code label="Node.js">{NODE_EXAMPLE}</Code>
              <Code label="Python">{PYTHON_EXAMPLE}</Code>

              <Heading id="webhooks-retry">{t("webhooks.retryTitle")}</Heading>
              <SectionList items={[t("webhooks.respond"), t("webhooks.retries"), t("webhooks.disable"), t("webhooks.history")]} />
            </SectionCard>
          </div>
        </div>
      </div>
    </div>
  );
}
