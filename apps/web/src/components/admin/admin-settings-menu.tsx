/**
 * GC-Stats - admin-settings-menu
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useMemo, useState } from "react";
import { Clock, Languages, MonitorIcon, MoonIcon, Palette, PanelLeft, Rows2, Rows3, Settings2, SunIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { usePathname, useRouter } from "@/i18n/navigation";
import { localeDisplay, routing, type AppLocale } from "@/i18n/routing";
import { useSiteSettings } from "@/lib/site-settings";
import { TIMEZONE_IDS } from "@/lib/timezones";
import { isValidTimezone, timezoneLabel } from "@/lib/datetime-local";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { useAdminSettings } from "@/components/admin/admin-settings-provider";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Segmented } from "@osthelia/dashboard-ui/components/segmented";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@osthelia/dashboard-ui/components/sheet";
import { useTheme } from "@osthelia/dashboard-ui/components/theme-provider";

function Section({ icon: Icon, title, children }: { icon: React.ElementType; title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h3 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        <Icon className="size-3.5" aria-hidden="true" />
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Current time in the chosen zone, so the effect of the setting is visible. */
function ZoneClock({ timeZone, locale }: { timeZone: string; locale: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!now) return <span className="h-5" />;
  return (
    <span className="font-mono text-sm tabular-nums">
      {new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "medium", timeZone }).format(now)}
    </span>
  );
}

/** Theme, language, timezone and density of the admin, applied to this browser only. */
export function AdminSettingsMenu() {
  const t = useTranslations("admin.header");
  const tTimezone = useTranslations("admin.timezone");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const { density, setDensity, sidebarDensity, setSidebarDensity } = useAdminSettings();
  const { adminTimezone, setAdminTimezone } = useSiteSettings();

  const timezoneOptions = useMemo(() => {
    const ids = TIMEZONE_IDS.includes(adminTimezone) ? [...TIMEZONE_IDS] : [adminTimezone, ...TIMEZONE_IDS];
    return ids.map((id) => ({ value: id, label: timezoneLabel(id, locale), keywords: [id] }));
  }, [adminTimezone, locale]);

  function handleTimezone(value: string) {
    if (value === adminTimezone || !isValidTimezone(value)) return;
    setAdminTimezone(value);
    toast.success(tTimezone("changed", { timezone: timezoneLabel(value, locale) }));
  }

  const densityOptions = [
    { value: "normal" as const, label: t("densityNormal"), icon: Rows2 },
    { value: "compact" as const, label: t("densityCompact"), icon: Rows3 },
  ];

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" aria-label={t("settingsOpen")}>
          <Settings2 aria-hidden="true" />
          <span className="hidden sm:inline">{t("settings")}</span>
        </Button>
      </SheetTrigger>
      <SheetContent className="gap-0 sm:max-w-sm">
        <SheetHeader className="border-b p-5">
          <SheetTitle>{t("settings")}</SheetTitle>
          <SheetDescription>{t("settingsLead")}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-5">
          <Section icon={Palette} title={t("theme")}>
            <Segmented
              label={t("theme")}
              value={theme}
              onValueChange={setTheme}
              options={[
                { value: "light", label: t("themeLight"), icon: SunIcon },
                { value: "dark", label: t("themeDark"), icon: MoonIcon },
                { value: "system", label: t("themeSystem"), icon: MonitorIcon },
              ]}
            />
          </Section>

          <Section icon={Languages} title={t("language")}>
            <AdminSelectField
              aria-label={t("language")}
              value={locale}
              onValueChange={(code) => router.replace(pathname, { locale: code as AppLocale })}
              searchable={routing.locales.length > 6}
              options={routing.locales.map((code) => ({
                value: code,
                label: localeDisplay[code].name,
                keywords: [code, localeDisplay[code].code],
                icon: <span aria-hidden="true">{localeDisplay[code].flag}</span>,
              }))}
            />
          </Section>

          <Section icon={Clock} title={t("timezone")}>
            <AdminSelectField aria-label={t("timezone")} value={adminTimezone} onValueChange={handleTimezone} searchable options={timezoneOptions} />
            <div className="flex flex-col gap-0.5 rounded-xl bg-muted px-3 py-2">
              <span className="text-xs text-muted-foreground">{t("timezoneNow")}</span>
              <ZoneClock timeZone={adminTimezone} locale={locale} />
            </div>
          </Section>

          <Section icon={Rows3} title={t("density")}>
            <Segmented label={t("density")} value={density} onValueChange={setDensity} options={densityOptions} />
            <p className="text-xs text-muted-foreground">{density === "compact" ? t("densityCompactHint") : t("densityNormalHint")}</p>
          </Section>

          <Section icon={PanelLeft} title={t("sidebarDensity")}>
            <Segmented label={t("sidebarDensity")} value={sidebarDensity} onValueChange={setSidebarDensity} options={densityOptions} />
          </Section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
