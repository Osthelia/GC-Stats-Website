/**
 * GC-Stats — page
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { LegalPageHeader, LegalIntro, SectionCard, SectionText, SectionList, ChannelCard, InfoBar, icons } from "@/components/legal/ui";
import { DISCORD_INVITE_URL } from "@/lib/discord-invite";
import { staticTitleMetadata } from "@/lib/page-metadata";

export const generateMetadata = staticTitleMetadata("takedown.title");

export default function TakedownPage() {
  const t = useTranslations("takedown");

  return (
    <div className="mx-auto max-w-[clamp(1500px,88vw,2400px)] space-y-5 px-6 py-9 pb-[72px]">
      <LegalPageHeader title={t("title")} />
      <LegalIntro>{t("intro")}</LegalIntro>

      <div className="gap-5 pt-6 xl:columns-2 [&>*]:mb-5 [&>*]:break-inside-avoid">
        <SectionCard icon={icons.info} title={t("howTo.title")}>
          <SectionText>{t("howTo.text")}</SectionText>
        </SectionCard>

        <SectionCard icon={icons.id} title={t("infoNeeded.title")}>
          <SectionList items={t.raw("infoNeeded.items") as string[]} />
        </SectionCard>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <ChannelCard icon={icons.discord} title={t("channels.discord")} value={DISCORD_INVITE_URL} href={DISCORD_INVITE_URL} />
          <ChannelCard icon={icons.mail} title={t("channels.email")} value="editor@gc-stats.app" href="mailto:editor@gc-stats.app" />
        </div>

        <InfoBar>{t("footerNote")}</InfoBar>
      </div>
    </div>
  );
}
