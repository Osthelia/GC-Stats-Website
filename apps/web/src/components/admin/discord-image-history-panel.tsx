/**
 * GC-Stats - discord-image-history-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import type { AdminDiscordImageDecisionRow } from "@/lib/admin-discord-image-reviews";

function UserLink({ id, username, fallback }: { id: string | null; username: string | null; fallback: string }) {
  if (!id) return <span>{fallback}</span>;
  return (
    <Link href={`/admin/users/${id}`} className="underline-offset-4 hover:underline focus-visible:underline active:opacity-70">
      {username ?? fallback}
    </Link>
  );
}

/** Table of the past decisions on the bot images, with its own pager in the footer. */
export async function DiscordImageHistoryPanel({
  rows,
  locale,
  pager,
}: {
  rows: AdminDiscordImageDecisionRow[];
  locale: string;
  pager: { pathname: string; page: number; totalPages: number; total: number; query: Record<string, string>; pageParam: string };
}) {
  const t = await getTranslations({ locale, namespace: "admin.moderation.images" });
  const format = await getFormatter({ locale });

  return (
    <AdminTableCard pager={pager}>
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            <TableHead>{t("history.columnDecision")}</TableHead>
            <TableHead>{t("editor")}</TableHead>
            <TableHead>{t("server")}</TableHead>
            <TableHead>{t("history.moderator")}</TableHead>
            <TableHead>{t("history.reason")}</TableHead>
            <TableHead>{t("history.columnDate")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                {t("history.empty")}
              </TableCell>
            </TableRow>
          )}
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={row.decision === "verified" ? "success" : "destructive"}>
                    {row.decision === "verified" ? t("history.verified") : t("history.sanctioned")}
                  </Badge>
                  <Badge variant="outline">{t(`event.${row.event}`)}</Badge>
                  {row.sanctions.map((sanction) => (
                    <Badge key={sanction} variant="outline">
                      {t(`history.sanction.${sanction}`)}
                    </Badge>
                  ))}
                </div>
              </TableCell>
              <TableCell className="text-sm">
                <UserLink id={row.editorId} username={row.editorUsername} fallback={t("unknownUser")} />
                {row.editorDiscordId && <span className="ml-1 font-mono text-xs text-muted-foreground">({row.editorDiscordId})</span>}
              </TableCell>
              <TableCell className="font-mono text-xs">{row.guildId}</TableCell>
              <TableCell className="text-sm">
                <UserLink id={row.moderatorId} username={row.moderatorUsername} fallback={t("unknownUser")} />
              </TableCell>
              <TableCell className="max-w-64">
                {row.reason ? (
                  <p className="truncate text-sm text-muted-foreground" title={row.reason}>
                    {row.reason}
                  </p>
                ) : (
                  <span className="text-muted-foreground">-</span>
                )}
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                {format.dateTime(new Date(row.decidedAt), { dateStyle: "medium", timeStyle: "short" })}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </AdminTableCard>
  );
}
