/**
 * GC-Stats - ghost-match-dialog
 *
 * Creates a GC team's match in an uncovered mix tournament, with its ghost
 * tournament, ghost opponent and ghost players, then opens the admin match
 * page for the usual map fetch.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { SwordsIcon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { DateTimeInput } from "@/components/admin/admin-datetime-input";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { TeamPicker } from "@/components/admin/team-picker";
import { searchTeams } from "@/actions/admin-players";
import { createGhostMatch, listGhostTeams, listGhostTournaments, type GhostMatchFieldErrors } from "@/actions/admin-ghost-matches";
import { GHOST_MATCH_BEST_OF_VALUES } from "@/lib/ghost-match";
import { useGame } from "@/lib/use-game";

const OPPONENT_PREFIX = "ghost-team:";

export function GhostMatchDialog() {
  const game = useGame();
  const t = useTranslations("admin.tournaments.ghostMatch");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<GhostMatchFieldErrors>({});

  // The value is the tournament name: an uncovered tournament of that name is reused, a new name creates one.
  const [tournamentName, setTournamentName] = useState("");
  const [ghostTournaments, setGhostTournaments] = useState<string[]>([]);
  const [stageName, setStageName] = useState("");
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);
  const [bestOf, setBestOf] = useState<string>("3");
  const [gcTeam, setGcTeam] = useState<{ id: number; name: string } | null>(null);
  // Either `ghost-team:<id>` (an uncovered team of the list) or the free name of a new team.
  const [opponent, setOpponent] = useState("");
  const [ghostTeams, setGhostTeams] = useState<{ id: number; name: string }[]>([]);

  function reset() {
    setTournamentName("");
    setStageName("");
    setScheduledAt(null);
    setBestOf("3");
    setGcTeam(null);
    setOpponent("");
    setFieldErrors({});
  }

  function openDialog() {
    setOpen(true);
    listGhostTournaments(game)
      .then(setGhostTournaments)
      .catch(() => setGhostTournaments([]));
    listGhostTeams(game)
      .then(setGhostTeams)
      .catch(() => setGhostTeams([]));
  }

  function handleSubmit() {
    setFieldErrors({});
    const opponentTeamId = opponent.startsWith(OPPONENT_PREFIX) ? Number(opponent.slice(OPPONENT_PREFIX.length)) : null;
    startTransition(async () => {
      const result = await createGhostMatch(game, {
        tournamentName,
        stageName,
        scheduledAt: scheduledAt ?? "",
        bestOf,
        gcTeamId: gcTeam?.id ?? null,
        opponentTeamId,
        opponentTeamName: opponentTeamId === null ? opponent : "",
      });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      setOpen(false);
      reset();
      toast.success(t("success"));
      router.push(`/admin/tournaments/${result.tournamentId}/matches/${result.matchId}`);
    });
  }

  const err = (field: keyof GhostMatchFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  return (
    <>
      <Button variant="outline" onClick={openDialog}>
        <SwordsIcon />
        {t("button")}
      </Button>
      <AdminFormDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) reset();
        }}
        title={t("title")}
        description={t("description")}
        submitLabel={isPending ? t("submitting") : t("submit")}
        cancelLabel={t("cancel")}
        onSubmit={handleSubmit}
        pending={isPending}
        size="lg"
      >
        <AdminField label={t("fieldTournament")} htmlFor="ghost-tournament" required error={err("tournamentName")} hint={t("fieldTournamentHint")}>
          <AdminSelectField
            id="ghost-tournament"
            invalid={!!fieldErrors.tournamentName}
            allowCustom
            value={tournamentName}
            options={ghostTournaments.map((name) => ({ value: name, label: name }))}
            onValueChange={setTournamentName}
            labels={{
              placeholder: t("tournamentPlaceholder"),
              custom: t("tournamentCustom"),
              customPlaceholder: t("tournamentCustomPlaceholder"),
              backToList: t("tournamentBackToList"),
            }}
          />
        </AdminField>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label={t("fieldStage")} htmlFor="ghost-stage" required error={err("stageName")}>
            <Input
              id="ghost-stage"
              value={stageName}
              onChange={(e) => setStageName(e.target.value)}
              placeholder={t("fieldStagePlaceholder")}
              aria-invalid={!!fieldErrors.stageName}
            />
          </AdminField>
          <AdminField label={t("fieldBestOf")} htmlFor="ghost-best-of" required error={err("bestOf")}>
            <AdminSelectField
              id="ghost-best-of"
              searchable={false}
              value={bestOf}
              options={GHOST_MATCH_BEST_OF_VALUES.map((v) => ({ value: v, label: `BO${v}` }))}
              onValueChange={(v) => v && setBestOf(v)}
            />
          </AdminField>
        </div>

        <AdminField label={t("fieldScheduledAt")} htmlFor="ghost-scheduled-at" required error={err("scheduledAt")}>
          <DateTimeInput id="ghost-scheduled-at" value={scheduledAt} onChange={setScheduledAt} aria-invalid={!!fieldErrors.scheduledAt} />
        </AdminField>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label={t("fieldGcTeam")} htmlFor="ghost-gc-team" required error={err("gcTeamId")}>
            <TeamPicker
              id="ghost-gc-team"
              invalid={!!fieldErrors.gcTeamId}
              value={gcTeam}
              onChange={setGcTeam}
              search={(query) => searchTeams(game, query, "exclude")}
              placeholder={t("teamPickPlaceholder")}
              searchPlaceholder={t("searchPlaceholder")}
              noResultsLabel={t("noResults")}
            />
          </AdminField>
          <AdminField label={t("fieldOpponent")} htmlFor="ghost-opponent" required error={err("opponent")}>
            <AdminSelectField
              id="ghost-opponent"
              invalid={!!fieldErrors.opponent}
              allowCustom
              value={opponent}
              options={ghostTeams.map((team) => ({ value: `${OPPONENT_PREFIX}${team.id}`, label: team.name }))}
              onValueChange={setOpponent}
              labels={{
                placeholder: t("opponentPlaceholder"),
                custom: t("opponentCustom"),
                customPlaceholder: t("opponentCustomPlaceholder"),
                backToList: t("opponentBackToList"),
              }}
            />
          </AdminField>
        </div>
      </AdminFormDialog>
    </>
  );
}
