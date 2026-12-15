/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { LegalPageHeader, LegalIntro, SectionCard, SectionText, icons } from "@/components/legal/ui";
import { Link } from "@/i18n/navigation";
import { staticTitleMetadata } from "@/lib/page-metadata";

export const generateMetadata = staticTitleMetadata("transparency.title");

function ProviderIcon({ children, size = "md" }: { children: React.ReactNode; size?: "md" | "lg" }) {
  return (
    <span
      className={`flex flex-none items-center justify-center rounded-lg border border-[#e4ae22]/30 bg-[#e4ae22]/10 text-[#e4ae22] ${size === "lg" ? "h-10 w-10" : "h-9 w-9"}`}
    >
      {children}
    </span>
  );
}

function ProviderCard({ icon, name, role, body }: { icon: React.ReactNode; name: string; role: string; body: string }) {
  return (
    <div className="rounded-xl bg-black/20 p-5">
      <div className="mb-3 flex items-center gap-3">
        <ProviderIcon>{icon}</ProviderIcon>
        <div>
          <p className="text-sm font-semibold text-neutral-50">{name}</p>
          <p className="text-xs text-neutral-500">{role}</p>
        </div>
      </div>
      <p className="text-sm leading-relaxed text-neutral-400">{body}</p>
    </div>
  );
}

const INFOMANIAK_SERVICES = ["cloud", "publicCloud", "database", "mail", "domain"] as const;
const INFOMANIAK_QUOTE = ["p1", "p2", "p3", "p4"] as const;

export default function TransparencyPage() {
  const t = useTranslations("transparency");

  return (
    <div className="mx-auto max-w-[clamp(1500px,88vw,2400px)] space-y-6 px-6 py-9 pb-[72px]">
      <LegalPageHeader title={t("title")} lastUpdated={t("subtitle")} />
      <LegalIntro>{t("intro")}</LegalIntro>

      <div className="space-y-6">
        <SectionCard icon={icons.database} title={t("data.title")}>
          <SectionText>{t("data.body")}</SectionText>
          <Link
            href="/data"
            className="inline-flex items-center rounded-lg bg-[#e4ae22] px-4 py-2 text-[13px] font-semibold text-[#0e0e0e] transition hover:bg-[#c9981d] active:scale-95"
          >
            {t("data.link")}
          </Link>
        </SectionCard>

        <SectionCard icon={icons.server} title={t("hosting.title")}>
          <SectionText>{t("hosting.body")}</SectionText>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <ProviderCard icon={icons.globe} name={t("hosting.cdn.name")} role={t("hosting.cdn.role")} body={t("hosting.cdn.body")} />
            <ProviderCard icon={icons.shield} name={t("hosting.exoscale.name")} role={t("hosting.exoscale.role")} body={t("hosting.exoscale.body")} />
          </div>

          <div className="space-y-5 rounded-xl bg-black/20 p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <ProviderIcon size="lg">{icons.database}</ProviderIcon>
              <div>
                <p className="text-sm font-semibold text-neutral-50">{t("hosting.infomaniak.name")}</p>
                <p className="text-xs text-neutral-500">{t("hosting.infomaniak.role")}</p>
              </div>
            </div>
            <p className="max-w-4xl text-sm leading-relaxed text-neutral-400">{t("hosting.infomaniak.intro")}</p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {INFOMANIAK_SERVICES.map((key) => (
                <div key={key} className="rounded-lg border border-neutral-700/70 p-4">
                  <p className="mb-1.5 text-sm font-semibold text-neutral-50">{t(`hosting.infomaniak.${key}.title`)}</p>
                  <p className="text-[13px] leading-relaxed text-neutral-400">{t(`hosting.infomaniak.${key}.body`)}</p>
                </div>
              ))}
            </div>

            <div className="space-y-3 border-t border-neutral-700 pt-5">
              <div className="flex items-center gap-2 text-[#e4ae22]">
                {icons.heart}
                <span className="text-xs font-semibold uppercase tracking-wide text-neutral-400">{t("hosting.infomaniak.quote.cite")}</span>
              </div>
              <blockquote className="space-y-2.5 border-l-2 border-[#e4ae22]/50 pl-4">
                {INFOMANIAK_QUOTE.map((key) => (
                  <p key={key} className="text-sm italic leading-relaxed text-neutral-400">
                    {t(`hosting.infomaniak.quote.${key}`)}
                  </p>
                ))}
              </blockquote>
            </div>
          </div>
        </SectionCard>

        <SectionCard icon={icons.code} title={t("dev.title")}>
          <SectionText>{t("dev.body")}</SectionText>
          <SectionText>{t("dev.body2")}</SectionText>
          <a
            href="https://github.com/Osthelia/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-lg bg-[#e4ae22] px-4 py-2 text-[13px] font-semibold text-[#0e0e0e] transition hover:bg-[#c9981d] active:scale-95"
          >
            {t("dev.link")}
          </a>
        </SectionCard>

        <SectionCard icon={icons.chart} title={t("finance.title")}>
          <SectionText>{t("finance.body")}</SectionText>
          <Link
            href="/finance"
            className="inline-flex items-center rounded-lg bg-[#e4ae22] px-4 py-2 text-[13px] font-semibold text-[#0e0e0e] transition hover:bg-[#c9981d] active:scale-95"
          >
            {t("finance.link")}
          </Link>
        </SectionCard>
      </div>
    </div>
  );
}
