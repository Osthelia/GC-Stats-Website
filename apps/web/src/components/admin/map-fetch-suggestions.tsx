/**
 * GC-Stats - map-fetch-suggestions
 *
 * The games the auto fetch is unsure about, with every check and its result, for an admin to validate.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { CheckIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { useGame } from "@/lib/use-game";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { dismissFetchSuggestion } from "@/actions/admin-game-search";
import type { FetchCandidate } from "@/lib/auto-fetch/candidates";
import type { CheckResult } from "@/lib/auto-fetch/checks";

export function MapFetchSuggestions({
  mapId,
  candidates,
  selected,
  canManage,
  onSelect,
}: {
  mapId: number;
  candidates: FetchCandidate[];
  selected: string;
  canManage: boolean;
  /** Puts a game in the match id field, an empty string clears it. */
  onSelect: (apiMatchId: string) => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.matches.maps.suggestions");
  const format = useFormatter();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [dismissing, setDismissing] = useState<string | null>(null);

  function detailOf(check: CheckResult): string | null {
    if (!check.detail) return null;
    if (check.id === "timing") return format.dateTime(new Date(String(check.detail.time)), { dateStyle: "medium", timeStyle: "short" });
    if (check.id === "players") return t("teamCounts", { a: check.detail.a!, b: check.detail.b! });
    if (check.id === "knownPlayers") return `${check.detail.known} / ${check.detail.total}`;
    return Object.values(check.detail).join(" ");
  }

  function dismiss(apiMatchId: string) {
    setDismissing(apiMatchId);
    startTransition(async () => {
      const result = await dismissFetchSuggestion(game, mapId, apiMatchId);
      if (!result.ok) {
        toast.error(t("dismissError"));
        return;
      }
      if (selected === apiMatchId) onSelect("");
      router.refresh();
    });
  }

  return (
    <div role="alert" className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3">
      <div className="flex items-start gap-2">
        <TriangleAlertIcon className="mt-0.5 size-5 shrink-0 text-warning" />
        <div>
          <p className="text-sm font-semibold">{t("title")}</p>
          <p className="text-xs text-muted-foreground">{t("description")}</p>
        </div>
      </div>
      {candidates.map((candidate) => (
        <div
          key={candidate.apiMatchId}
          className={cn("flex flex-col gap-2 rounded-xl border border-border/60 bg-card p-3", selected === candidate.apiMatchId && "border-primary")}
        >
          <p className="font-mono text-xs break-all">{candidate.apiMatchId}</p>
          <ul className="flex flex-col gap-1 text-sm">
            {candidate.checks.map((check) => (
              <li key={check.id} className={cn("flex items-center gap-2", !check.passed && "font-semibold text-destructive")}>
                {check.passed ? (
                  <CheckIcon className="size-4 shrink-0 text-success" aria-label={t("passed")} />
                ) : (
                  <XIcon className="size-4 shrink-0" aria-label={t("failed")} />
                )}
                <span className="flex-1">{t(`check.${check.id}`)}</span>
                <span className="text-xs text-muted-foreground">{detailOf(check)}</span>
              </li>
            ))}
          </ul>
          {canManage && (
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" disabled={isPending} onClick={() => dismiss(candidate.apiMatchId)}>
                {isPending && dismissing === candidate.apiMatchId && <Spinner />}
                {isPending && dismissing === candidate.apiMatchId ? t("dismissing") : t("dismiss")}
              </Button>
              <Button size="sm" disabled={selected === candidate.apiMatchId} onClick={() => onSelect(candidate.apiMatchId)}>
                {selected === candidate.apiMatchId ? t("selected") : t("use")}
              </Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
