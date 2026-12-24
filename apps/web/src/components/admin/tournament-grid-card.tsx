/**
 * GC-Stats - tournament-grid-card
 *
 * Links a tournament to its GRID tournament and shows which matches were paired with a series.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { removeTournamentGrid, setTournamentGrid, type TournamentGridError } from "@/actions/admin-tournament-grid";
import { Link, useRouter } from "@/i18n/navigation";
import { useGame } from "@/lib/use-game";

export function TournamentGridCard({
  tournamentId,
  gridId,
  matches,
  configured,
  canManage,
}: {
  tournamentId: number;
  gridId: string | null;
  matches: { id: number; teamA: string | null; teamB: string | null; seriesId: string | null }[];
  configured: boolean;
  canManage: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.grid");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [running, setRunning] = useState<"save" | "remove" | null>(null);
  const [value, setValue] = useState(gridId ?? "");
  const [error, setError] = useState<TournamentGridError | null>(null);

  function save() {
    setError(null);
    setRunning("save");
    startTransition(async () => {
      const result = await setTournamentGrid(game, tournamentId, value);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      toast.success(t("saved", { count: result.linked }));
    });
  }

  function remove() {
    setError(null);
    setRunning("remove");
    startTransition(async () => {
      await removeTournamentGrid(game, tournamentId);
      setValue("");
      router.refresh();
      toast.success(t("removed"));
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <AdminSectionCard title={t("heading")} contentClassName="flex flex-col gap-4">
        {!configured && <p className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">{t("notConfigured")}</p>}
        <AdminField label={t("fieldId")} htmlFor="t-grid-id" required hint={t("hint")} error={error ? t(`error.${error}`) : undefined}>
          <Input id="t-grid-id" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} disabled={!canManage} aria-invalid={!!error} />
        </AdminField>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={isPending}>
              {isPending && running === "save" && <Spinner />}
              {t("save")}
            </Button>
            {gridId && (
              <Button type="button" variant="outline" disabled={isPending} onClick={remove}>
                {isPending && running === "remove" && <Spinner />}
                {t("remove")}
              </Button>
            )}
          </div>
        )}
        {gridId && matches.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{t("linkedCount", { linked: matches.filter((m) => m.seriesId).length, total: matches.length })}</p>
            <ul className="flex max-h-80 flex-col overflow-y-auto rounded-xl border">
              {matches.map((match) => (
                <li key={match.id} className="border-b last:border-b-0">
                  <Link
                    href={`/admin/tournaments/${tournamentId}/matches/${match.id}/edit`}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-sm transition hover:bg-muted/50 active:bg-muted"
                  >
                    <span className="min-w-0 truncate">
                      {match.teamA ?? "-"} {t("versus")} {match.teamB ?? "-"}
                    </span>
                    <span className={match.seriesId ? "flex-none font-mono text-xs text-muted-foreground" : "flex-none text-xs text-warning"}>
                      {match.seriesId ?? t("notLinked")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </AdminSectionCard>
    </form>
  );
}
