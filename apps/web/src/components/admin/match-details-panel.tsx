/**
 * GC-Stats - match-details-panel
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
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { DateTimeInput } from "@/components/admin/admin-datetime-input";
import { EntrantSelect } from "@/components/admin/entrant-select";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import {
  updateMatchDetails,
  reportMatchResult,
  reportDoubleForfeit,
  saveMatchLiveScore,
  type MatchDetailsFieldErrors,
  type ReportResultFieldErrors,
} from "@/actions/admin-matches";
import { matchStatusBadgeVariant } from "@/lib/status-colors";
import type { AdminMatchDetail } from "@/lib/admin-matches";
import { useGame } from "@/lib/use-game";

const ENTRANT_NONE = "none";
const STATUS_VALUES = ["pending", "live"] as const;
const BEST_OF_VALUES = ["1", "3", "5", "7"] as const;
type StatusValue = (typeof STATUS_VALUES)[number] | "completed";

/**
 * Single form for both the match's fields and its result — mirrors V1's
 * `admin/matches/_form.blade.php`, a single grid with the score fields
 * inline (V1 shows them whenever `isset($match)`, which is always true
 * here — this page never handles match *creation*). Where V1 derives the
 * winner purely from score comparison (`Matchs::getResultForTeam()`), this
 * does the same instead of asking for an explicit winner field, then calls
 * the same `resolveMatch` (Phase 2) used everywhere else so bracket
 * auto-progression still fires.
 */
export function MatchForm({ match, entrants, canManage }: { match: AdminMatchDetail; entrants: { id: number; displayName: string }[]; canManage: boolean }) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.matches");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [detailsErrors, setDetailsErrors] = useState<MatchDetailsFieldErrors>({});
  const [resultErrors, setResultErrors] = useState<ReportResultFieldErrors>({});

  const locked = match.status === "completed";

  const [entrantAId, setEntrantAId] = useState(match.entrantAId !== null ? String(match.entrantAId) : ENTRANT_NONE);
  const [entrantBId, setEntrantBId] = useState(match.entrantBId !== null ? String(match.entrantBId) : ENTRANT_NONE);
  const [status, setStatus] = useState<StatusValue>(match.status);
  // "completed" is never offered as a manual target (must go through result
  // reporting) but stays selectable if that's already the current value, so
  // saving other fields (patch, best of...) doesn't silently un-complete it.
  const statusOptions: StatusValue[] = match.status === "completed" ? ["completed", ...STATUS_VALUES] : [...STATUS_VALUES];
  const [scheduledAt, setScheduledAt] = useState<string | null>(match.scheduledAt);
  const [bestOf, setBestOf] = useState(String(match.bestOf));
  const [patch, setPatch] = useState(match.patch ?? "");
  const [label, setLabel] = useState(match.label ?? "");
  const [scoreA, setScoreA] = useState(match.scoreA !== null ? String(match.scoreA) : "");
  const [scoreB, setScoreB] = useState(match.scoreB !== null ? String(match.scoreB) : "");

  /** Picking another team than the stored one empties the score fields, the old result does not apply to it. */
  function changeEntrant(set: (value: string) => void, stored: number | null, id: number | null) {
    set(id === null ? ENTRANT_NONE : String(id));
    if (stored === null || stored === id) return;
    setScoreA("");
    setScoreB("");
  }

  const bothEntrantsSet = entrantAId !== ENTRANT_NONE && entrantBId !== ENTRANT_NONE;
  // BYE: exactly one team set, the empty side gets -1 and the present team wins.
  const noEntrantSet = entrantAId === ENTRANT_NONE && entrantBId === ENTRANT_NONE;
  const isBye = !bothEntrantsSet && !noEntrantSet;
  const scoresDisabled = locked || !canManage || noEntrantSet;

  const detailsErr = (field: keyof MatchDetailsFieldErrors) => (detailsErrors[field] ? t(`detailsError.${detailsErrors[field]}`) : undefined);
  const resultErr = (field: keyof ReportResultFieldErrors) => (resultErrors[field] ? t(`resultError.${resultErrors[field]}`) : undefined);

  function handleSave() {
    setDetailsErrors({});
    setResultErrors({});
    startTransition(async () => {
      const detailsResult = await updateMatchDetails(game, match.id, {
        entrantAId: entrantAId === ENTRANT_NONE ? null : Number(entrantAId),
        entrantBId: entrantBId === ENTRANT_NONE ? null : Number(entrantBId),
        status,
        scheduledAt,
        bestOf,
        patch,
        label,
      });
      if (!detailsResult.ok) {
        setDetailsErrors(detailsResult.fieldErrors);
        return;
      }
      if (detailsResult.nextMatchStarted) toast.warning(t("nextMatchStarted"));

      // Changing a team emptied the fields, but its games can give the same score as before. The form is not built again then.
      if (detailsResult.score && scoreA.trim() === "" && scoreB.trim() === "") {
        setScoreA(detailsResult.score.a !== null ? String(detailsResult.score.a) : "");
        setScoreB(detailsResult.score.b !== null ? String(detailsResult.score.b) : "");
      }

      const scoreAFilled = scoreA.trim() !== "";
      const scoreBFilled = scoreB.trim() !== "";
      if (!locked && !detailsResult.completed && !noEntrantSet && (scoreAFilled || scoreBFilled)) {
        if (!scoreAFilled || !scoreBFilled) {
          setResultErrors({ score: "invalid" });
          return;
        }
        const a = Number(scoreA);
        const b = Number(scoreB);
        if (!Number.isInteger(a) || !Number.isInteger(b) || a < -1 || b < -1) {
          setResultErrors({ score: "invalid" });
          return;
        }
        // -1 is the forfeit sentinel (no boolean field, mirrors V1's
        // Matchs/GameMap score columns) — whichever side has it lost by
        // forfeit, the other side wins regardless of its own score. -1 on
        // both sides is a double forfeit: a loss for both, group matches only.
        if (isBye) {
          // The empty side must carry -1, the present team wins.
          const emptyScore = entrantAId === ENTRANT_NONE ? a : b;
          if (emptyScore !== -1) {
            setResultErrors({ score: "byeNeedsForfeitScore" });
            return;
          }
          const byeResult = await reportMatchResult(game, match.id, {
            winnerId: Number(entrantAId === ENTRANT_NONE ? entrantBId : entrantAId),
            scoreA,
            scoreB,
          });
          if (!byeResult.ok) {
            setResultErrors(byeResult.fieldErrors);
            return;
          }
          router.refresh();
          toast.success(t("detailsSaveSuccess"));
          return;
        }
        if (a === -1 && b === -1) {
          if (!match.inGroup) {
            setResultErrors({ score: "bothCannotForfeit" });
            return;
          }
          const forfeitResult = await reportDoubleForfeit(game, match.id);
          if (!forfeitResult.ok) {
            setResultErrors(forfeitResult.fieldErrors);
            return;
          }
          router.refresh();
          toast.success(t("detailsSaveSuccess"));
          return;
        }
        // Only a decided series is reported as a result (completes the match
        // and propagates it). Anything else, 1-1 in a BO3, 0-0, is just the
        // running score and leaves the match open. BO1 scores are rounds.
        const winsNeeded = Number(bestOf) === 1 ? 13 : Math.ceil(Number(bestOf) / 2);
        const decided = a === -1 || b === -1 || (a !== b && Math.max(a, b) >= winsNeeded);
        const resultResult = decided
          ? await reportMatchResult(game, match.id, { winnerId: a === -1 || (b !== -1 && b > a) ? Number(entrantBId) : Number(entrantAId), scoreA, scoreB })
          : await saveMatchLiveScore(game, match.id, { scoreA, scoreB });
        if (!resultResult.ok) {
          setResultErrors(resultResult.fieldErrors);
          return;
        }
      } else if (detailsResult.syncFailed) {
        router.refresh();
        toast.warning(t("scoreSyncFailed"));
        return;
      }

      router.refresh();
      const score = detailsResult.score;
      const typedIgnored = detailsResult.completed && ((scoreAFilled && Number(scoreA) !== score?.a) || (scoreBFilled && Number(scoreB) !== score?.b));
      if (typedIgnored) toast.warning(t("typedScoreIgnored"));
      else toast.success(t("detailsSaveSuccess"));
    });
  }

  const statusSelectOptions = statusOptions.map((v) => ({ value: v, label: t(`status.${v}`) }));
  const bestOfOptions = BEST_OF_VALUES.map((v) => ({ value: v, label: `BO${v}` }));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        handleSave();
      }}
    >
      <AdminSectionCard
        title={
          <span className="flex items-center gap-2">
            {t("detailsHeading")}
            <Badge variant={matchStatusBadgeVariant(match.status)}>{t(`status.${match.status}`)}</Badge>
          </span>
        }
        contentClassName="flex flex-col gap-4"
      >
        {locked && <p className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">{t("completedLockedNotice")}</p>}
        {(resultErr("winnerId") || resultErr("matchId")) && (
          <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {resultErr("winnerId") ?? resultErr("matchId")}
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <AdminField label={t("fieldEntrantA")} htmlFor="m-entrant-a" error={detailsErr("entrantAId")}>
            <EntrantSelect
              id="m-entrant-a"
              value={entrantAId === ENTRANT_NONE ? null : Number(entrantAId)}
              entrants={entrants}
              onChange={(id) => changeEntrant(setEntrantAId, match.entrantAId, id)}
              noneLabel={t("entrantNone")}
              disabled={locked || !canManage}
              invalid={!!detailsErr("entrantAId")}
            />
          </AdminField>
          <AdminField label={t("fieldEntrantB")} htmlFor="m-entrant-b" error={detailsErr("entrantBId")}>
            <EntrantSelect
              id="m-entrant-b"
              value={entrantBId === ENTRANT_NONE ? null : Number(entrantBId)}
              entrants={entrants}
              onChange={(id) => changeEntrant(setEntrantBId, match.entrantBId, id)}
              noneLabel={t("entrantNone")}
              disabled={locked || !canManage}
              invalid={!!detailsErr("entrantBId")}
            />
          </AdminField>

          <AdminField label={t("fieldStatus")} htmlFor="m-status" required error={detailsErr("status")}>
            <AdminSelectField
              id="m-status"
              searchable={false}
              className="w-full"
              value={status}
              options={statusSelectOptions}
              onValueChange={(v) => setStatus(v as StatusValue)}
              disabled={!canManage}
              invalid={!!detailsErrors.status}
            />
          </AdminField>
          <AdminField label={t("fieldBestOf")} htmlFor="m-best-of" required error={detailsErr("bestOf")}>
            <AdminSelectField
              id="m-best-of"
              searchable={false}
              className="w-full"
              value={bestOf}
              options={bestOfOptions}
              onValueChange={setBestOf}
              disabled={!canManage}
              invalid={!!detailsErrors.bestOf}
            />
          </AdminField>

          <AdminField
            label={t("fieldScoreA")}
            htmlFor="m-score-a"
            error={resultErr("score")}
            hint={noEntrantSet ? t("resultNeedsBothEntrants") : t("scoreForfeitHint")}
          >
            <Input
              id="m-score-a"
              type="number"
              min={-1}
              value={scoreA}
              onChange={(e) => setScoreA(e.target.value)}
              disabled={scoresDisabled}
              aria-invalid={!!resultErrors.score}
            />
          </AdminField>
          <AdminField label={t("fieldScoreB")} htmlFor="m-score-b" error={resultErr("score")}>
            <Input
              id="m-score-b"
              type="number"
              min={-1}
              value={scoreB}
              onChange={(e) => setScoreB(e.target.value)}
              disabled={scoresDisabled}
              aria-invalid={!!resultErrors.score}
            />
          </AdminField>

          <AdminField className="md:col-span-2" label={t("fieldScheduledAt")} htmlFor="m-scheduled-at" error={detailsErr("scheduledAt")}>
            <DateTimeInput id="m-scheduled-at" value={scheduledAt} onChange={setScheduledAt} disabled={!canManage} aria-invalid={!!detailsErrors.scheduledAt} />
          </AdminField>

          <AdminField label={t("fieldPatch")} htmlFor="m-patch" error={detailsErr("patch")}>
            <Input
              id="m-patch"
              placeholder="9.03"
              value={patch}
              onChange={(e) => setPatch(e.target.value)}
              disabled={!canManage}
              aria-invalid={!!detailsErrors.patch}
            />
          </AdminField>
          <AdminField label={t("fieldLabel")} htmlFor="m-label" error={detailsErr("label")}>
            <Input id="m-label" value={label} onChange={(e) => setLabel(e.target.value)} disabled={!canManage} aria-invalid={!!detailsErrors.label} />
          </AdminField>
        </div>

        {canManage && (
          <div>
            <Button type="submit" disabled={isPending}>
              {isPending && <Spinner />}
              {isPending ? t("saving") : t("save")}
            </Button>
          </div>
        )}
      </AdminSectionCard>
    </form>
  );
}
