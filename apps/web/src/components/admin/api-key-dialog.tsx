/**
 * GC-Stats - api-key-dialog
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
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@osthelia/dashboard-ui/components/dialog";
import { AdminField } from "@/components/admin/admin-field";
import { OwnerPicker } from "@/components/admin/owner-picker";
import { createApiKey, updateApiKeyMeta } from "@/actions/admin-api-keys";
import type { ApiKeyOwner } from "@/lib/partner-api/accounts";
import type { ApiKeyFieldErrors } from "@/lib/partner-api/validation";
import type { AdminApiKeyRow } from "@/lib/admin-api-keys";

type FormState = { clientName: string; rateLimit: string };

function emptyState(): FormState {
  return { clientName: "", rateLimit: "" };
}

function stateFromKey(key: AdminApiKeyRow): FormState {
  return { clientName: key.clientName, rateLimit: key.rateLimit === null ? "" : String(key.rateLimit) };
}

export function ApiKeyDialog({
  apiKey,
  userId,
  open,
  onOpenChange,
  onCreated,
}: {
  apiKey: AdminApiKeyRow | null;
  /** Fixed target user for creation — set when opened from a user's own admin page, which skips the owner picker below. Unused when editing. */
  userId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (plainKey: string) => void;
}) {
  const t = useTranslations("admin.apiKeys");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<ApiKeyFieldErrors>({});
  const [form, setForm] = useState<FormState>(emptyState());
  const [pickedOwner, setPickedOwner] = useState<ApiKeyOwner | null>(null);
  const [ownerError, setOwnerError] = useState(false);

  // Opened with a fixed userId (a user's own admin page) → no owner picker at all.
  const ownerFixed = !apiKey && !!userId;

  useEffect(() => {
    if (open) {
      setForm(apiKey ? stateFromKey(apiKey) : emptyState());
      setFieldErrors({});
      setPickedOwner(null);
      setOwnerError(false);
    }
  }, [open, apiKey]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  function handleSubmit() {
    setFieldErrors({});
    setOwnerError(false);

    if (apiKey) {
      startTransition(async () => {
        const result = await updateApiKeyMeta(apiKey.id, form);
        if (!result.ok) {
          // The owner can delete the key while this dialog is open.
          if (result.error) {
            toast.error(t(`error.${result.error}`));
            onOpenChange(false);
            router.refresh();
            return;
          }
          setFieldErrors(result.fieldErrors);
          return;
        }
        onOpenChange(false);
        router.refresh();
        toast.success(t("updateSuccess"));
      });
      return;
    }

    const owner: ApiKeyOwner | null = ownerFixed && userId ? { type: "user", userId } : pickedOwner;
    if (!owner) {
      setOwnerError(true);
      return;
    }

    startTransition(async () => {
      const result = await createApiKey(owner, form);
      if (!result.ok) {
        if (result.error) {
          toast.error(t(`error.${result.error}`));
          return;
        }
        setFieldErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      onCreated?.(result.plainKey);
    });
  }

  const err = (field: keyof ApiKeyFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{apiKey ? t("editTitle") : t("createTitle")}</DialogTitle>
          <DialogDescription>{apiKey ? t("editDescription") : t("createDescription")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-2">
          {!apiKey && !ownerFixed && <OwnerPicker onChange={setPickedOwner} invalid={ownerError} />}
          <AdminField label={t("fieldClientName")} htmlFor="ak-client-name" required error={err("clientName")}>
            <Input id="ak-client-name" value={form.clientName} onChange={(e) => set("clientName", e.target.value)} aria-invalid={!!fieldErrors.clientName} />
          </AdminField>
          <AdminField label={t("fieldRateLimit")} htmlFor="ak-rate-limit" error={err("rateLimit")} hint={t("fieldRateLimitHint")}>
            <Input
              id="ak-rate-limit"
              type="number"
              min="1"
              value={form.rateLimit}
              onChange={(e) => set("rateLimit", e.target.value)}
              aria-invalid={!!fieldErrors.rateLimit}
            />
          </AdminField>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("cancel")}
          </Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending ? t("saving") : t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
