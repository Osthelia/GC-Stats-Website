/**
 * GC-Stats - player-team-history-dialog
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
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { CountryFlag } from "@/components/admin/country-flag";
import { LanePicker } from "@/components/admin/lane-picker";
import { TeamPicker } from "@/components/admin/team-picker";
import { RosterLeftFields } from "@/components/admin/roster-left-fields";
import { RosterSourceField } from "@/components/admin/roster-source-field";
import { useRosterConflicts } from "@/components/admin/roster-conflict-dialog";
import {
  addPlayerTeamHistoryEntry,
  updatePlayerTeamHistoryEntry,
  type AddTeamHistoryFieldErrors,
  type TeamHistoryEntryFieldErrors,
} from "@/actions/admin-players";
import { type ROSTER_ROLES, lanesForRole, rosterRolesFor, roleHasLanes, roleHasSeveralLanes } from "@/lib/roster-roles";
import { gameHasLanes } from "@gc-stats/db/game";
import type { LeagueRole } from "@gc-stats/lol-stats-engine";
import type { AdminPlayerTeamHistoryEntry } from "@/lib/admin-players";
import { useGame } from "@/lib/use-game";
import { DateInput } from "@osthelia/dashboard-ui/components/date-input";

type RosterRole = (typeof ROSTER_ROLES)[number];
type FormState = {
  team: { id: number; name: string } | null;
  role: RosterRole;
  from: string;
  until: string;
  hasLeft: boolean;
  inactiveSince: string;
  joinSource: string;
  leftSource: string;
  lanes: LeagueRole[];
};

const today = () => new Date().toISOString().slice(0, 10);

function emptyState(): FormState {
  return { team: null, role: "player", from: today(), until: "", hasLeft: false, inactiveSince: "", joinSource: "", leftSource: "", lanes: [] };
}

function stateFromEntry(entry: AdminPlayerTeamHistoryEntry): FormState {
  return {
    team: { id: entry.teamId, name: entry.teamName },
    role: entry.role as RosterRole,
    from: entry.since ?? today(),
    until: entry.until ?? "",
    hasLeft: entry.hasLeft,
    inactiveSince: entry.inactiveSince ?? "",
    joinSource: entry.joinSource ?? "",
    leftSource: entry.leftSource ?? "",
    lanes: entry.lanes,
  };
}

/** Adds a stint of the player in a team (no `entry`) or edits one, from the team history table. */
export function PlayerTeamHistoryDialog({
  playerId,
  playerHandle,
  entry,
  open,
  onOpenChange,
}: {
  playerId: number;
  playerHandle: string;
  entry: AdminPlayerTeamHistoryEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.players.edit");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<FormState>(emptyState());
  const [errors, setErrors] = useState<AddTeamHistoryFieldErrors & TeamHistoryEntryFieldErrors>({});
  const { resolveConflicts, dialog: conflictDialog } = useRosterConflicts();

  useEffect(() => {
    if (open) {
      setForm(entry ? stateFromEntry(entry) : emptyState());
      setErrors({});
    }
  }, [open, entry]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const err = (field: keyof (AddTeamHistoryFieldErrors & TeamHistoryEntryFieldErrors)) =>
    errors[field] ? t(`error.${errors[field]}` as "error.invalid") : undefined;
  const idPrefix = entry ? `history-edit-${entry.membershipId}` : "history-add";

  async function handleSubmit() {
    setErrors({});
    const teamId = entry?.teamId ?? form.team?.id ?? null;
    // A stint still open asks what to do with the entries the player keeps open in other teams.
    const closeIds = teamId !== null && !form.hasLeft ? await resolveConflicts(playerId, playerHandle, teamId, entry?.membershipId) : [];
    if (!closeIds) return;

    startTransition(async () => {
      const result = entry
        ? await updatePlayerTeamHistoryEntry(
            game,
            entry.membershipId,
            form.role,
            form.from,
            form.until,
            form.hasLeft,
            form.inactiveSince,
            form.joinSource,
            form.hasLeft ? form.leftSource : "",
            closeIds,
            form.lanes,
          )
        : await addPlayerTeamHistoryEntry(
            game,
            playerId,
            teamId,
            form.role,
            form.from,
            form.until,
            form.hasLeft,
            form.inactiveSince || null,
            form.joinSource,
            form.hasLeft ? form.leftSource : "",
            closeIds,
            form.lanes,
          );
      if (!result.ok) {
        setErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      // Not a reload: that would throw away unsaved changes in the profile form of the page.
      router.refresh();
      toast.success(entry ? t("historyEditSuccess") : t("historyAddSuccess"));
    });
  }

  return (
    <>
      <AdminFormDialog
        open={open}
        onOpenChange={onOpenChange}
        size="lg"
        title={entry ? t("historyEditTitle", { team: entry.teamName }) : t("historyAddTitle")}
        description={entry ? t("historyEditDescription") : t("historyAddDescription")}
        submitLabel={entry ? t("save") : t("historyAddSubmit")}
        cancelLabel={t("cancel")}
        onSubmit={handleSubmit}
        pending={isPending}
      >
        {entry ? (
          <div className="flex items-center gap-2 rounded-xl bg-muted/40 px-3 py-2 text-sm font-medium">
            <CountryFlag code={entry.teamCountryCode} secondaryCode={entry.teamSecondaryCountryCode} className="size-3.5 shrink-0" />
            {entry.teamName}
          </div>
        ) : (
          <AdminField label={t("historyAddTeamLabel")} htmlFor={`${idPrefix}-team`} required error={err("team")}>
            <TeamPicker
              id={`${idPrefix}-team`}
              value={form.team}
              onChange={(team) => set("team", team)}
              placeholder={t("historyAddTeamPlaceholder")}
              searchPlaceholder={t("historyAddTeamSearchPlaceholder")}
              noResultsLabel={t("historyAddTeamNoResults")}
              invalid={!!errors.team}
            />
          </AdminField>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label={t("historyAddRole")} htmlFor={`${idPrefix}-role`} required error={err("role")}>
            <AdminSelectField
              id={`${idPrefix}-role`}
              searchable={false}
              invalid={!!errors.role}
              value={form.role}
              options={rosterRolesFor(game).map((r) => ({ value: r, label: t(`role.${r}` as "role.player") }))}
              onValueChange={(next) => setForm((prev) => ({ ...prev, role: next as RosterRole, lanes: lanesForRole(next, prev.lanes) }))}
            />
          </AdminField>
          <AdminField label={t("historyInactiveSinceLabel")} htmlFor={`${idPrefix}-inactive`} error={err("inactiveSince")}>
            <DateInput id={`${idPrefix}-inactive`} value={form.inactiveSince} onChange={(v) => set("inactiveSince", v)} aria-invalid={!!errors.inactiveSince} />
          </AdminField>
        </div>

        {gameHasLanes(game) && roleHasLanes(form.role) && (
          <LanePicker
            lanes={form.lanes}
            onChange={(lanes) => set("lanes", lanes)}
            several={roleHasSeveralLanes(form.role)}
            gameLanes={entry?.gameLanes}
            error={errors.lanes}
          />
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label={t("historyAddFromLabel")} htmlFor={`${idPrefix}-from`} required error={err("from")}>
            <DateInput id={`${idPrefix}-from`} value={form.from} onChange={(v) => set("from", v)} aria-invalid={!!errors.from} />
          </AdminField>
          <RosterLeftFields
            idPrefix={idPrefix}
            hasLeft={form.hasLeft}
            until={form.until}
            onChange={(hasLeft, until) => setForm((prev) => ({ ...prev, hasLeft, until }))}
            error={err("until")}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <RosterSourceField
            id={`${idPrefix}-join-source`}
            kind="join"
            value={form.joinSource}
            onChange={(v) => set("joinSource", v)}
            error={errors.joinSource}
          />
          {form.hasLeft && (
            <RosterSourceField
              id={`${idPrefix}-left-source`}
              kind="left"
              value={form.leftSource}
              onChange={(v) => set("leftSource", v)}
              error={errors.leftSource}
            />
          )}
        </div>
      </AdminFormDialog>
      {conflictDialog}
    </>
  );
}
