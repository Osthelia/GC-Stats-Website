/**
 * GC-Stats - org-streams-explainer
 *
 * "How it works" panel of the stream channels: a channel shows on a match
 * page only once linked to that match.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Explainer, ExplainerChoices, ExplainerLink, ExplainerSection, ExplainerStep, ExplainerVerdict } from "@osthelia/dashboard-ui/components/explainer";

const MAX_EXAMPLES = 4;

export function OrgStreamsExplainer({ channels, links }: { channels: { id: number; name: string }[]; links: { channelId: number }[] }) {
  const t = useTranslations("dashboard.streamsExplainer");
  const [picked, setPicked] = useState<string | null>(null);
  const linkCount = (channelId: number) => links.filter((link) => link.channelId === channelId).length;
  // Channels linked to nothing first, they are the ones people wonder about.
  const examples = [...channels].sort((a, b) => Math.sign(linkCount(a.id)) - Math.sign(linkCount(b.id))).slice(0, MAX_EXAMPLES);
  const current = examples.find((channel) => String(channel.id) === picked) ?? examples[0];
  const count = current ? linkCount(current.id) : 0;

  return (
    <Explainer intro={t("intro")}>
      {examples.length > 1 && (
        <ExplainerChoices
          label={t("exampleWith")}
          value={String(current?.id)}
          options={examples.map((channel) => ({ value: String(channel.id), label: channel.name }))}
          onValueChange={setPicked}
        />
      )}
      <div className="flex flex-col gap-4">
        <ExplainerStep eyebrow={t("channelStep")} active={!!current} title={current?.name ?? t("noChannel")} description={t("channelHint")} />
        <ExplainerLink label={t("link")} connected={count > 0} />
        <ExplainerStep eyebrow={t("matchStep")} active={count > 0} title={t("linkCount", { count })} description={t("matchHint")} />
      </div>
      <ExplainerVerdict>{!current ? t("verdict.noChannel") : t(count > 0 ? "verdict.linked" : "verdict.unlinked", { name: current.name })}</ExplainerVerdict>
      <ExplainerSection title={t("vodTitle")}>
        <p className="text-muted-foreground">{t("vod")}</p>
      </ExplainerSection>
    </Explainer>
  );
}
