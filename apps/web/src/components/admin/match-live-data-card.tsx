/**
 * GC-Stats - match-live-data-card
 *
 * Links a match to its GRID series, which turns on the live data panel of the public match page.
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
import { setMatchGridSeries, unlinkMatchGridSeries, type GridSeriesError } from "@/actions/admin-match-live-data";
import { useRouter } from "@/i18n/navigation";
import { useGame } from "@/lib/use-game";

export function MatchLiveDataCard({
  matchId,
  seriesId,
  configured,
  canManage,
}: {
  matchId: number;
  seriesId: string | null;
  configured: boolean;
  canManage: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.matches.liveData");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [value, setValue] = useState(seriesId ?? "");
  const [error, setError] = useState<GridSeriesError | null>(null);

  function run(unlink: boolean) {
    setError(null);
    startTransition(async () => {
      const result = unlink ? await unlinkMatchGridSeries(game, matchId) : await setMatchGridSeries(game, matchId, value);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (unlink) setValue("");
      router.refresh();
      toast.success(t(unlink ? "unlinked" : "saved"));
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(false);
      }}
    >
      <AdminSectionCard title={t("heading")} contentClassName="flex flex-col gap-4">
        {!configured && <p className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">{t("notConfigured")}</p>}
        <AdminField label={t("fieldSeriesId")} htmlFor="m-grid-series" required hint={t("hint")} error={error ? t(`error.${error}`) : undefined}>
          <Input
            id="m-grid-series"
            inputMode="numeric"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={!canManage}
            aria-invalid={!!error}
          />
        </AdminField>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={isPending}>
              {isPending && <Spinner />}
              {t("save")}
            </Button>
            {seriesId && (
              <Button type="button" variant="outline" disabled={isPending} onClick={() => run(true)}>
                {t("unlink")}
              </Button>
            )}
          </div>
        )}
      </AdminSectionCard>
    </form>
  );
}
