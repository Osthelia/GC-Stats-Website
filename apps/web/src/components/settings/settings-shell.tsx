/**
 * GC-Stats - settings-shell
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { SettingsNav, type SettingsTab } from "@/components/settings/settings-nav";

/** Layout of the account settings pages: heading, side navigation and content, in the width of the home page. */
export function SettingsShell({
  active,
  title,
  subtitle,
  children,
}: {
  active: SettingsTab;
  title: React.ReactNode;
  subtitle: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-[clamp(1500px,88vw,2400px)] px-6 py-9 pb-[72px]">
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-10">
        <SettingsNav active={active} />
        <div className="min-w-0 max-w-[1100px]">
          <div className="mb-8">
            <h1 className="mb-2 flex items-center gap-2 text-[28px] font-bold tracking-tight text-neutral-50">{title}</h1>
            <p className="text-[14.5px] text-neutral-400">{subtitle}</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
