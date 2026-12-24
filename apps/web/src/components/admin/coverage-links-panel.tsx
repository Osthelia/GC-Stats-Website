/**
 * GC-Stats - coverage-links-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import { CoverageStateBadge } from "@/components/admin/coverage-state-badge";
import { followCoverageTournament } from "@/actions/admin-open-coverage";
import { Link, useRouter } from "@/i18n/navigation";
import type { LinkRowView } from "@/lib/open-coverage/review";

/** Followed tournaments, and the dialog following a new one. */
export function CoverageLinksPanel({ links, sites, canManage }: { links: LinkRowView[]; sites: { id: number; name: string }[]; canManage: boolean }) {
  const t = useTranslations("admin.coverage");
  const format = useFormatter();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [siteId, setSiteId] = useState("");
  const [url, setUrl] = useState("");
  const [errors, setErrors] = useState<{ siteId?: string; tournamentUrl?: string }>({});

  function follow() {
    startTransition(async () => {
      const result = await followCoverageTournament({ siteId: Number(siteId), tournamentUrl: url });
      if (!result.ok) {
        setErrors({
          siteId: result.fieldErrors.siteId && t(`error.${result.fieldErrors.siteId}`),
          tournamentUrl: result.fieldErrors.tournamentUrl && t(`error.${result.fieldErrors.tournamentUrl}`),
        });
        return;
      }
      toast.success(t("links.followed"));
      setOpen(false);
      router.push(`/admin/coverage/${result.linkId}`);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold tracking-tight">{t("links.title")}</h2>
      <AdminTableCard
        actions={
          canManage ? (
            <Button
              disabled={sites.length === 0}
              title={sites.length === 0 ? t("links.noSite") : undefined}
              onClick={() => {
                setErrors({});
                setUrl("");
                setSiteId(sites.length === 1 ? String(sites[0]!.id) : "");
                setOpen(true);
              }}
            >
              <Plus />
              {t("links.follow")}
            </Button>
          ) : undefined
        }
      >
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead>{t("links.tournament")}</TableHead>
              <TableHead>{t("links.site")}</TableHead>
              <TableHead>{t("links.local")}</TableHead>
              <TableHead>{t("links.synced")}</TableHead>
              <TableHead className="text-right">{t("links.state")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {links.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  {t("links.empty")}
                </TableCell>
              </TableRow>
            )}
            {links.map((link) => (
              <TableRow key={link.id}>
                <TableCell className="font-medium">
                  <Link href={`/admin/coverage/${link.id}`} className="underline-offset-4 hover:underline focus-visible:underline active:opacity-70">
                    {link.name}
                  </Link>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{link.siteName}</TableCell>
                <TableCell className="text-sm">{link.tournamentName ?? "-"}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {link.syncedAt ? format.dateTime(new Date(link.syncedAt), { dateStyle: "medium", timeStyle: "short" }) : "-"}
                </TableCell>
                <TableCell className="text-right">
                  <CoverageStateBadge status={link.status} hasChanges={link.hasChanges} synced={link.syncedAt !== null} failed={link.lastError !== null} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </AdminTableCard>

      <AdminFormDialog
        open={open}
        onOpenChange={setOpen}
        title={t("links.follow")}
        submitLabel={t("links.submit")}
        cancelLabel={t("cancel")}
        onSubmit={follow}
        pending={isPending}
        footerExtra={isPending ? <Spinner /> : undefined}
      >
        <AdminField label={t("links.site")} htmlFor="coverage-site" required error={errors.siteId}>
          <AdminSelectField
            id="coverage-site"
            invalid={!!errors.siteId}
            value={siteId}
            options={sites.map((s) => ({ value: String(s.id), label: s.name }))}
            onValueChange={(value) => setSiteId(value)}
          />
        </AdminField>
        <AdminField label={t("links.url")} htmlFor="coverage-url" required hint={t("links.urlHint")} error={errors.tournamentUrl}>
          <Input id="coverage-url" type="url" value={url} maxLength={500} onChange={(e) => setUrl(e.target.value)} />
        </AdminField>
      </AdminFormDialog>
    </div>
  );
}
