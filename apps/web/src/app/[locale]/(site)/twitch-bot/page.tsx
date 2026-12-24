/**
 * GC-Stats - page
 *
 * Public presentation of the Twitch chat bot.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LegalPageHeader, LegalIntro, SectionCard, SmallCard, icons } from "@/components/legal/ui";
import { staticTitleMetadata } from "@/lib/page-metadata";
import { getCurrentUserId } from "@/lib/session";
import { getLinkedTwitchId } from "@/lib/twitch-bot/channels";
import type { AppLocale } from "@/i18n/routing";

export const generateMetadata = staticTitleMetadata("twitchBot.title");

const FEATURES = ["team", "match", "results", "custom"] as const;

export default async function TwitchBotPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale as AppLocale);
  const t = await getTranslations("twitchBot");

  // The dashboard needs a linked Twitch account: visitors sign in with it, members without one link it in their settings.
  const userId = await getCurrentUserId();
  const linked = userId ? !!(await getLinkedTwitchId(userId)) : false;
  const href = !userId ? { pathname: "/login", query: { callbackUrl: "/dashboard/twitch" } } : linked ? "/dashboard/twitch" : "/settings/account";

  return (
    <div className="mx-auto max-w-[clamp(1500px,88vw,2400px)] space-y-6 px-6 py-9 pb-[72px]">
      <LegalPageHeader title={t("title")} />
      <LegalIntro>{t("intro")}</LegalIntro>

      <div className="flex justify-center pt-2">
        <Link
          href={href}
          className="inline-flex items-center justify-center rounded-lg bg-[#e4ae22] px-5 py-2.5 text-sm font-semibold text-[#0e0e0e] transition-all hover:bg-[#f0bd3a] active:scale-95 active:bg-[#c99a1c]"
        >
          {!userId ? t("signIn") : linked ? t("addBot") : t("linkTwitch")}
        </Link>
      </div>

      <SectionCard icon={icons.layers} title={t("features.title")}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {FEATURES.map((key) => (
            <SmallCard key={key} title={t(`features.${key}.title`)}>
              {t(`features.${key}.body`)}
            </SmallCard>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
