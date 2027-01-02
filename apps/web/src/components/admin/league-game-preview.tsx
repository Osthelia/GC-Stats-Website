/**
 * GC-Stats - league-game-preview
 *
 * The second step of a Leaguepedia game: the teams, winner, players and champions, the role of each player
 * (inferred from the positions, changeable by the admin), the entrant for blue and red, and a link to a
 * person for every Riot account that is not linked yet (suggested from the team on its side, or searched, or
 * created). Linking a person who has another account says so. Nothing is stored until Save.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia License v1.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { DialogFooter } from "@osthelia/dashboard-ui/components/dialog";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminField } from "@/components/admin/admin-field";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { PersonPicker } from "@/components/admin/person-picker";
import {
  commitGameForMatch,
  getLolPersonAccounts,
  type GameRef,
  type GamePreview,
  type PersonAccountSummary,
  type PersonRef,
  type PlayerMapping,
  type PreviewPlayer,
} from "@/actions/admin-leaguepedia";
import { LINEUP_HANDLE_MAX_LENGTH } from "@/lib/league-lineup-rules";
import { LolSideBadge } from "@/components/admin/lol-side-badge";
import { useRiotErrorText } from "@/components/admin/use-riot-error-text";
import { isRelayProblemKind, retryAfterOf } from "@/lib/riot-errors";
import { isPlaceholderPuuid, type LeagueSide } from "@gc-stats/lol-stats-engine";

type PersonChoice = { id: number; handle: string };
type Mapping = { mode: "existing" | "create"; person: PersonChoice | null; handle: string };

const NO_ROLE = "none";
const ROLE_OPTIONS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;

export function GameImportPreview({
  tournamentId,
  matchId,
  gameId,
  game,
  order,
  preview,
  onBack,
  onSaved,
}: {
  tournamentId: number;
  matchId: number;
  /** The game being edited, null when creating one. */
  gameId: number | null;
  /** Where the game comes from, as the admin picked it. Saved with the game. */
  game: GameRef;
  order: number;
  preview: GamePreview;
  onBack: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("admin.tournaments.matches.games");
  const riotText = useRiotErrorText();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [sides, setSides] = useState<Partial<Record<LeagueSide, number>>>({ blue: preview.suggestedSides?.blue, red: preview.suggestedSides?.red });
  const [roles, setRoles] = useState<Record<string, string | null>>(() => Object.fromEntries(preview.players.map((p) => [p.puuid, p.role])));
  const unlinked = preview.players.filter((p) => p.person === null);
  // The accounts of the people picked for an unlinked account, for the note that a second account is added.
  const [accountsOf, setAccountsOf] = useState<Record<number, PersonAccountSummary[]>>({});
  const [mappings, setMappings] = useState<Record<string, Mapping>>(() =>
    Object.fromEntries(unlinked.map((p) => [p.puuid, { mode: "existing", person: null, handle: p.riotId.split("#")[0] ?? "" } satisfies Mapping])),
  );

  const entrantName = (id: number | undefined) => preview.entrants.find((e) => e.id === id)?.name ?? "";
  const entrantOptions = preview.entrants.map((e) => ({ value: String(e.id), label: e.name }));
  const sidesChosen = sides.blue !== undefined && sides.red !== undefined && sides.blue !== sides.red;
  const mappingsResolved = unlinked.every((p) => {
    const m = mappings[p.puuid];
    return m !== undefined && (m.mode === "existing" ? m.person !== null : m.handle.trim() !== "");
  });
  const canSave = sidesChosen && mappingsResolved && !isPending;
  const winnerName = preview.winner && sides[preview.winner] !== undefined ? entrantName(sides[preview.winner]) : null;
  const winnerText = preview.winner
    ? t("gameImport.winnerLabel", { name: winnerName || t(preview.winner === "blue" ? "gameImport.sideBlue" : "gameImport.sideRed") })
    : t("gameImport.noWinner");

  // A game has one entrant on each side, so choosing one side settles the other.
  function chooseSide(side: LeagueSide, entrantId: number) {
    const other = preview.entrants.find((e) => e.id !== entrantId)?.id;
    setSides(side === "blue" ? { blue: entrantId, red: other } : { blue: other, red: entrantId });
  }

  function setMapping(puuid: string, next: Partial<Mapping>) {
    setMappings((prev) => ({ ...prev, [puuid]: { ...prev[puuid]!, ...next } }));
    const personId = next.person?.id;
    if (personId === undefined || accountsOf[personId] !== undefined) return;
    void getLolPersonAccounts(personId).then((accounts) => setAccountsOf((prev) => ({ ...prev, [personId]: accounts })));
  }

  function handleSave() {
    startTransition(async () => {
      const mappingList: PlayerMapping[] = unlinked.map((p) => {
        const m = mappings[p.puuid]!;
        return m.mode === "existing"
          ? { puuid: p.puuid, personId: m.person!.id, createHandle: null }
          : { puuid: p.puuid, personId: null, createHandle: m.handle.trim() };
      });
      // Only the roles the admin changed from the lobby roles are kept; the others keep following the lobby.
      const roleOverrides = Object.fromEntries(
        preview.players.filter((p) => (roles[p.puuid] ?? null) !== p.assignedRole).map((p) => [p.puuid, roles[p.puuid] ?? null]),
      );
      const result = await commitGameForMatch(tournamentId, matchId, {
        mode: preview.mode,
        gameId,
        game,
        order,
        entrantIdBySide: { blue: sides.blue!, red: sides.red! },
        mappings: mappingList,
        roleOverrides,
      });
      if (!result.ok) {
        const count = result.error.kind === "missingPlayers" ? result.error.count : 0;
        const ids = result.error.kind === "unknownChampions" ? result.error.ids.join(", ") : "";
        const description =
          result.error.kind === "storeFailed" ? result.error.message : result.error.kind === "invalidUpload" ? result.error.errors.join("; ") : undefined;
        toast.error(
          isRelayProblemKind(result.error.kind)
            ? riotText(result.error.kind, undefined, retryAfterOf(result.error))
            : t(`gameImport.error.${result.error.kind}`, { count, order, ids, max: result.error.kind === "handleTooLong" ? result.error.max : 0 }),
          { description },
        );
        return;
      }
      onSaved();
      router.refresh();
      toast.success(t(game.source === "riot" ? "gameImport.riotSuccess" : "gameImport.success"));
    });
  }

  return (
    // Scrolls inside the dialog, up to its edges, while the title above and the buttons below stay in view.
    <div className="-mx-7 flex min-h-0 flex-col gap-4 overflow-y-auto px-7 pt-2">
      <div className="flex flex-col gap-1 text-sm">
        <div className="font-semibold">{t("gameLabel", { order })}</div>
        <div className="text-muted-foreground">{winnerText}</div>
        <div className="text-muted-foreground">{t("gameImport.lengthLabel", { minutes: Math.round(preview.durationSeconds / 60) })}</div>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          {t("gameImport.sidesTitle")}
          {preview.suggestionFrom && (
            <AdminInfoHint>{t(preview.suggestionFrom === "players" ? "gameImport.suggestedPlayers" : "gameImport.suggestedNames")}</AdminInfoHint>
          )}
        </div>
        {(["blue", "red"] as const).map((side) => (
          <AdminField key={side} label={t(side === "blue" ? "gameImport.blueSide" : "gameImport.redSide")} htmlFor={`side-${side}`}>
            <AdminSelectField
              id={`side-${side}`}
              options={entrantOptions}
              value={sides[side] !== undefined ? String(sides[side]) : ""}
              onValueChange={(v) => chooseSide(side, Number(v))}
              labels={{ placeholder: t("gameImport.chooseEntrant") }}
            />
          </AdminField>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          {t("gameImport.playersTitle")}
          {unlinked.length > 0 && <AdminInfoHint>{t("gameImport.unresolvedHint")}</AdminInfoHint>}
        </div>
        {preview.players.map((p) => (
          <PlayerRow
            key={p.puuid}
            player={p}
            role={roles[p.puuid] ?? null}
            onRoleChange={(role) => setRoles((prev) => ({ ...prev, [p.puuid]: role }))}
            mapping={mappings[p.puuid]}
            onChange={(next) => setMapping(p.puuid, next)}
            suggestions={sides[p.side] !== undefined ? (p.suggestions[sides[p.side]!] ?? []) : []}
            existingAccounts={mappings[p.puuid]?.person ? accountsOf[mappings[p.puuid]!.person!.id] : undefined}
            game={{ platform: preview.platform, realm: preview.realm }}
            sideLabel={t(p.side === "blue" ? "gameImport.sideBlue" : "gameImport.sideRed")}
          />
        ))}
      </div>

      <DialogFooter className="sticky bottom-0 z-10 -mx-7 border-t bg-card px-7 pt-4">
        <Button variant="outline" onClick={onBack} disabled={isPending}>
          {t("gameImport.back")}
        </Button>
        <Button onClick={handleSave} disabled={!canSave}>
          {isPending && <Spinner />}
          {isPending ? t("saving") : t("gameImport.saveGame")}
        </Button>
      </DialogFooter>
    </div>
  );
}

function PlayerRow({
  player,
  role,
  onRoleChange,
  mapping,
  onChange,
  suggestions,
  existingAccounts,
  game,
  sideLabel,
}: {
  player: PreviewPlayer;
  role: string | null;
  onRoleChange: (role: string | null) => void;
  mapping: Mapping | undefined;
  onChange: (next: Partial<Mapping>) => void;
  suggestions: PersonRef[];
  existingAccounts: PersonAccountSummary[] | undefined;
  game: { platform: string; realm: "live" | "tournament" };
  sideLabel: string;
}) {
  const t = useTranslations("admin.tournaments.matches.games");
  const kda = `${player.kills} / ${player.deaths} / ${player.assists}`;
  const realmLabel = (realm: "live" | "tournament") => t(realm === "live" ? "gameImport.realmLive" : "gameImport.realmTournament");
  const roleOptions = [{ value: NO_ROLE, label: t("gameImport.roleNone") }, ...ROLE_OPTIONS.map((r) => ({ value: r as string, label: r as string }))];

  return (
    <div className="grid grid-cols-1 gap-2 rounded-xl border p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0 text-sm">
        <div className="flex items-center gap-2">
          <LolSideBadge side={player.side} label={sideLabel} />
          <span className="truncate font-medium">{player.riotId}</span>
        </div>
        <div className="text-xs text-muted-foreground">
          {player.championName} · {kda}
        </div>
        <div className="mt-1 flex items-center gap-2">
          <AdminSelectField
            aria-label={t("gameImport.roleLabel")}
            className="w-36"
            searchable={false}
            options={roleOptions}
            value={role ?? NO_ROLE}
            onValueChange={(v) => onRoleChange(v === NO_ROLE ? null : v)}
          />
          {player.positionRole !== null && player.positionRole !== player.assignedRole && (
            <span className="text-xs text-warning">{t("gameImport.positionRole", { role: player.positionRole })}</span>
          )}
        </div>
      </div>

      <div className="min-w-0">
        {player.person ? (
          <div className="text-sm">{player.person.handle}</div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex gap-1">
              <Button size="sm" variant={mapping?.mode === "existing" ? "default" : "outline"} onClick={() => onChange({ mode: "existing" })}>
                {t("gameImport.linkExisting")}
              </Button>
              <Button size="sm" variant={mapping?.mode === "create" ? "default" : "outline"} onClick={() => onChange({ mode: "create" })}>
                {t("gameImport.createNew")}
              </Button>
            </div>
            {mapping?.mode === "existing" && suggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-xs text-muted-foreground">{t("gameImport.suggestedPeople")}</span>
                {suggestions.map((person) => (
                  <Button key={person.id} size="xs" variant={mapping.person?.id === person.id ? "default" : "outline"} onClick={() => onChange({ person })}>
                    {person.handle}
                  </Button>
                ))}
              </div>
            )}
            {mapping?.mode === "existing" ? (
              <PersonPicker
                value={mapping.person}
                onChange={(person) => onChange({ person: person ? { id: person.id, handle: person.handle } : null })}
                placeholder={t("gameImport.notLinked")}
                searchPlaceholder={t("gameImport.linkExisting")}
                noResultsLabel={t("gameImport.noResults")}
              />
            ) : (
              <Input
                maxLength={LINEUP_HANDLE_MAX_LENGTH}
                value={mapping?.handle ?? ""}
                onChange={(e) => onChange({ handle: e.target.value })}
                placeholder={t("gameImport.newHandle")}
              />
            )}
            {/* A placeholder id is not saved as an account, so there is nothing to note. */}
            {!isPlaceholderPuuid(player.puuid) &&
              mapping?.mode === "existing" &&
              mapping.person &&
              existingAccounts !== undefined &&
              existingAccounts.length > 0 && (
                <p className="text-xs text-warning">
                  {t("gameImport.accountNote", {
                    realm: realmLabel(game.realm),
                    platform: game.platform,
                    handle: mapping.person.handle,
                    existing: existingAccounts.map((account) => `${realmLabel(account.realm)}${account.platform ? ` ${account.platform}` : ""}`).join(", "),
                  })}
                </p>
              )}
          </div>
        )}
      </div>
    </div>
  );
}
