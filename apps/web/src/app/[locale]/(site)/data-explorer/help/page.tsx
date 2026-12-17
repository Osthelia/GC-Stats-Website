/**
 * GC-Stats - page
 *
 * Data Explorer documentation: what can be asked, the limits, and how to link
 * a key of one's own. Public.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { DISCORD_INVITE_URL } from "@/lib/discord-invite";
import { EXPLORER_VIEWS, MAX_DATE_RANGE_DAYS, MAX_LIMIT, MAX_QUESTION_LENGTH } from "@/lib/data-explorer/types";
import type { AppLocale } from "@/i18n/routing";

const PROVIDERS = [
  { id: "infomaniak", name: "Infomaniak" },
  { id: "anthropic", name: "Anthropic" },
  { id: "openai", name: "OpenAI" },
] as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as AppLocale, namespace: "dataExplorer" });
  return { title: `${t("docs.title")} · ${t("title")}` };
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-neutral-800 bg-[var(--gcs-surface)] p-6">
      <h2 className="text-lg font-semibold text-neutral-50">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-neutral-400">{children}</div>
    </section>
  );
}

export default async function DataExplorerHelpPage() {
  const t = await getTranslations("dataExplorer");

  return (
    <article className="mx-auto max-w-[820px] space-y-6 px-6 py-12">
      <Link
        href="/data-explorer"
        className="inline-flex items-center gap-2 text-[12.5px] text-neutral-500 transition-colors hover:text-neutral-200 active:opacity-70"
      >
        <ArrowLeft className="size-3.5 rtl:rotate-180" />
        {t("title")}
      </Link>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight text-neutral-50">{t("docs.title")}</h1>
        <p className="text-sm leading-relaxed text-neutral-400">{t("docs.intro")}</p>
      </div>

      <Section title={t("docs.askTitle")}>
        <p>{t("docs.askText", { max: MAX_QUESTION_LENGTH })}</p>
        <p>{t("docs.askCheck")}</p>
      </Section>

      <Section title={t("docs.dataTitle")}>
        <dl className="space-y-3">
          {EXPLORER_VIEWS.map((view) => (
            <div key={view}>
              <dt className="font-semibold text-neutral-200">{t(`views.${view}`)}</dt>
              <dd>{t(`docs.views.${view}`)}</dd>
            </div>
          ))}
        </dl>
        <p>{t("docs.dataScope")}</p>
      </Section>

      <Section title={t("docs.limitsTitle")}>
        <ul className="list-disc space-y-1.5 ps-5">
          <li>{t("docs.limitScope", { days: MAX_DATE_RANGE_DAYS })}</li>
          <li>{t("docs.limitRows", { max: MAX_LIMIT })}</li>
          <li>{t("docs.limitRate")}</li>
          <li>{t("docs.limitQuota")}</li>
        </ul>
      </Section>

      <Section title={t("docs.keysTitle")}>
        <p>{t("docs.keysText")}</p>
        <p role="note" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-red-300">
          {t("docs.keysWarning")}
        </p>
        <dl className="space-y-3">
          {PROVIDERS.map(({ id, name }) => (
            <div key={id}>
              <dt className="font-semibold text-neutral-200">{name}</dt>
              <dd>{t(`docs.providers.${id}`)}</dd>
            </div>
          ))}
          <div>
            <dt className="font-semibold text-neutral-200">{t("keys.customName")}</dt>
            <dd>{t("docs.providers.custom")}</dd>
          </div>
        </dl>
        <Link
          href="/settings/data-explorer"
          className="inline-flex rounded-[9px] bg-[#e4ae22] px-4 py-2 text-[13px] font-semibold text-[#0e0e0e] transition-all hover:bg-[#f0bc33] active:scale-[0.97]"
        >
          {t("ask.manageKeys")}
        </Link>
      </Section>

      <Section title={t("docs.helpTitle")}>
        <p>{t("docs.helpText")}</p>
        <a
          href={DISCORD_INVITE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex rounded-[9px] border border-neutral-700 px-4 py-2 text-[13px] font-semibold text-neutral-200 transition-all hover:border-[#e4ae22]/60 active:scale-[0.97]"
        >
          Discord
        </a>
      </Section>
    </article>
  );
}
