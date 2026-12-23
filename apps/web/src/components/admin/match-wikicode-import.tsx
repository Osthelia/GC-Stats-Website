/**
 * GC-Stats - match-wikicode-import
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { LiquipediaImportFetchResults } from "@/components/admin/liquipedia-import-fetch-results";
import { importMatchWikicode, type ImportMapFetch } from "@/actions/admin-matches";
import { importLeagueMatchWikicode } from "@/actions/admin-lol-games";
import { LeagueWikicodeImportResults, useLeagueImportErrorText, type LeagueWikicodeImportDone } from "@/components/admin/league-wikicode-import-results";
import { gameHasSeriesGames } from "@gc-stats/db/game";
import type { LiquipediaConflictResolution, LiquipediaImportConflict, LiquipediaLinkResolutions } from "@/lib/liquipedia-team-links";
import { cn } from "@/lib/utils";
import { useGame } from "@/lib/use-game";

/**
 * Port of V1's "Import from wikicode" card (admin/matches/edit.blade.php) — paste a Liquipedia {{MapVeto}}/{{mapN}} block, rebuild the veto and sync the maps from it.
 * For League the paste is a `{{Match}}` and the import fills the games and drafts that are still empty.
 */
export function MatchWikicodeImport({ tournamentId, matchId, canManage }: { tournamentId: number; matchId: number; canManage: boolean }) {
  const game = useGame();
  const isLeague = gameHasSeriesGames(game);
  const t = useTranslations("admin.tournaments.matches.wikicode");
  const tLeague = useTranslations("admin.tournaments.matches.wikicode.league");
  // The League texts for the card itself have the same keys as the Valorant ones.
  const copy = isLeague ? tLeague : t;
  const leagueErrorText = useLeagueImportErrorText();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [wikicode, setWikicode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [conflicts, setConflicts] = useState<LiquipediaImportConflict[] | null>(null);
  const [resolutions, setResolutions] = useState<LiquipediaLinkResolutions>({});
  const [fetches, setFetches] = useState<ImportMapFetch[] | null>(null);
  const [leagueResult, setLeagueResult] = useState<LeagueWikicodeImportDone | null>(null);

  if (!canManage) return null;

  function runImport(chosen: LiquipediaLinkResolutions) {
    setError(null);
    setFetches(null);
    setLeagueResult(null);
    startTransition(async () => {
      const result = isLeague ? await importLeagueMatchWikicode(game, matchId, wikicode, chosen) : await importMatchWikicode(game, matchId, wikicode, chosen);
      if (!result.ok) {
        if (result.error === "liquipediaConflict" && "conflicts" in result) {
          setResolutions({});
          setConflicts(result.conflicts);
          return;
        }
        setConflicts(null);
        // The League errors carry details, the Valorant ones are plain keys.
        setError(
          isLeague
            ? leagueErrorText(result as Parameters<typeof leagueErrorText>[0])
            : t(`error.${result.error}` as "error.required", "values" in result ? result.values : undefined),
        );
        return;
      }
      setConflicts(null);
      setWikicode("");
      if ("fetches" in result) setFetches(result.fetches);
      else setLeagueResult(result);
      router.refresh();
      toast.success(result.linkedNames > 0 ? t("importSuccessLinked", { count: result.linkedNames }) : copy("importSuccess"));
    });
  }

  function handleImport() {
    setConfirmOpen(false);
    runImport({});
  }

  const allResolved = conflicts?.every((c) => resolutions[String(c.slot) as "1" | "2"]) ?? false;

  return (
    <AdminSectionCard title={t("title")} description={`${copy("description")} ${copy("liquipediaHint")}`} contentClassName="flex flex-col gap-3">
      <Textarea
        rows={6}
        placeholder={copy("placeholder")}
        value={wikicode}
        onChange={(e) => setWikicode(e.target.value)}
        className="font-mono text-xs"
        aria-invalid={!!error}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div>
        <Button variant="outline" onClick={() => setConfirmOpen(true)} disabled={isPending || wikicode.trim() === ""}>
          {isPending && <Spinner />}
          {isPending ? t("importing") : t("importButton")}
        </Button>
      </div>
      {fetches && <LiquipediaImportFetchResults tournamentId={tournamentId} matchId={matchId} fetches={fetches} />}
      {leagueResult && <LeagueWikicodeImportResults result={leagueResult} />}

      <AdminConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("importButton")}
        description={copy("importConfirm")}
        confirmLabel={t("importButton")}
        cancelLabel={t("conflict.cancel")}
        onConfirm={handleImport}
        pending={isPending}
      />

      <AdminFormDialog
        open={conflicts !== null}
        onOpenChange={(open) => !open && setConflicts(null)}
        title={t("conflict.title")}
        description={t("conflict.description")}
        submitLabel={isPending ? t("importing") : t("conflict.confirm")}
        cancelLabel={t("conflict.cancel")}
        onSubmit={() => runImport(resolutions)}
        pending={isPending}
        submitDisabled={!allResolved}
      >
        {conflicts?.map((conflict) => {
          const key = String(conflict.slot) as "1" | "2";
          const choice = resolutions[key];
          const option = (value: LiquipediaConflictResolution, label: string) => (
            <button
              type="button"
              onClick={() => setResolutions((current) => ({ ...current, [key]: value }))}
              aria-pressed={choice === value}
              className={cn(
                "flex-1 rounded-xl border px-3 py-2 text-left text-xs transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px",
                choice === value
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-input text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              )}
            >
              {label}
            </button>
          );
          return (
            <div key={conflict.slot} className="flex flex-col gap-2 rounded-xl border border-border/60 p-3">
              <p className="font-medium">{conflict.teamName}</p>
              <ul className="list-disc pl-4 text-xs text-muted-foreground">
                <li>{t("conflict.importSays", { name: conflict.importName })}</li>
                {conflict.currentNameForTeam && <li>{t("conflict.teamLinkedTo", { name: conflict.currentNameForTeam })}</li>}
                {conflict.currentTeamForName && (
                  <li>{t("conflict.nameLinkedTo", { name: conflict.importName, team: conflict.currentTeamForName.teamName })}</li>
                )}
              </ul>
              <div className="flex flex-col gap-2 sm:flex-row">
                {option("keep", t("conflict.keep"))}
                {option("import", t("conflict.useImport", { name: conflict.importName, team: conflict.teamName }))}
              </div>
            </div>
          );
        })}
      </AdminFormDialog>
    </AdminSectionCard>
  );
}
