/**
 * GC-Stats - duplicate-warning-dialog
 *
 * Asks before saving a value another entry already has (a short name, a handle). A warning only: the admin can save anyway.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia License v1.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";

type Match = { id: number; name: string };
type Warning = { title: string; description: string };

/**
 * `confirmDuplicates` looks for matches and resolves to true right away without any, otherwise to the answer of the admin.
 * A failed check shows an error and resolves to false.
 * `checking` is true until then: the form has to block its save button, or a second click saves twice.
 */
export function useDuplicateWarning() {
  const t = useTranslations("admin.duplicateWarning");
  const [request, setRequest] = useState<(Warning & { matches: Match[]; resolve: (save: boolean) => void }) | null>(null);
  const [checking, setChecking] = useState(false);

  async function confirmDuplicates({ findMatches, ...warning }: Warning & { findMatches: () => Promise<Match[]> }): Promise<boolean> {
    setChecking(true);
    try {
      const matches = await findMatches();
      if (matches.length === 0) return true;
      return await new Promise<boolean>((resolve) => setRequest({ ...warning, matches, resolve }));
    } catch {
      toast.error(t("checkFailed"));
      return false;
    } finally {
      setChecking(false);
    }
  }

  function answer(save: boolean) {
    request?.resolve(save);
    setRequest(null);
  }

  const dialog = (
    <AdminConfirmDialog
      open={request !== null}
      onOpenChange={(open) => !open && answer(false)}
      title={request?.title ?? ""}
      description={request?.description}
      confirmLabel={t("confirm")}
      cancelLabel={t("cancel")}
      onConfirm={() => answer(true)}
    >
      <ul className="flex flex-col gap-1 text-sm">
        {request?.matches.map((match) => (
          <li key={match.id} className="rounded-xl border border-border/60 bg-muted/40 px-3 py-2">
            {match.name} <span className="text-muted-foreground">#{match.id}</span>
          </li>
        ))}
      </ul>
    </AdminConfirmDialog>
  );
  return { confirmDuplicates, checking, dialog };
}
