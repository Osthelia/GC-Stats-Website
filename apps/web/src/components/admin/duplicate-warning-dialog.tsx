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
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";

type Warning = { title: string; description: string; matches: { id: number; name: string }[] };

/** `confirmDuplicates` resolves to true right away without matches, otherwise to the answer of the admin. */
export function useDuplicateWarning() {
  const t = useTranslations("admin.duplicateWarning");
  const [request, setRequest] = useState<(Warning & { resolve: (save: boolean) => void }) | null>(null);

  function confirmDuplicates(warning: Warning): Promise<boolean> {
    if (warning.matches.length === 0) return Promise.resolve(true);
    return new Promise((resolve) => setRequest({ ...warning, resolve }));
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
  return { confirmDuplicates, dialog };
}
