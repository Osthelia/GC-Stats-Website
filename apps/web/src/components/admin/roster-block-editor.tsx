/**
 * GC-Stats - roster-block-editor
 *
 * The roster of one team, for the manual edit and the review of an import.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Card } from "@osthelia/dashboard-ui/components/card";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Switch } from "@osthelia/dashboard-ui/components/switch";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { PersonPicker } from "@/components/admin/person-picker";
import { TeamPicker } from "@/components/admin/team-picker";
import { RequiredMark } from "@/components/admin/required-mark";
import { emptyMember, type DraftBlock, type DraftMember } from "@/components/admin/roster-draft";
import { entrantRolesFor, type EntrantRole } from "@/lib/roster-roles";
import { useGame } from "@/lib/use-game";
import type { RosterEntrant } from "@/lib/tournament-roster/admin-data";

export function RosterBlockEditor({
  block,
  index,
  entrants,
  errors,
  canCreatePeople,
  onChange,
  onRemove,
}: {
  block: DraftBlock;
  /** Position in the saved list, the errors are keyed by it. */
  index: number;
  entrants: RosterEntrant[];
  errors: Record<string, string>;
  canCreatePeople: boolean;
  onChange: (block: DraftBlock) => void;
  onRemove: () => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.rosters");
  const roles = entrantRolesFor(game);
  const roleOptions = roles.map((role) => ({ value: role, label: t(`role.${role}`) }));
  const prefix = `block.${index}`;
  // The entrant the block will be saved on, which may already hold a roster.
  const target = entrants.find((entrant) =>
    block.entrantId !== null ? entrant.id === block.entrantId : !block.createTeam && block.team !== null && entrant.team?.id === block.team.id,
  );
  const replaced = block.imported && block.members?.some((member) => member.include) ? (target?.members.length ?? 0) : 0;

  function error(path: string) {
    const code = errors[path];
    return code ? (
      <p role="alert" className="text-xs text-destructive">
        {t(`error.${code}` as "error.invalid")}
      </p>
    ) : null;
  }

  function setMember(key: string, patch: Partial<DraftMember>) {
    onChange({ ...block, members: block.members?.map((member) => (member.key === key ? { ...member, ...patch } : member)) ?? null });
  }

  return (
    <Card className="gap-3 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {block.entrantId !== null ? (
            <h3 className="font-semibold">{block.entrantName}</h3>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-medium">
                  {t("team")}
                  <RequiredMark />
                </span>
                {block.sourceName && <Badge variant="outline">{t("readAs", { name: block.sourceName })}</Badge>}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="w-full max-w-72">
                  {block.createTeam ? (
                    <Input
                      aria-label={t("newTeamName")}
                      value={block.newTeamName}
                      maxLength={255}
                      onChange={(e) => onChange({ ...block, newTeamName: e.target.value })}
                    />
                  ) : (
                    <TeamPicker
                      value={block.team}
                      onChange={(team) => onChange({ ...block, team })}
                      placeholder={t("teamPlaceholder")}
                      searchPlaceholder={t("search")}
                      noResultsLabel={t("noTeam")}
                    />
                  )}
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Switch checked={block.createTeam} onCheckedChange={(createTeam) => onChange({ ...block, createTeam })} />
                  {t("createTeam")}
                </label>
              </div>
            </>
          )}
          {block.ambiguousTeam && !block.createTeam && !block.team && <p className="text-xs text-warning">{t("ambiguousTeam")}</p>}
          {error(`${prefix}.team`)}
          {error(prefix)}
        </div>
        <Button variant="ghost" size="sm" onClick={onRemove}>
          {t("discard")}
        </Button>
      </div>

      {replaced > 0 && <p className="text-xs text-warning">{t("replaces", { count: replaced })}</p>}

      {block.members === null ? (
        <p className="text-sm text-muted-foreground">{t("teamOnly")}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {block.members.map((member, j) => {
              const path = `${prefix}.member.${j}`;
              const source = [member.riotId, member.twitter ? `@${member.twitter}` : null, member.name].filter(Boolean).join(" · ");
              const match = member.mode === "existing" ? member.candidates.find((candidate) => candidate.id === member.person?.id) : undefined;
              return (
                <li key={member.key} className={`flex flex-col gap-1.5 rounded-xl bg-muted/30 p-3 ${member.include ? "" : "opacity-50"}`}>
                  {(source || match) && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="break-all">{source}</span>
                      {match && <Badge variant="outline">{t(`via.${match.via}`)}</Badge>}
                      {member.mode === "new" && <Badge variant="outline">{t("newPerson")}</Badge>}
                      {member.mode === "existing" && !member.person && <Badge variant="outline">{t("toPick")}</Badge>}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Checkbox
                      aria-label={t("include")}
                      checked={member.include}
                      onCheckedChange={(include) => setMember(member.key, { include: include === true })}
                    />
                    <div className="min-w-40 flex-1">
                      {member.mode === "new" ? (
                        <Input
                          aria-label={t("handle")}
                          placeholder={t("handle")}
                          value={member.newHandle}
                          maxLength={255}
                          onChange={(e) => setMember(member.key, { newHandle: e.target.value })}
                        />
                      ) : (
                        <PersonPicker
                          value={member.person}
                          onChange={(person) => setMember(member.key, { person })}
                          placeholder={t("playerPlaceholder")}
                          searchPlaceholder={t("search")}
                          noResultsLabel={t("noPlayer")}
                        />
                      )}
                    </div>
                    <AdminSelectField
                      aria-label={t("roleLabel")}
                      className="w-44"
                      searchable={false}
                      options={roleOptions}
                      value={member.role}
                      onValueChange={(role) => setMember(member.key, { role: role as EntrantRole })}
                    />
                    {canCreatePeople && (
                      <Button variant="outline" size="sm" onClick={() => setMember(member.key, { mode: member.mode === "new" ? "existing" : "new" })}>
                        {t(member.mode === "new" ? "pickExisting" : "createPerson")}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="text-destructive hover:text-destructive"
                      aria-label={t("removeMember")}
                      onClick={() => onChange({ ...block, members: block.members!.filter((other) => other.key !== member.key) })}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  {member.mode === "existing" && !member.person && member.candidates.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {member.candidates.map((candidate) => (
                        <Button key={candidate.id} variant="outline" size="sm" onClick={() => setMember(member.key, { person: candidate })}>
                          {candidate.handle} #{candidate.id}
                        </Button>
                      ))}
                    </div>
                  )}
                  {error(`${path}.person`)}
                  {error(`${path}.handle`)}
                  {error(`${path}.twitter`)}
                  {error(`${path}.role`)}
                </li>
              );
            })}
          </ul>
          <Button variant="outline" size="sm" className="self-start" onClick={() => onChange({ ...block, members: [...(block.members ?? []), emptyMember()] })}>
            <Plus />
            {t("addMember")}
          </Button>
        </>
      )}
    </Card>
  );
}
