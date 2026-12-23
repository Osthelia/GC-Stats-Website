/**
 * GC-Stats - webhook-key-select
 *
 * Partner key picker of the dashboard webhooks pages.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { AdminSelectField } from "@/components/admin/admin-select-field";

export function WebhookKeySelect({
  keys,
  selectedId,
  basePath,
  label,
}: {
  keys: { id: number; clientName: string }[];
  selectedId: number;
  basePath: string;
  label: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <div className="flex items-center gap-2">
      {isPending && <Spinner />}
      <AdminSelectField
        options={keys.map((k) => ({ value: String(k.id), label: k.clientName }))}
        value={String(selectedId)}
        onValueChange={(v) => v && startTransition(() => router.push(`${basePath}?key=${v}`))}
        disabled={isPending}
        aria-label={label}
        className="w-56"
      />
    </div>
  );
}
