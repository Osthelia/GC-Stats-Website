/**
 * GC-Stats - org-stream-link-form
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { LinkIcon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { OrgTargetPicker, type OrgTarget } from "@/components/dashboard/org-target-picker";
import { getMatchOptionsForStreamLink, linkStreamChannelToMatches, searchTournamentsForStreamLink } from "@/actions/dashboard-streams";
import type { OrganizationStreamChannelRow } from "@/lib/dashboard-streams-data";
import type { NewsLanguageOption } from "@/lib/news-languages";
import { useGame } from "@/lib/use-game";

/** Inline form linking one channel to the picked matches, possibly spread over several tournaments. */
export function OrgStreamLinkForm({
  organizationId,
  channels,
  languages,
}: {
  organizationId: number;
  channels: OrganizationStreamChannelRow[];
  languages: NewsLanguageOption[];
}) {
  const game = useGame();
  const t = useTranslations("dashboard.streams");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [channelId, setChannelId] = useState(channels[0] ? String(channels[0].id) : "");
  const [targets, setTargets] = useState<OrgTarget[]>([]);
  const [channelError, setChannelError] = useState<string | null>(null);
  const [targetsError, setTargetsError] = useState<string | null>(null);

  const channelLabel = (c: OrganizationStreamChannelRow) =>
    `${c.name} (${t(`platform.${c.platform}` as "platform.twitch")}, ${languages.find((l) => l.code === c.languageCode)?.name ?? c.languageCode})`;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setChannelError(null);
    setTargetsError(null);
    if (!channelId) return setChannelError(t("error.required"));
    if (targets.length === 0) return setTargetsError(t("error.matchesRequired"));

    startTransition(async () => {
      const byTournament = new Map<number, number[]>();
      for (const target of targets) byTournament.set(target.tournamentId, [...(byTournament.get(target.tournamentId) ?? []), target.id]);

      let linked = 0;
      let alreadyLinked = 0;
      for (const [tournamentId, matchIds] of byTournament) {
        const result = await linkStreamChannelToMatches(game, organizationId, Number(channelId), tournamentId, matchIds);
        if (!result.ok) {
          setTargetsError(t(`error.${result.error}` as "error.channelNotFound"));
          if (linked > 0) router.refresh();
          return;
        }
        linked += result.linked;
        alreadyLinked += result.alreadyLinked;
      }
      setTargets([]);
      router.refresh();
      toast.success(t("linkManySuccess", { linked, alreadyLinked }));
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 rounded-xl border bg-card p-4">
      <AdminField label={t("channelLabel")} htmlFor="stream-link-channel" required error={channelError} className="max-w-md">
        <AdminSelectField
          id="stream-link-channel"
          invalid={!!channelError}
          value={channelId}
          options={channels.map((c) => ({ value: String(c.id), label: channelLabel(c) }))}
          onValueChange={setChannelId}
          labels={{ placeholder: t("channelPlaceholder") }}
        />
      </AdminField>

      <AdminField label={t("matchesLabel")} htmlFor="stream-link-targets" required error={targetsError}>
        <div id="stream-link-targets">
          <OrgTargetPicker
            value={targets}
            onChange={setTargets}
            invalid={!!targetsError}
            selectableScopes={["match"]}
            searchTournaments={(q) => searchTournamentsForStreamLink(game, organizationId, q).then((rows) => rows.map((r) => ({ id: r.id, label: r.name })))}
            loadMatches={(tournamentId) => getMatchOptionsForStreamLink(game, organizationId, tournamentId)}
          />
        </div>
      </AdminField>

      <div>
        <Button type="submit" disabled={isPending || channels.length === 0}>
          {isPending ? <Spinner /> : <LinkIcon />}
          {targets.length > 0 ? t("linkSubmitCount", { count: targets.length }) : t("linkSubmit")}
        </Button>
      </div>
    </form>
  );
}
