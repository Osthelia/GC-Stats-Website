/**
 * GC-Stats - sanction-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";
import { Segmented } from "@osthelia/dashboard-ui/components/segmented";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { DateTimeInput } from "@/components/admin/admin-datetime-input";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { AdminRemoteSelect } from "@/components/admin/admin-remote-select";
import { searchTeams, searchUsersForLink } from "@/actions/admin-players";
import { createSanction, type SanctionFieldErrors } from "@/actions/admin-sanctions";
import { SANCTION_TYPES } from "@/lib/sanction-constants";
import { useGame } from "@/lib/use-game";
import { GAMES, type GameSlug } from "@gc-stats/db/game";

type TargetMode = "user" | "team";

function nowToMinute(): string {
  return new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
}

export function SanctionDialog({
  open,
  onOpenChange,
  initialUser = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-selects the target user (e.g. opened from a report review) instead of starting empty. */
  initialUser?: { id: string; username: string | null } | null;
}) {
  const game = useGame();
  const t = useTranslations("admin.sanctions");
  const tGame = useTranslations("game");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<SanctionFieldErrors>({});
  const [targetMode, setTargetMode] = useState<TargetMode>("user");
  const [user, setUser] = useState<{ id: string; username: string | null } | null>(null);
  const [team, setTeam] = useState<{ id: number; name: string } | null>(null);
  // Team ids are counted per game: the team is picked from, and stored with, one game. The page's game to start with.
  const [teamGame, setTeamGame] = useState<GameSlug>(game);
  const [type, setType] = useState<string>("warning");
  const [reason, setReason] = useState("");
  const [startsAt, setStartsAt] = useState<string | null>(nowToMinute());
  const [endsAt, setEndsAt] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setFieldErrors({});
      setTargetMode("user");
      setUser(initialUser);
      setTeam(null);
      setTeamGame(game);
      setType("warning");
      setReason("");
      setStartsAt(nowToMinute());
      setEndsAt(null);
    }
  }, [open, initialUser, game]);

  function handleSubmit() {
    setFieldErrors({});
    startTransition(async () => {
      const result = await createSanction(game, {
        userId: targetMode === "user" ? (user?.id ?? null) : null,
        teamId: targetMode === "team" ? (team?.id ?? null) : null,
        teamGame: targetMode === "team" ? teamGame : null,
        type,
        reason,
        startsAt: startsAt ?? "",
        endsAt: endsAt ?? "",
      });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(t("createSuccess"));
    });
  }

  const err = (field: keyof SanctionFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);
  const typeOptions = SANCTION_TYPES.map((v) => ({ value: v, label: t(`type.${v}`) }));

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("createTitle")}
      description={t("createDescription")}
      submitLabel={isPending ? t("saving") : t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
    >
      <AdminField label={t("fieldTarget")} htmlFor="sanction-target" required error={err("target")}>
        <div className="flex flex-col gap-2">
          <Segmented
            label={t("fieldTarget")}
            value={targetMode}
            onValueChange={setTargetMode}
            options={[
              { value: "user", label: t("targetUser") },
              { value: "team", label: t("targetTeam") },
            ]}
          />
          {targetMode === "user" ? (
            <AdminRemoteSelect
              id="sanction-target"
              invalid={!!fieldErrors.target}
              value={user ? { value: user.id, label: user.username ?? user.id } : null}
              onChange={(option) => setUser(option ? { id: option.value, username: option.label } : null)}
              search={async (query) =>
                (await searchUsersForLink(query)).map((u) => ({ value: u.id, label: u.username ?? u.id, description: u.email ?? undefined }))
              }
              placeholder={t("pickUserPlaceholder")}
              searchPlaceholder={t("pickUserSearchPlaceholder")}
              emptyLabel={t("pickNoResults")}
            />
          ) : (
            <div className="flex flex-col gap-2">
              <Segmented
                label={tGame("switcherLabel")}
                value={teamGame}
                onValueChange={(option) => {
                  // A team picked in the other game is not a team of this one.
                  if (option !== teamGame) setTeam(null);
                  setTeamGame(option);
                }}
                options={GAMES.map((option) => ({ value: option, label: tGame(option) }))}
              />
              {/* Keyed by the game, so the search starts over in the other game. */}
              <AdminRemoteSelect
                key={teamGame}
                id="sanction-target"
                invalid={!!fieldErrors.target}
                value={team ? { value: String(team.id), label: team.name } : null}
                onChange={(option) => setTeam(option ? { id: Number(option.value), name: option.label } : null)}
                search={async (query) => (await searchTeams(teamGame, query)).map((row) => ({ value: String(row.id), label: row.name }))}
                placeholder={t("pickTeamPlaceholder")}
                searchPlaceholder={t("pickTeamSearchPlaceholder")}
                emptyLabel={t("pickNoResults")}
              />
            </div>
          )}
        </div>
      </AdminField>

      <AdminField label={t("fieldType")} htmlFor="sanction-type" required>
        <AdminSelectField id="sanction-type" value={type} options={typeOptions} onValueChange={setType} />
      </AdminField>

      <AdminField label={t("fieldReason")} htmlFor="sanction-reason" required error={err("reason")}>
        <Textarea id="sanction-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} aria-invalid={!!fieldErrors.reason} />
      </AdminField>

      <div className="grid grid-cols-1 gap-4">
        <AdminField label={t("fieldStartsAt")} htmlFor="sanction-starts" required error={err("startsAt")}>
          <DateTimeInput id="sanction-starts" value={startsAt} onChange={setStartsAt} aria-invalid={!!fieldErrors.startsAt} />
        </AdminField>
        <AdminField label={t("fieldEndsAt")} htmlFor="sanction-ends" error={err("endsAt")} hint={t("fieldEndsAtHint")}>
          <DateTimeInput id="sanction-ends" value={endsAt} onChange={setEndsAt} aria-invalid={!!fieldErrors.endsAt} />
        </AdminField>
      </div>
    </AdminFormDialog>
  );
}
