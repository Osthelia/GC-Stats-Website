/**
 * GC-Stats - api-keys-tabs
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getTranslations } from "next-intl/server";
import { Gauge, Handshake, KeyRound, Settings } from "lucide-react";
import { PERMISSIONS } from "@gc-stats/db";
import { Link } from "@/i18n/navigation";
import { getGlobalAccess, hasAccess } from "@/lib/rbac";
import { getCurrentUserId } from "@/lib/session";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "accounts", href: "/admin/api-keys", icon: Gauge },
  { key: "partner", href: "/admin/api-keys/partner", icon: Handshake },
  { key: "public", href: "/admin/api-keys/public", icon: KeyRound },
  { key: "settings", href: "/admin/api-keys/settings", icon: Settings },
] as const;

/** Switches between the partner accounts, the partner keys, the public keys and the API settings, each shown to those who may open it. */
export async function ApiKeysTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  const t = await getTranslations("admin.apiKeys.tabs");
  const userId = await getCurrentUserId();
  const access = userId !== null ? await getGlobalAccess(userId) : null;
  const tabs = TABS.filter((tab) => access !== null && hasAccess(access, tab.key === "settings" ? PERMISSIONS.settingsView : PERMISSIONS.apiKeysView));
  return (
    <nav className="flex w-fit gap-1 rounded-lg border bg-muted/40 p-1">
      {tabs.map(({ key, href, icon: Icon }) => (
        <Link
          key={key}
          href={href}
          aria-current={key === active ? "page" : undefined}
          className={cn(
            "inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-all active:scale-[0.97]",
            key === active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:bg-background/60 hover:text-foreground",
          )}
        >
          <Icon className="size-4" />
          {t(key)}
        </Link>
      ))}
    </nav>
  );
}
