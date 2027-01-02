/**
 * GC-Stats - team-roster-member-dialog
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
import { PersonPicker } from "@/components/admin/person-picker";
import { RosterLeftFields } from "@/components/admin/roster-left-fields";
import { RosterSourceField } from "@/components/admin/roster-source-field";
import { useRosterConflicts } from "@/components/admin/roster-conflict-dialog";
import { addTeamRosterMember, updateRosterMemberEntry, type AddRosterMemberFieldErrors, type RosterEntryFieldErrors } from "@/actions/admin-teams";
import { type ROSTER_ROLES, lanesForRole, rosterRolesFor, roleHasLanes, roleHasSeveralLanes } from "@/lib/roster-roles";
import { gameHasLanes } from "@gc-stats/db/game";
import type { LeagueRole } from "@gc-stats/lol-stats-engine";
import type { AdminTeamRosterMember } from "@/lib/admin-teams";
import { useGame } from "@/lib/use-game";
import { DateInput } from "@osthelia/dashboard-ui/components/date-input";

type RosterRole = (typeof ROSTER_ROLES)[number];
type Person = { id: number; handle: string; countryCode?: string | null; secondaryCountryCode?: string | null };
type FormState = {
  person: Person | null;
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
  return { person: null, role: "player", from: today(), until: "", hasLeft: false, inactiveSince: "", joinSource: "", leftSource: "", lanes: [] };
}

function stateFromMember(member: AdminTeamRosterMember): FormState {
  return {
    person: { id: member.personId, handle: member.handle, countryCode: member.countryCode, secondaryCountryCode: member.secondaryCountryCode },
    role: member.role as RosterRole,
    from: member.since ?? today(),
    until: member.until ?? "",
    hasLeft: member.hasLeft,
    inactiveSince: member.inactiveSince ?? "",
    joinSource: member.joinSource ?? "",
    leftSource: member.leftSource ?? "",
    lanes: member.lanes,
  };
}

/** Adds a roster entry (no `member`) or edits one, from the roster table. */
export function TeamRosterMemberDialog({
  teamId,
  member,
  open,
  onOpenChange,
}: {
  teamId: number;
  member: AdminTeamRosterMember | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.teams.edit");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<FormState>(emptyState());
  const [errors, setErrors] = useState<AddRosterMemberFieldErrors & RosterEntryFieldErrors>({});
  const { resolveConflicts, dialog: conflictDialog } = useRosterConflicts();

  useEffect(() => {
    if (open) {
      setForm(member ? stateFromMember(member) : emptyState());
      setErrors({});
    }
  }, [open, member]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const err = (field: keyof (AddRosterMemberFieldErrors & RosterEntryFieldErrors)) =>
    errors[field] ? t(`error.${errors[field]}` as "error.invalid") : undefined;
  const idPrefix = member ? `roster-edit-${member.membershipId}` : "roster-add";

  async function handleSubmit() {
    setErrors({});
    const personId = member?.personId ?? form.person?.id ?? null;
    const handle = member?.handle ?? form.person?.handle ?? "";
    // A member still in the team asks what to do with the entries it keeps open in other teams.
    const closeIds = personId !== null && !form.hasLeft ? await resolveConflicts(personId, handle, teamId, member?.membershipId) : [];
    if (!closeIds) return;

    startTransition(async () => {
      const result = member
        ? await updateRosterMemberEntry(
            game,
            member.membershipId,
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
        : await addTeamRosterMember(
            game,
            teamId,
            personId,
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
      router.refresh();
      toast.success(member ? t("rosterEditSuccess") : t("rosterAddSuccess"));
    });
  }

  return (
    <>
      <AdminFormDialog
        open={open}
        onOpenChange={onOpenChange}
        size="lg"
        title={member ? t("rosterEditTitle", { handle: member.handle }) : t("rosterAddTitle")}
        description={member ? t("rosterEditDescription") : t("rosterAddDescription")}
        submitLabel={member ? t("save") : t("rosterAddSubmit")}
        cancelLabel={t("cancel")}
        onSubmit={handleSubmit}
        pending={isPending}
      >
        {member ? (
          <div className="flex items-center gap-2 rounded-xl bg-muted/40 px-3 py-2 text-sm font-medium">
            <CountryFlag code={member.countryCode} secondaryCode={member.secondaryCountryCode} className="size-3.5 shrink-0" />
            {member.handle}
          </div>
        ) : (
          <AdminField label={t("rosterAddPersonLabel")} htmlFor={`${idPrefix}-person`} required error={err("person")}>
            <PersonPicker
              id={`${idPrefix}-person`}
              value={form.person}
              onChange={(person) => set("person", person)}
              placeholder={t("rosterAddPersonPlaceholder")}
              searchPlaceholder={t("rosterAddPersonSearchPlaceholder")}
              noResultsLabel={t("rosterAddPersonNoResults")}
              invalid={!!errors.person}
            />
          </AdminField>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label={t("rosterAddRole")} htmlFor={`${idPrefix}-role`} required error={err("role")}>
            <AdminSelectField
              id={`${idPrefix}-role`}
              searchable={false}
              invalid={!!errors.role}
              value={form.role}
              options={rosterRolesFor(game).map((r) => ({ value: r, label: t(`role.${r}` as "role.player") }))}
              onValueChange={(next) => setForm((prev) => ({ ...prev, role: next as RosterRole, lanes: lanesForRole(next, prev.lanes) }))}
            />
          </AdminField>
          <AdminField label={t("rosterInactiveSinceLabel")} htmlFor={`${idPrefix}-inactive`} error={err("inactiveSince")}>
            <DateInput id={`${idPrefix}-inactive`} value={form.inactiveSince} onChange={(v) => set("inactiveSince", v)} aria-invalid={!!errors.inactiveSince} />
          </AdminField>
        </div>

        {gameHasLanes(game) && roleHasLanes(form.role) && (
          <LanePicker
            lanes={form.lanes}
            onChange={(lanes) => set("lanes", lanes)}
            several={roleHasSeveralLanes(form.role)}
            gameLanes={member?.gameLanes}
            error={errors.lanes}
          />
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label={t("rosterAddFromLabel")} htmlFor={`${idPrefix}-from`} required error={err("from")}>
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
