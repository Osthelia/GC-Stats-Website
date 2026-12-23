/**
 * GC-Stats - admin-user-menu
 *
 * Account menu of the admin and dashboard headers. The public site has its own, HeaderAuthStatus.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { ChevronDownIcon, LayoutDashboardIcon, LogOutIcon, SettingsIcon, ShieldIcon, UserIcon } from "lucide-react";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import { createOstheliaClient } from "@osthelia/auth/client";
import { Avatar, AvatarFallback, AvatarImage } from "@osthelia/dashboard-ui/components/avatar";
import { Button } from "@osthelia/dashboard-ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@osthelia/dashboard-ui/components/dropdown-menu";
import { Skeleton } from "@osthelia/dashboard-ui/components/skeleton";
import { Link, useRouter } from "@/i18n/navigation";

const ITEM = "cursor-pointer active:brightness-95";

export function AdminUserMenu({ isAdmin = false, isDashboard = false }: { isAdmin?: boolean; isDashboard?: boolean }) {
  const t = useTranslations("nav");
  const locale = useLocale();
  const router = useRouter();

  // Ends the session at Osthelia ID, on this site only, then goes home.
  async function handleLogout() {
    const { error } = await createOstheliaClient({ locale }).signOut();
    if (error) return;
    router.push("/");
    router.refresh();
  }
  const { data: session, status } = useSession();

  if (status === "loading") return <Skeleton aria-hidden="true" className="size-9 flex-none rounded-full" />;

  if (status !== "authenticated") {
    return (
      <Button asChild size="sm">
        <Link href="/login">{t("login")}</Link>
      </Button>
    );
  }

  const user = session.user;
  const label = user?.name ?? user?.email ?? "";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={label} className="flex-none px-1.5">
          <Avatar size="sm">
            {/* Arbitrary host (OAuth provider avatar), the initial shows when it fails. */}
            {user?.image && <AvatarImage src={user.image} alt="" />}
            <AvatarFallback>{label.charAt(0).toUpperCase() || "?"}</AvatarFallback>
          </Avatar>
          <span className="hidden max-w-[120px] truncate sm:inline">{label}</span>
          <ChevronDownIcon className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {isAdmin && (
          <DropdownMenuItem asChild className={ITEM}>
            <Link href="/admin">
              <ShieldIcon />
              {t("adminPanel")}
            </Link>
          </DropdownMenuItem>
        )}
        {isDashboard && (
          <DropdownMenuItem asChild className={ITEM}>
            <Link href="/dashboard">
              <LayoutDashboardIcon />
              {t("dashboardPanel")}
            </Link>
          </DropdownMenuItem>
        )}
        {user?.username && (
          <DropdownMenuItem asChild className={ITEM}>
            <Link href={`/user/${user.username}`}>
              <UserIcon />
              {t("myProfile")}
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild className={ITEM}>
          <Link href="/settings/account">
            <SettingsIcon />
            {t("myAccount")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" className={ITEM} onSelect={() => void handleLogout()}>
          <LogOutIcon />
          {t("logout")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
