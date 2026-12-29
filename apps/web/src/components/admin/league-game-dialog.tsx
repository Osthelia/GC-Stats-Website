/**
 * GC-Stats - league-game-dialog
 *
 * Adds or edits one game of a League of Legends series. A game comes from a Leaguepedia list entry, a Riot match id,
 * or "Find games", which searches the series' tournament-code games on Riot and hands the picked one to the preview.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia License v1.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2Icon, RefreshCwIcon, SearchIcon } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { Label } from "@osthelia/dashboard-ui/components/label";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@osthelia/dashboard-ui/components/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@osthelia/dashboard-ui/components/tooltip";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { addLeagueGame, updateLeagueGame, type LeagueGameFieldErrors, type LeagueGameInput } from "@/actions/admin-lol-games";
import { prepareGameForMatch, refreshLeaguepediaGameList, type GameRef, type GamePreview } from "@/actions/admin-leaguepedia";
import { isGameListOnCooldown } from "@/lib/leaguepedia-game-list-cooldown";
import { GameImportPreview } from "@/components/admin/league-game-preview";
import { LeagueGameFind, type FindSaved } from "@/components/admin/league-game-find";
import { useRiotErrorText } from "@/components/admin/use-riot-error-text";
import { isRelayProblemKind, retryAfterOf } from "@/lib/riot-errors";
import type { FoundGame } from "@/actions/admin-leaguepedia";
import type { AdminLeagueGameRow } from "@/lib/admin-matches";
import type { LeaguepediaGameOption } from "@/lib/admin-leaguepedia";
import { isTournamentRealm, riotCluster } from "@gc-stats/lol-stats-engine";
import { cn } from "@/lib/utils";
import { useGame } from "@/lib/use-game";

export type LeagueGameEntrant = { id: number; name: string };

/** The tournament's Leaguepedia link: whether a base page is set, and when the game list was last read (ISO). */
export type LeaguepediaLinkView = { linked: boolean; fetchedAt: string | null };

const NO_WINNER = "none";
const NO_LEAGUEPEDIA = "none";

type FormState = {
  order: string;
  apiMatchId: string;
  winner: string;
  isCompleted: boolean;
  isForfeit: boolean;
  note: string;
  leaguepediaGameId: string;
};

function emptyState(nextOrder: number): FormState {
  return { order: String(nextOrder), apiMatchId: "", winner: NO_WINNER, isCompleted: false, isForfeit: false, note: "", leaguepediaGameId: NO_LEAGUEPEDIA };
}

function stateFromGame(game: AdminLeagueGameRow, leaguepediaGames: LeaguepediaGameOption[]): FormState {
  const leaguepedia = game.source === "leaguepedia" && game.apiMatchId ? leaguepediaGames.find((g) => g.riotMatchId === game.apiMatchId) : undefined;
  return {
    order: String(game.order),
    apiMatchId: game.apiMatchId ?? "",
    winner: game.winnerEntrantId !== null ? String(game.winnerEntrantId) : NO_WINNER,
    isCompleted: game.isCompleted,
    isForfeit: game.isForfeit,
    note: game.note ?? "",
    leaguepediaGameId: leaguepedia?.leaguepediaGameId ?? NO_LEAGUEPEDIA,
  };
}

export function LeagueGameDialog({
  tournamentId,
  matchId,
  entrants,
  leaguepediaGames,
  leaguepediaLink,
  relayAvailable,
  editing,
  nextOrder,
  open,
  onOpenChange,
}: {
  tournamentId: number;
  matchId: number;
  entrants: LeagueGameEntrant[];
  leaguepediaGames: LeaguepediaGameOption[];
  leaguepediaLink: LeaguepediaLinkView;
  relayAvailable: boolean;
  editing: AdminLeagueGameRow | null;
  nextOrder: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const locale = useLocale();
  const t = useTranslations("admin.tournaments.matches.games");
  const riotText = useRiotErrorText();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // Its own transition, so the refresh shows its spinner and the save button does not.
  const [isRefreshing, startRefreshing] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<LeagueGameFieldErrors>({});
  const [form, setForm] = useState<FormState>(emptyState(nextOrder));
  const [preview, setPreview] = useState<GamePreview | null>(null);
  // "Find games" is its own view of the dialog. The search is kept here so the preview can come back to it.
  const [view, setView] = useState<"form" | "find">("form");
  const [findSaved, setFindSaved] = useState<FindSaved | null>(null);

  // Opening the dialog or switching game resets the form. A new game list (after a refresh) must not wipe what was typed.
  useEffect(() => {
    if (open) {
      setForm(editing ? stateFromGame(editing, leaguepediaGames) : emptyState(nextOrder));
      setFieldErrors({});
      setPreview(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, nextOrder]);

  // Opening the dialog or switching game starts on the form again.
  useEffect(() => {
    if (open) {
      setView("form");
      setFindSaved(null);
    }
  }, [open, editing]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const fieldErr = (field: keyof LeagueGameFieldErrors) => (fieldErrors[field] ? t(`fieldError.${fieldErrors[field]}`) : undefined);

  const winnerOptions = [{ value: NO_WINNER, label: t("fieldWinnerNone") }, ...entrants.map((e) => ({ value: String(e.id), label: e.name }))];

  const leaguepediaLabel = (g: LeaguepediaGameOption) => {
    const date = g.playedAt ? new Date(g.playedAt).toLocaleDateString(locale) : "";
    // A game already stored is greyed out, except the one being edited, which keeps its own Leaguepedia game.
    const stored =
      g.storedAs && g.storedAs.gameId !== editing?.id
        ? t(g.storedAs.matchId === matchId ? "gameImport.alreadyStoredHere" : "gameImport.alreadyStoredElsewhere", { order: g.storedAs.order })
        : "";
    return [
      `${g.team1 ?? "?"} vs ${g.team2 ?? "?"}`,
      t("gameImport.gameNumber", { number: g.gameInMatch }),
      date,
      g.hasData ? "" : t("gameImport.noData"),
      stored,
    ]
      .filter(Boolean)
      .join(" · ");
  };
  // The page ranks the list: the series' own games first (rankLeaguepediaGames); the rest follows, so a naming difference never hides a game.
  const leaguepediaOptions = [
    { value: NO_LEAGUEPEDIA, label: t("gameImport.none") },
    ...leaguepediaGames.map((g) => ({
      value: g.leaguepediaGameId,
      label: leaguepediaLabel(g),
      disabled: !g.hasData || (g.storedAs !== null && g.storedAs.gameId !== editing?.id),
    })),
  ];
  const selectedLeaguepedia = leaguepediaGames.find((g) => g.leaguepediaGameId === form.leaguepediaGameId) ?? null;
  const fetchSource = selectedLeaguepedia?.hasData
    ? "leaguepedia"
    : form.leaguepediaGameId === NO_LEAGUEPEDIA && riotCluster(form.apiMatchId) !== null
      ? "riot"
      : null;
  const onCooldown = isGameListOnCooldown(leaguepediaLink.fetchedAt);

  function selectLeaguepediaGame(id: string) {
    const picked = leaguepediaGames.find((g) => g.leaguepediaGameId === id);
    // Picking a game sets its Riot match id, as the field below would.
    setForm((prev) => ({ ...prev, leaguepediaGameId: id, apiMatchId: picked?.riotMatchId ?? prev.apiMatchId }));
  }

  // Reads the game list again. The server refuses a read inside the cooldown too, so this only saves the round trip.
  function handleRefreshGames() {
    if (onCooldown || isRefreshing) return;
    startRefreshing(async () => {
      const result = await refreshLeaguepediaGameList(tournamentId);
      if (!result.ok) {
        toast.error(t("gameImport.refreshError"));
        return;
      }
      router.refresh();
      toast.success(t("gameImport.refreshed", { count: result.games }));
    });
  }

  const refreshBlocked = onCooldown || isRefreshing;
  const refreshGamesButton = (
    <Button
      variant="ghost"
      size="sm"
      aria-disabled={refreshBlocked}
      onClick={handleRefreshGames}
      className={cn(refreshBlocked && "cursor-not-allowed opacity-50")}
    >
      {isRefreshing ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
      {isRefreshing ? t("gameImport.fetching") : t("gameImport.refreshGames")}
    </Button>
  );

  // The picked Leaguepedia game, or else the Riot match id typed in the field below.
  const gameRef: GameRef =
    form.leaguepediaGameId === NO_LEAGUEPEDIA
      ? { source: "riot", riotMatchId: form.apiMatchId }
      : { source: "leaguepedia", leaguepediaGameId: form.leaguepediaGameId };

  // Loads the game for the preview. Nothing is stored yet: the admin checks the players and sides first.
  function handlePrepare(mode: "fetch" | "renew" | "reprocess", ref: GameRef = gameRef) {
    startTransition(async () => {
      const result = await prepareGameForMatch(tournamentId, matchId, { game: ref, mode, gameId: editing?.id ?? null });
      if (!result.ok) {
        const { error } = result;
        toast.error(
          isRelayProblemKind(error.kind)
            ? riotText(error.kind, undefined, retryAfterOf(error))
            : t(`gameImport.error.${error.kind}`, {
                count: error.kind === "missingPlayers" ? error.count : 0,
                ids: error.kind === "unknownChampions" ? error.ids.join(", ") : "",
                max: error.kind === "handleTooLong" ? error.max : 0,
              }),
        );
        return;
      }
      setPreview(result.preview);
    });
  }

  // A found game is a Riot match id: it takes the next free game number and opens in the preview like a typed one.
  function handlePick(found: FoundGame) {
    setForm((prev) => ({ ...prev, apiMatchId: found.riotMatchId, leaguepediaGameId: NO_LEAGUEPEDIA, order: String(nextOrder) }));
    handlePrepare("fetch", { source: "riot", riotMatchId: found.riotMatchId });
  }

  if (preview) {
    return (
      <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
        <DialogContent className="flex max-h-[95dvh] flex-col sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("gameImport.previewTitle")}</DialogTitle>
            <DialogDescription>{t("gameImport.previewDescription")}</DialogDescription>
          </DialogHeader>
          <GameImportPreview
            tournamentId={tournamentId}
            matchId={matchId}
            gameId={editing?.id ?? null}
            game={gameRef}
            order={Number(form.order)}
            preview={preview}
            onBack={() => setPreview(null)}
            onSaved={() => onOpenChange(false)}
          />
        </DialogContent>
      </Dialog>
    );
  }

  if (view === "find") {
    return (
      <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("find.title")}</DialogTitle>
            <DialogDescription>{t("find.description")}</DialogDescription>
          </DialogHeader>
          <LeagueGameFind
            tournamentId={tournamentId}
            matchId={matchId}
            saved={findSaved}
            busy={isPending}
            onSearched={setFindSaved}
            onPick={handlePick}
            onBack={() => setView("form")}
          />
        </DialogContent>
      </Dialog>
    );
  }

  function handleSave() {
    setFieldErrors({});
    const input: LeagueGameInput = {
      order: form.order,
      apiMatchId: form.apiMatchId,
      winnerEntrantId: form.winner === NO_WINNER ? "" : form.winner,
      isCompleted: form.isCompleted,
      isForfeit: form.isForfeit,
      note: form.note,
    };
    startTransition(async () => {
      const result = editing ? await updateLeagueGame(game, tournamentId, matchId, editing.id, input) : await addLeagueGame(game, tournamentId, matchId, input);
      if (!result.ok) {
        if ("fieldErrors" in result) setFieldErrors(result.fieldErrors);
        toast.error(t("saveError"));
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(t("saveSuccess"));
      if (result.resultLocked) toast.warning(t("resultLocked"));
    });
  }

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? t("editTitle") : t("createTitle")}
      description={t("dialogDescription")}
      submitLabel={t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSave}
      pending={isPending}
      // As wide as the longest Leaguepedia game name, up to 56rem. Help texts wrap instead of widening the dialog.
      className="grid-cols-[minmax(0,1fr)] sm:w-max sm:max-w-[min(56rem,calc(100%-2rem))] sm:min-w-lg [&_p]:w-0 [&_p]:min-w-full"
    >
      <div className="grid grid-cols-2 gap-4">
        <AdminField label={t("fieldOrder")} htmlFor="game-order" required error={fieldErr("order")}>
          <Input id="game-order" type="number" min={1} value={form.order} onChange={(e) => set("order", e.target.value)} aria-invalid={!!fieldErrors.order} />
        </AdminField>
        <AdminField label={t("fieldWinner")} htmlFor="game-winner" error={fieldErr("winnerEntrantId") ?? fieldErr("isCompleted")}>
          <AdminSelectField
            id="game-winner"
            searchable={false}
            className="w-full"
            value={form.winner}
            options={winnerOptions}
            onValueChange={(v) => set("winner", v)}
            invalid={!!fieldErrors.winnerEntrantId}
          />
        </AdminField>
      </div>

      {leaguepediaGames.length > 0 && (
        <AdminField label={t("gameImport.label")} htmlFor="game-leaguepedia">
          <div>
            <AdminSelectField
              id="game-leaguepedia"
              className="w-full"
              value={form.leaguepediaGameId}
              options={leaguepediaOptions}
              onValueChange={selectLeaguepediaGame}
              labels={{ placeholder: t("gameImport.none"), search: t("gameImport.searchPlaceholder"), empty: t("gameImport.noResults") }}
            />
            {/* Takes no height: it gives the dialog the width of the longest name, so the list, as wide as the select, shows it in full. */}
            <div aria-hidden className="invisible h-0 overflow-hidden px-7 text-sm whitespace-nowrap">
              {leaguepediaOptions.map((option) => (
                <div key={option.value}>{option.label}</div>
              ))}
            </div>
          </div>
        </AdminField>
      )}

      {form.leaguepediaGameId === NO_LEAGUEPEDIA && leaguepediaLink.linked && (
        <div>
          {onCooldown ? (
            <Tooltip>
              <TooltipTrigger asChild>{refreshGamesButton}</TooltipTrigger>
              <TooltipContent>{t("gameImport.refreshCooldown")}</TooltipContent>
            </Tooltip>
          ) : (
            refreshGamesButton
          )}
        </div>
      )}

      <AdminField label={t("fieldApiMatchId")} htmlFor="game-api-match-id" hint={t("fieldApiMatchIdHint")} error={fieldErr("apiMatchId")}>
        <Input
          id="game-api-match-id"
          className="font-mono text-xs"
          value={form.apiMatchId}
          onChange={(e) => set("apiMatchId", e.target.value)}
          aria-invalid={!!fieldErrors.apiMatchId}
        />
      </AdminField>

      {fetchSource !== null && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => handlePrepare("fetch")} disabled={isPending}>
            {isPending && <Spinner />}
            {isPending ? t("gameImport.fetching") : t(fetchSource === "riot" ? "gameImport.riotFetch" : "gameImport.fetch")}
          </Button>
          <Button type="button" variant="outline" onClick={() => handlePrepare("renew")} disabled={isPending}>
            {t("gameImport.renew")}
          </Button>
          <Button type="button" variant="outline" onClick={() => handlePrepare("reprocess")} disabled={isPending}>
            {t("gameImport.reprocess")}
          </Button>
        </div>
      )}
      {form.leaguepediaGameId === NO_LEAGUEPEDIA && isTournamentRealm(form.apiMatchId) && (
        <p className="text-xs text-muted-foreground">{t("gameImport.riotTournamentRealm")}</p>
      )}

      {!editing && relayAvailable && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-border/60 p-3">
          <div className="text-sm font-medium">{t("find.openLabel")}</div>
          <p className="text-xs text-muted-foreground">{t("find.openHint")}</p>
          <div>
            <Button type="button" size="sm" onClick={() => setView("find")}>
              <SearchIcon />
              {t("find.open")}
            </Button>
          </div>
        </div>
      )}

      <AdminField label={t("fieldNote")} htmlFor="game-note" error={fieldErr("note")}>
        <Input id="game-note" maxLength={500} value={form.note} onChange={(e) => set("note", e.target.value)} aria-invalid={!!fieldErrors.note} />
      </AdminField>

      <div className="flex items-center gap-6">
        <div className="flex items-center gap-2">
          <Checkbox id="game-completed" checked={form.isCompleted} onCheckedChange={(c) => set("isCompleted", c === true)} />
          <Label htmlFor="game-completed">{t("fieldCompleted")}</Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="game-forfeit"
            checked={form.isForfeit}
            onCheckedChange={(c) => setForm((prev) => ({ ...prev, isForfeit: c === true, isCompleted: c === true ? true : prev.isCompleted }))}
          />
          <Label htmlFor="game-forfeit">{t("fieldForfeit")}</Label>
        </div>
      </div>
    </AdminFormDialog>
  );
}
