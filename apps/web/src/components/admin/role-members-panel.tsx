/**
 * GC-Stats - role-members-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { useTranslations } from "next-intl";
import { Avatar, AvatarFallback, AvatarImage } from "@osthelia/dashboard-ui/components/avatar";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import type { AdminRoleMember } from "@/lib/admin-roles";

/** The members of a role. They are added and removed on Osthelia, through the role's group. */
export function RoleMembersPanel({ group, members }: { group: string; members: AdminRoleMember[] }) {
  const t = useTranslations("admin.roles");

  return (
    <AdminSectionCard title={t("sectionMembers")} description={t("managedOnOsthelia", { group })} contentClassName="flex flex-col gap-1.5">
      {members.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("membersEmpty")}</p>
      ) : (
        members.map((member) => (
          <div key={member.id} className="flex items-center gap-2.5 rounded-lg border px-3 py-2">
            <Avatar className="h-7 w-7">
              <AvatarImage src={member.image ?? undefined} alt="" />
              <AvatarFallback>{(member.username ?? "?").charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="flex flex-col">
              <span className="font-medium">{member.username ?? "-"}</span>
              {member.email && <span className="text-xs text-muted-foreground">{member.email}</span>}
            </div>
          </div>
        ))
      )}
    </AdminSectionCard>
  );
}
