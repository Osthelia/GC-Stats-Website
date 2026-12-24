/**
 * GC-Stats - generate-legacy-shape-form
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
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { generateLegacyBracketShape } from "@/actions/admin-legacy-bracket-import";
import type { BracketFormat } from "@/actions/admin-bracket-editor";
import { useGame } from "@/lib/use-game";

const FORMATS: BracketFormat[] = ["single_elimination", "double_elimination", "triple_elimination", "round_robin", "round_robin_double", "gsl_group"];

export function GenerateLegacyShapeForm({ stageId, onGenerated }: { stageId: number; onGenerated: () => void }) {
  const game = useGame();
  const t = useTranslations("admin.tournaments.legacyImport");
  const tEditor = useTranslations("admin.tournaments.editor");
  const [format, setFormat] = useState<BracketFormat>("single_elimination");
  const [bestOf, setBestOf] = useState("1");
  const [grandFinalBestOf, setGrandFinalBestOf] = useState("1");
  const [slotCount, setSlotCount] = useState("2");
  const [isPending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const parsedSlotCount = Math.max(0, Math.trunc(Number(slotCount) || 0));
  const canGenerate = parsedSlotCount >= 2;

  function handleGenerate() {
    setConfirmOpen(false);
    startTransition(async () => {
      const result = await generateLegacyBracketShape(game, {
        stageId,
        format,
        bestOf: Number(bestOf),
        grandFinalBestOf: Number(grandFinalBestOf),
        slotCount: parsedSlotCount,
      });
      if (!result.ok) {
        toast.error(t(`error.${result.error}`));
        return;
      }
      toast.success(t("generateSuccess"));
      onGenerated();
    });
  }

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4">
      <AdminField label={tEditor("templateFormat")} htmlFor="legacy-import-format" className="w-56">
        <AdminSelectField
          id="legacy-import-format"
          searchable={false}
          options={FORMATS.map((f) => ({ value: f, label: tEditor(`format.${f}`) }))}
          value={format}
          onValueChange={(v) => setFormat(v as BracketFormat)}
        />
      </AdminField>

      <AdminField label={tEditor("fieldBestOf")} htmlFor="legacy-import-best-of" className="w-24">
        <Input id="legacy-import-best-of" type="number" min={1} value={bestOf} onChange={(e) => setBestOf(e.target.value)} />
      </AdminField>

      <AdminField label={tEditor("fieldGrandFinalBestOf")} htmlFor="legacy-import-gf-best-of" className="w-24">
        <Input id="legacy-import-gf-best-of" type="number" min={1} value={grandFinalBestOf} onChange={(e) => setGrandFinalBestOf(e.target.value)} />
      </AdminField>

      <AdminField label={tEditor("slotCountLabel")} htmlFor="legacy-import-slot-count" className="w-24">
        <Input id="legacy-import-slot-count" type="number" min={2} value={slotCount} onChange={(e) => setSlotCount(e.target.value)} />
      </AdminField>

      <Button onClick={() => setConfirmOpen(true)} disabled={isPending || !canGenerate}>
        {isPending && <Spinner />}
        {isPending ? t("generating") : t("generateButton")}
      </Button>

      <AdminConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("generateButton")}
        description={t("generateConfirm")}
        confirmLabel={t("generateButton")}
        cancelLabel={tEditor("cancel")}
        onConfirm={handleGenerate}
        destructive
      />
    </div>
  );
}
