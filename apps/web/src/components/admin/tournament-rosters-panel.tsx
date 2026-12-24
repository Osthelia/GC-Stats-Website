/**
 * GC-Stats - tournament-rosters-panel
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
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";
import { AdminField } from "@/components/admin/admin-field";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { RosterBlockEditor } from "@/components/admin/roster-block-editor";
import { blockInput, blockOfEntrant, blocksOfAnalysis, type DraftBlock } from "@/components/admin/roster-draft";
import { analyseRosterText, saveTournamentRosters } from "@/actions/admin-tournament-rosters";
import { ROSTER_TEXT_MODES, type RosterTextMode } from "@/lib/tournament-roster/parse";
import { MAX_ROSTER_TEXT_LENGTH } from "@/lib/tournament-roster/types";
import type { RosterEntrant } from "@/lib/tournament-roster/admin-data";
import { useGame } from "@/lib/use-game";

const NO_ENTRANT = "none";

export function TournamentRostersPanel({
  tournamentId,
  entrants,
  canCreatePeople,
}: {
  tournamentId: number;
  entrants: RosterEntrant[];
  canCreatePeople: boolean;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.rosters");
  const router = useRouter();
  const [text, setText] = useState("");
  const [mode, setMode] = useState<RosterTextMode>("single");
  const [target, setTarget] = useState(NO_ENTRANT);
  const [textError, setTextError] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<DraftBlock[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [ignored, setIgnored] = useState<string[]>([]);
  const [warning, setWarning] = useState<string | null>(null);
  const [analysing, startAnalysis] = useTransition();
  const [saving, startSave] = useTransition();

  const modeOptions = ROSTER_TEXT_MODES.map((value) => ({ value, label: t(`mode.${value}`) }));
  const targetOptions = [
    { value: NO_ENTRANT, label: t("targetNone") },
    ...entrants.map((entrant) => ({ value: String(entrant.id), label: entrant.displayName })),
  ];

  function open(next: DraftBlock[]) {
    setBlocks(next);
    setErrors({});
  }

  function analyse() {
    setTextError(null);
    const entrant = mode === "single" ? (entrants.find((row) => String(row.id) === target) ?? null) : null;
    startAnalysis(async () => {
      try {
        const result = await analyseRosterText(game, tournamentId, { text, mode, entrantId: entrant?.id ?? null });
        if (!result.ok) {
          setTextError(t(`error.${result.error}`));
          return;
        }
        open(blocksOfAnalysis(result.teams, entrant, mode === "teams", canCreatePeople));
        setIgnored(result.ignored);
        setWarning(result.warning);
      } catch {
        toast.error(t("error.unexpected"));
      }
    });
  }

  function save() {
    const sent = blocks.map(blockInput);
    startSave(async () => {
      try {
        const result = await saveTournamentRosters(
          game,
          tournamentId,
          sent.map((block) => block.input),
        );
        if (!result.ok) {
          // The server numbers the members it received, the screen also shows the excluded ones.
          const mapped = Object.entries(result.errors).map(([path, code]) => [
            path.replace(/^block\.(\d+)\.member\.(\d+)/, (_, block, member) => `block.${block}.member.${sent[Number(block)]!.indexes[Number(member)]}`),
            code,
          ]);
          setErrors(Object.fromEntries(mapped));
          toast.error(t(result.errors.form ? `error.${result.errors.form}` : "error.checkFields"));
          return;
        }
        open([]);
        setIgnored([]);
        setWarning(null);
        setText("");
        router.refresh();
        toast.success(t("saved", { teams: result.teams, players: result.players }));
      } catch {
        toast.error(t("error.unexpected"));
      }
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {blocks.length === 0 ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <AdminSectionCard title={t("importHeading")} className="min-w-0 lg:col-span-7">
            <div className="flex flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <AdminField label={t("modeLabel")} htmlFor="roster-mode" required>
                  <AdminSelectField
                    id="roster-mode"
                    searchable={false}
                    options={modeOptions}
                    value={mode}
                    onValueChange={(value) => setMode(value as RosterTextMode)}
                  />
                </AdminField>
                {mode === "single" && (
                  <AdminField label={t("targetLabel")} htmlFor="roster-target" required hint={t("targetHint")}>
                    <AdminSelectField id="roster-target" options={targetOptions} value={target} onValueChange={setTarget} />
                  </AdminField>
                )}
              </div>
              <AdminField label={t("textLabel")} htmlFor="roster-text" required hint={t(`textHint.${mode}`)} error={textError}>
                <Textarea
                  id="roster-text"
                  value={text}
                  maxLength={MAX_ROSTER_TEXT_LENGTH}
                  className="min-h-64"
                  aria-invalid={!!textError}
                  onChange={(e) => setText(e.target.value)}
                />
              </AdminField>
              <Button className="self-start" onClick={analyse} disabled={analysing}>
                {analysing && <Spinner />}
                {t(analysing ? "analysing" : "analyse")}
              </Button>
            </div>
          </AdminSectionCard>

          <AdminSectionCard title={t("entrantsHeading")} flush className="min-w-0 self-start lg:col-span-5">
            <div className="border-t">
              {entrants.length === 0 && <p className="px-6 py-6 text-center text-sm text-muted-foreground">{t("noEntrants")}</p>}
              <ul className="divide-y">
                {entrants.map((entrant) => (
                  <li key={entrant.id} className="flex items-center justify-between gap-2 px-6 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{entrant.displayName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {entrant.members.length ? entrant.members.map((member) => member.handle).join(", ") : t("noRoster")}
                      </p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => open([blockOfEntrant(entrant)])}>
                      {t("edit")}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          </AdminSectionCard>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t("reviewHeading")}</h2>
          {warning && <p className="text-sm text-warning">{t("relayWarning")}</p>}
          {ignored.length > 0 && (
            <div className="text-xs text-muted-foreground">
              <p className="font-medium">{t("ignoredLines", { count: ignored.length })}</p>
              <ul>
                {ignored.map((line, i) => (
                  <li key={i} className="break-words">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {blocks.map((block, index) => (
              <RosterBlockEditor
                key={block.key}
                block={block}
                index={index}
                entrants={entrants}
                errors={errors}
                canCreatePeople={canCreatePeople}
                onChange={(next) => {
                  // The member errors are keyed by position, a removal would move them to other rows.
                  if ((next.members?.length ?? 0) < (block.members?.length ?? 0)) {
                    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([path]) => !path.startsWith(`block.${index}.member.`))));
                  }
                  setBlocks((current) => current.map((other) => (other.key === next.key ? next : other)));
                }}
                onRemove={() => {
                  setBlocks((current) => current.filter((other) => other.key !== block.key));
                  // The errors are keyed by position.
                  setErrors({});
                }}
              />
            ))}
          </div>
          <div className="flex gap-2">
            <Button onClick={save} disabled={saving}>
              {saving && <Spinner />}
              {t(saving ? "saving" : "save")}
            </Button>
            <Button variant="outline" onClick={() => open([])} disabled={saving}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
