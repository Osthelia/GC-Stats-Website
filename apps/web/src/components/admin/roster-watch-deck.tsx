/**
 * GC-Stats - roster-watch-deck
 *
 * Card by card review of the pending tweets: the tweet with its images on top,
 * big fixed action buttons below.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowLeft, Check, ChevronsRight, ExternalLink, EyeOff, ImageOff, Languages, Pencil, Play, RotateCcw, XCircle } from "lucide-react";
import { getPathname, useRouter } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Card } from "@osthelia/dashboard-ui/components/card";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminEntityLogo } from "@/components/admin/admin-entity-logo";
import { FormattedDate } from "@/components/formatted-date";
import { reviewRosterSignal } from "@/actions/admin-roster-watch";
import type { SignalStatus } from "@/lib/roster-watch/constants";
import { cn } from "@/lib/utils";
import type { RosterWatchRow } from "@/lib/admin-roster-watch";
import type { AppLocale } from "@/i18n/routing";
import type { ReviewInput } from "@/lib/roster-watch/review";

type SeenCard = { row: RosterWatchRow; decision: SignalStatus | null };

// Big touch friendly actions of the deck, the V2 outline button made taller.
const BIG_BUTTON = "h-14 flex-1 gap-2 px-4 text-base active:scale-95";

function MediaBlock({ media, label }: { media: RosterWatchRow["media"][number]; label: string }) {
  const [failed, setFailed] = useState(false);
  const preview = media.type === "photo" ? media.url : media.previewUrl;

  return (
    <a
      href={media.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className="relative flex min-h-40 items-center justify-center overflow-hidden rounded-lg border bg-muted transition-opacity hover:opacity-90 active:opacity-70"
    >
      {preview && !failed ? (
        <img src={preview} alt="" className="max-h-[60vh] w-full object-contain" onError={() => setFailed(true)} />
      ) : (
        <ImageOff className="size-8 text-muted-foreground" />
      )}
      {media.type === "video" && (
        <span className="absolute inset-0 flex items-center justify-center bg-black/30 text-white">
          <Play className="size-12" />
        </span>
      )}
    </a>
  );
}

export function RosterWatchDeck({ rows, canManage }: { rows: RosterWatchRow[]; canManage: boolean }) {
  const t = useTranslations("admin.rosterWatch");
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // Cards already seen, with the decision taken (null when skipped), so the reviewer can walk back.
  const [history, setHistory] = useState<SeenCard[]>([]);
  // Index in the history while walking back, null on the live queue.
  const [cursor, setCursor] = useState<number | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const seen = new Set(history.map((card) => card.row.id));
  const queue = rows.filter((candidate) => !seen.has(candidate.id));
  const revisited = cursor === null ? undefined : history[cursor];
  const row = revisited?.row ?? queue[0];
  const decision = revisited?.decision ?? null;

  function previous() {
    setCursor((cursor ?? history.length) - 1);
    setShowOriginal(false);
  }

  /** Records the decision on the current card and moves to the following one. */
  function advance(taken: SignalStatus | null) {
    if (!row) return;
    const card = { row, decision: taken };
    if (cursor === null) setHistory([...history, card]);
    else {
      setHistory(history.map((entry, index) => (index === cursor ? card : entry)));
      setCursor(cursor + 1 < history.length ? cursor + 1 : null);
    }
    setShowOriginal(false);
  }

  function restart() {
    setHistory([]);
    setCursor(null);
  }

  function submit(status: SignalStatus, input: ReviewInput) {
    if (!row) return;
    // Same decision as before, nothing to save.
    if (status === decision) return advance(status);
    setBusyAction(status);
    startTransition(async () => {
      const result = await reviewRosterSignal(row.id, input, decision);
      setBusyAction(null);
      if (!result.ok) {
        toast.error(t(`error.${result.error}`));
        return;
      }
      advance(result.status);
      toast.success(t(`reviewed.${result.status}`));
      router.refresh();
    });
  }

  function editTeam() {
    if (row) window.open(getPathname({ href: `/admin/teams/${row.teamId}`, locale }), "_blank", "noopener");
  }

  const backButton = (
    <Button variant="outline" disabled={isPending || (cursor ?? history.length) === 0} className={BIG_BUTTON} onClick={previous}>
      <ArrowLeft />
      {t("deck.back")}
    </Button>
  );

  if (!row) {
    return (
      <Card className="items-center gap-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">{t(history.length > 0 ? "deck.allSeen" : "empty")}</p>
        {history.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2">
            <div className="flex">{backButton}</div>
            <Button variant="outline" className={cn(BIG_BUTTON, "flex-none px-6")} onClick={restart}>
              <RotateCcw />
              {t("deck.restart")}
            </Button>
          </div>
        )}
      </Card>
    );
  }

  const hasTranslation = !!row.textEn && row.textEn !== row.text;
  const shownText = hasTranslation && !showOriginal ? row.textEn : row.text;

  return (
    <div className="flex flex-col gap-4">
      <Card className="mx-auto w-full max-w-2xl gap-4 p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <AdminEntityLogo src={row.teamLogoUrl} alt={row.teamName} sizeClassName="size-10" />
            <div className="min-w-0">
              <p className="truncate font-semibold">{row.teamName}</p>
              <p className="text-xs text-muted-foreground">
                <FormattedDate date={row.tweetedAt} mode="datetime" />
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            {row.verdict && (
              <Badge variant={row.verdict === "roster" ? "success" : "warning"}>{t(`confidence.${row.verdict === "roster" ? "sure" : "unsure"}`)}</Badge>
            )}
            {decision && <Badge variant="secondary">{t(`reviewed.${decision}`)}</Badge>}
            <span className="text-xs text-muted-foreground">{t("deck.remaining", { count: queue.length })}</span>
          </div>
        </div>

        <p className="whitespace-pre-wrap break-words text-lg leading-relaxed">{shownText || t("card.noText")}</p>

        {hasTranslation && (
          <button
            type="button"
            className="inline-flex items-center gap-1.5 self-start text-xs text-muted-foreground transition-colors hover:text-foreground active:opacity-70"
            onClick={() => setShowOriginal((value) => !value)}
          >
            <Languages className="size-3.5" />
            {t(showOriginal ? "deck.showTranslation" : "deck.showOriginal")}
          </button>
        )}

        {row.media.length > 0 && (
          <div className="flex flex-col gap-3">
            {row.media.map((media) => (
              <MediaBlock key={media.url} media={media} label={t(media.type === "photo" ? "card.openPhoto" : "card.openVideo")} />
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {row.topic && <Badge variant="secondary">{t(`topic.${row.topic}`)}</Badge>}
          {row.players.length > 0 && (
            <span className="text-xs text-muted-foreground">
              {t("card.players")} {row.players.join(", ")}
            </span>
          )}
        </div>
        {row.llmReason && <p className="text-sm text-muted-foreground">{row.llmReason}</p>}

        <a
          href={row.tweetUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 self-start text-xs text-muted-foreground transition-colors hover:text-foreground active:opacity-70"
        >
          <ExternalLink className="size-3.5" />
          {t("card.openTweet")}
        </a>
      </Card>

      <div className="sticky bottom-0 z-10 -mx-1 border-t bg-background/95 px-1 py-3 backdrop-blur">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {backButton}
            <Button variant="outline" disabled={isPending} className={BIG_BUTTON} onClick={() => advance(decision)}>
              <ChevronsRight />
              {t("deck.next")}
            </Button>
            {canManage && (
              <>
                <Button variant="outline" disabled={isPending} className={BIG_BUTTON} onClick={editTeam}>
                  <Pencil />
                  {t("actions.editTeam")}
                </Button>
                <Button disabled={isPending} className={BIG_BUTTON} onClick={() => submit("team_edited", { action: "team_edited" })}>
                  {busyAction === "team_edited" ? <Spinner /> : <Check />}
                  {t("actions.done")}
                </Button>
                <Button variant="outline" disabled={isPending} className={BIG_BUTTON} onClick={() => submit("ignored", { action: "ignored" })}>
                  {busyAction === "ignored" ? <Spinner /> : <EyeOff />}
                  {t("actions.ignore")}
                </Button>
                <Button
                  variant="outline"
                  disabled={isPending}
                  className={BIG_BUTTON}
                  onClick={() => submit("marked_not_roster", { action: "marked_not_roster" })}
                >
                  {busyAction === "marked_not_roster" ? <Spinner /> : <XCircle />}
                  {t("actions.notRoster")}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
