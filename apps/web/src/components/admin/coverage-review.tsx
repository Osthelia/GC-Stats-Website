/**
 * GC-Stats - coverage-review
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Card } from "@osthelia/dashboard-ui/components/card";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { CoverageChoiceRow, type Choice } from "@/components/admin/coverage-choice-row";
import { CoverageStateBadge } from "@/components/admin/coverage-state-badge";
import { TeamPicker } from "@/components/admin/team-picker";
import { TournamentPicker } from "@/components/admin/tournament-picker";
import { applyCoverageLink, deleteCoverageLink, refreshCoverageLink } from "@/actions/admin-open-coverage";
import { Link, useRouter } from "@/i18n/navigation";
import type { ApplyErrors, ApplyInput } from "@/lib/open-coverage/apply";
import type { LinkReview } from "@/lib/open-coverage/review";

const CORRECTION_CODES = ["score_error", "ruling", "forfeit", "disqualification", "games_error", "reset", "other"] as const;
const NO_ERRORS: ApplyErrors = { teams: {} };

type Choices = Record<string, Choice>;

function initialChoices(rows: { externalId: string; match: { id: number; name: string } | null }[]): Choices {
  return Object.fromEntries(rows.map((r) => [r.externalId, r.match ? { mode: "map", target: r.match } : { mode: "", target: null }]));
}

/** Choices as the server takes them, a row without one is left out so that the server reports it. */
function decisions(choices: Choices): ApplyInput["teams"] {
  const result: ApplyInput["teams"] = {};
  for (const [externalId, { mode, target }] of Object.entries(choices)) {
    if (mode === "create") result[externalId] = { mode };
    else if (mode === "map" && target) result[externalId] = { mode, id: target.id };
  }
  return result;
}

export function CoverageReview({ review, canManage, canApply }: { review: LinkReview; canManage: boolean; canApply: boolean }) {
  const t = useTranslations("admin.coverage");
  const format = useFormatter();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [mode, setMode] = useState<"existing" | "create" | "">(review.tournament ? "existing" : "");
  const [tournament, setTournament] = useState(review.tournament);
  const [teamChoices, setTeamChoices] = useState(() => initialChoices(review.teams));
  const [importBracket, setImportBracket] = useState(true);
  const [removeMissing, setRemoveMissing] = useState(false);
  const [errors, setErrors] = useState<ApplyErrors>(NO_ERRORS);
  const [confirming, setConfirming] = useState<"apply" | "forget" | null>(null);

  const editable = canApply && review.status === "active";
  const date = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeStyle: "short" });

  function createUnmatched(choices: Choices): Choices {
    return Object.fromEntries(Object.entries(choices).map(([id, c]) => [id, c.mode === "" ? { ...c, mode: "create" as const } : c]));
  }

  function refresh() {
    startTransition(async () => {
      const result = await refreshCoverageLink(review.id);
      if (!result.ok) toast.error(t(`error.${result.error}`));
      else toast.success(t("detail.refreshed"));
      router.refresh();
    });
  }

  function forget() {
    startTransition(async () => {
      const result = await deleteCoverageLink(review.id);
      setConfirming(null);
      if (!result.ok) {
        toast.error(t(`error.${result.error}`));
        return;
      }
      toast.success(t("detail.forgotten"));
      router.push("/admin/coverage");
    });
  }

  function apply() {
    startTransition(async () => {
      const result = await applyCoverageLink(review.id, {
        hash: review.hash ?? "",
        tournament: mode === "create" ? { mode } : { mode: "existing", id: tournament?.id ?? 0 },
        teams: decisions(teamChoices),
        importBracket,
        removeMissingPlayers: removeMissing,
      });
      setConfirming(null);
      if (!result.ok) {
        setErrors(result.errors);
        toast.error(t(`error.${result.errors.form ?? "invalid"}`));
        return;
      }
      setErrors(NO_ERRORS);
      toast.success(t("detail.applied"));
      router.refresh();
    });
  }

  const corrections = review.corrections.map((c) => ({
    ...c,
    reason: t(`correction.${(CORRECTION_CODES as readonly string[]).includes(c.code) ? (c.code as (typeof CORRECTION_CODES)[number]) : "other"}`),
  }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{review.name}</h1>
            <CoverageStateBadge status={review.status} hasChanges={review.hasChanges} synced={review.syncedAt !== null} failed={review.lastError !== null} />
          </div>
          <p className="text-sm text-muted-foreground">
            <a
              href={review.tournamentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-4 hover:underline focus-visible:underline active:opacity-70"
            >
              {review.siteName}
            </a>
            {" · "}
            {t("detail.license", { license: review.dataLicense.name })}
            {" · "}
            {review.appliedAt ? t("detail.lastApplied", { date: date(review.appliedAt) }) : t("detail.never")}
          </p>
          {review.lastError && (
            <p role="alert" className="text-sm text-destructive">
              {t(`error.${review.lastError as "failed"}`)}
            </p>
          )}
        </div>
        {canManage && (
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={refresh} disabled={isPending}>
              {isPending ? <Spinner /> : <RefreshCw />}
              {t("detail.refresh")}
            </Button>
            <Button variant="outline" onClick={() => setConfirming("forget")} disabled={isPending}>
              <Trash2 />
              {t("detail.forget")}
            </Button>
          </div>
        )}
      </div>

      {!review.source ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">{t("detail.noData")}</Card>
      ) : (
        <>
          <Card className="gap-4 p-4">
            <h2 className="text-lg font-semibold tracking-tight">{t("detail.tournament")}</h2>
            <p className="text-sm text-muted-foreground">
              {[review.source.startsAt && date(review.source.startsAt), review.source.endsAt && date(review.source.endsAt), review.source.region]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {review.tournament ? (
              <Link
                href={`/admin/tournaments/${review.tournament.id}`}
                className="w-fit text-sm font-medium underline-offset-4 hover:underline focus-visible:underline active:opacity-70"
              >
                {review.tournament.name}
              </Link>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <AdminField
                  label={t("detail.target")}
                  htmlFor="coverage-target"
                  required
                  hint={t("detail.targetHint")}
                  error={errors.tournament && !mode ? t(`error.${errors.tournament}`) : null}
                >
                  <AdminSelectField
                    id="coverage-target"
                    disabled={!editable}
                    value={mode}
                    options={[
                      { value: "existing", label: t("detail.tournamentExisting") },
                      { value: "create", label: t("detail.tournamentCreate") },
                    ]}
                    onValueChange={(value) => setMode(value as "existing" | "create")}
                  />
                </AdminField>
                {mode === "existing" && (
                  <AdminField
                    label={t("detail.tournament")}
                    htmlFor="coverage-tournament"
                    required
                    error={errors.tournament ? t(`error.${errors.tournament}`) : null}
                  >
                    <TournamentPicker
                      id="coverage-tournament"
                      invalid={!!errors.tournament}
                      value={tournament}
                      onChange={setTournament}
                      placeholder={t("detail.chooseTournament")}
                      searchPlaceholder={t("detail.search")}
                      noResultsLabel={t("detail.noResults")}
                    />
                  </AdminField>
                )}
              </div>
            )}
          </Card>

          <Card className="gap-0 overflow-hidden py-0">
            <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight">{t("detail.teams", { count: review.teams.length })}</h2>
                <AdminInfoHint>{t("detail.playersHint")}</AdminInfoHint>
              </div>
              {editable && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!Object.values(teamChoices).some((c) => c.mode === "")}
                  onClick={() => setTeamChoices(createUnmatched)}
                >
                  {t("detail.createUnmatched")}
                </Button>
              )}
            </div>
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead>{t("detail.sourceName")}</TableHead>
                  <TableHead>{t("detail.action")}</TableHead>
                  <TableHead>{t("detail.local")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {review.teams.map((team) => (
                  <CoverageChoiceRow
                    key={team.externalId}
                    label={team.name}
                    detail={team.shortName ?? ""}
                    choice={teamChoices[team.externalId]!}
                    source={team.source}
                    modes={["map", "create"]}
                    disabled={!editable}
                    error={errors.teams[team.externalId] && t(`error.${errors.teams[team.externalId]!}`)}
                    onChange={(choice) => setTeamChoices((all) => ({ ...all, [team.externalId]: choice }))}
                    renderPicker={(invalid) => (
                      <TeamPicker
                        invalid={invalid}
                        value={teamChoices[team.externalId]!.target}
                        onChange={(target) => setTeamChoices((all) => ({ ...all, [team.externalId]: { mode: "map", target } }))}
                        placeholder={t("detail.chooseTeam")}
                        searchPlaceholder={t("detail.search")}
                        noResultsLabel={t("detail.noResults")}
                      />
                    )}
                  />
                ))}
              </TableBody>
            </Table>
          </Card>

          <Card className="gap-3 p-4">
            <h2 className="text-lg font-semibold tracking-tight">{t("detail.summary")}</h2>
            <p className="text-sm">{t("detail.counts", review.counts)}</p>
            {corrections.length > 0 && (
              <div className="flex flex-col gap-1">
                <h3 className="text-sm font-medium">{t("detail.corrections")}</h3>
                <ul className="list-disc pl-5 text-sm text-muted-foreground">
                  {corrections.map((c, i) => (
                    <li key={i}>
                      {c.match} ({c.reason}) : {c.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {review.removals.length > 0 && (
              <div className="flex flex-col gap-1">
                <h3 className="text-sm font-medium">{t("detail.removals")}</h3>
                <ul className="list-disc pl-5 text-sm text-muted-foreground">
                  {review.removals.map((r, i) => (
                    <li key={i}>
                      {r.handle} ({r.team})
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex items-center gap-2">
              <Checkbox id="coverage-bracket" checked={importBracket} disabled={!editable} onCheckedChange={(v) => setImportBracket(v === true)} />
              <label htmlFor="coverage-bracket" className="text-sm">
                {t("detail.importBracket")}
              </label>
              <AdminInfoHint>{t("detail.importBracketHint")}</AdminInfoHint>
            </div>
            {review.removals.length > 0 && (
              <div className="flex items-center gap-2">
                <Checkbox id="coverage-remove" checked={removeMissing} disabled={!editable} onCheckedChange={(v) => setRemoveMissing(v === true)} />
                <label htmlFor="coverage-remove" className="text-sm">
                  {t("detail.removeMissing")}
                </label>
                <AdminInfoHint>{t("detail.removeMissingHint")}</AdminInfoHint>
              </div>
            )}
            {errors.form && (
              <p role="alert" className="text-sm text-destructive">
                {t(`error.${errors.form}`)}
              </p>
            )}
            {editable && (
              <Button className="w-fit" disabled={isPending} onClick={() => setConfirming("apply")}>
                {isPending && <Spinner />}
                {t("detail.apply")}
              </Button>
            )}
          </Card>
        </>
      )}

      <AdminConfirmDialog
        open={confirming === "apply"}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t("detail.confirmTitle")}
        description={t("detail.confirmDescription")}
        confirmLabel={t("detail.apply")}
        cancelLabel={t("cancel")}
        pending={isPending}
        onConfirm={apply}
      >
        {isPending && <Spinner className="mx-auto" />}
      </AdminConfirmDialog>
      <AdminConfirmDialog
        open={confirming === "forget"}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t("detail.forgetTitle")}
        description={t("detail.forgetDescription")}
        confirmLabel={t("detail.forget")}
        cancelLabel={t("cancel")}
        destructive
        pending={isPending}
        onConfirm={forget}
      />
    </div>
  );
}
