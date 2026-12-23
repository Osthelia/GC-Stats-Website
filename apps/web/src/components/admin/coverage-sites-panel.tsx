/**
 * GC-Stats - coverage-sites-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Switch } from "@osthelia/dashboard-ui/components/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import { addCoverageSite, deleteCoverageSite, setCoverageSiteEnabled } from "@/actions/admin-open-coverage";
import { useRouter } from "@/i18n/navigation";

type Site = { id: number; origin: string; name: string; dataLicenseName: string; dataLicenseUrl: string; enabled: boolean };

/** Tournament sites GC Stats may follow tournaments of. */
export function CoverageSitesPanel({ sites, canManage }: { sites: Site[]; canManage: boolean }) {
  const t = useTranslations("admin.coverage");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);
  const [origin, setOrigin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Site | null>(null);

  function add() {
    startTransition(async () => {
      const result = await addCoverageSite({ origin });
      if (!result.ok) {
        setError(result.fieldErrors.origin ? t(`error.${result.fieldErrors.origin}`) : null);
        return;
      }
      toast.success(t("sites.added"));
      setAdding(false);
      setOrigin("");
      router.refresh();
    });
  }

  function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>, message: string) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) toast.error(t(`error.${result.error}`));
      else toast.success(message);
      setRemoving(null);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold tracking-tight">{t("sites.title")}</h2>
      <AdminTableCard
        actions={
          canManage ? (
            <Button
              onClick={() => {
                setError(null);
                setAdding(true);
              }}
            >
              <Plus />
              {t("sites.add")}
            </Button>
          ) : undefined
        }
      >
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead>{t("sites.name")}</TableHead>
              <TableHead>{t("sites.origin")}</TableHead>
              <TableHead>{t("sites.license")}</TableHead>
              <TableHead>{t("sites.enabled")}</TableHead>
              <TableHead className="text-right">{t("sites.remove")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sites.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  {t("sites.empty")}
                </TableCell>
              </TableRow>
            )}
            {sites.map((site) => (
              <TableRow key={site.id}>
                <TableCell className="font-medium">{site.name}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{site.origin}</TableCell>
                <TableCell className="text-sm">
                  <a
                    href={/^https?:\/\//i.test(site.dataLicenseUrl) ? site.dataLicenseUrl : undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline-offset-4 hover:underline focus-visible:underline active:opacity-70"
                  >
                    {site.dataLicenseName}
                  </a>
                </TableCell>
                <TableCell>
                  <Switch
                    checked={site.enabled}
                    disabled={!canManage || isPending}
                    aria-label={t("sites.enabled")}
                    onCheckedChange={(enabled) =>
                      run(() => setCoverageSiteEnabled(site.id, enabled), t(enabled ? "sites.enabledToast" : "sites.disabledToast"))
                    }
                  />
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" disabled={!canManage || isPending} aria-label={t("sites.remove")} onClick={() => setRemoving(site)}>
                    <Trash2 />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminTableCard>

      <AdminFormDialog
        open={adding}
        onOpenChange={setAdding}
        title={t("sites.add")}
        submitLabel={t("sites.submit")}
        cancelLabel={t("cancel")}
        onSubmit={add}
        pending={isPending}
        footerExtra={isPending ? <Spinner /> : undefined}
      >
        <AdminField label={t("sites.origin")} htmlFor="coverage-origin" required hint={t("sites.originHint")} error={error}>
          <Input id="coverage-origin" value={origin} maxLength={200} placeholder="https://example.org" onChange={(e) => setOrigin(e.target.value)} />
        </AdminField>
      </AdminFormDialog>

      <AdminConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("sites.removeTitle", { name: removing?.name ?? "" })}
        description={t("sites.removeDescription")}
        confirmLabel={t("sites.remove")}
        cancelLabel={t("cancel")}
        destructive
        pending={isPending}
        onConfirm={() => removing && run(() => deleteCoverageSite(removing.id), t("sites.removed"))}
      />
    </div>
  );
}
