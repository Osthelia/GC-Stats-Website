/**
 * GC-Stats - about-team-members-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Avatar, AvatarFallback, AvatarImage } from "@osthelia/dashboard-ui/components/avatar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@osthelia/dashboard-ui/components/table";
import { AdminTableCard } from "@/components/admin/admin-table-card";
import { AboutTeamMemberDialog } from "@/components/admin/about-team-member-dialog";
import type { AboutTeamMemberRow, AboutTeamCategoryRow } from "@/lib/admin-about-team";

/** Staff members eligible for the public team section, with their category and visibility. */
export function AboutTeamMembersPanel({
  members,
  categories,
  canManage,
}: {
  members: AboutTeamMemberRow[];
  categories: AboutTeamCategoryRow[];
  canManage: boolean;
}) {
  const t = useTranslations("admin.about.team.members");
  const [editing, setEditing] = useState<AboutTeamMemberRow | null>(null);
  const categoryById = new Map(categories.map((c) => [c.id, c]));

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">{t("heading")}</h3>

      <AdminTableCard>
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead>{t("colMember")}</TableHead>
              <TableHead>{t("colRoles")}</TableHead>
              <TableHead>{t("colCategory")}</TableHead>
              <TableHead>{t("colVisible")}</TableHead>
              {canManage && <TableHead className="text-right" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={canManage ? 5 : 4} className="h-24 text-center text-muted-foreground">
                  {t("empty")}
                </TableCell>
              </TableRow>
            )}
            {members.map((member) => {
              const category = member.categoryId !== null ? categoryById.get(member.categoryId) : undefined;
              const displayName = member.name || member.username;
              return (
                <TableRow key={member.userId}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Avatar className="size-7">
                        <AvatarImage src={member.image ?? undefined} alt="" />
                        <AvatarFallback>{displayName.charAt(0).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <span className="font-medium">{displayName}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {member.roleNames.map((name) => (
                        <Badge key={name} variant="outline">
                          {name}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>{category ? category.label.fr || category.key : <span className="text-muted-foreground">{t("noCategory")}</span>}</TableCell>
                  <TableCell>
                    <Badge variant={member.isVisible ? "outline" : "secondary"}>{member.isVisible ? t("visible") : t("hidden")}</Badge>
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <Button variant="outline" size="sm" onClick={() => setEditing(member)}>
                        {t("editButton")}
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </AdminTableCard>

      <AboutTeamMemberDialog member={editing} categories={categories} open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} />
    </div>
  );
}
