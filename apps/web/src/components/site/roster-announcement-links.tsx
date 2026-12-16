/**
 * GC-Stats - roster-announcement-links
 *
 * Links to the arrival and departure announcements of a roster entry, shown
 * under the entry on the team and player history pages. Text sources (see
 * lib/roster-source.ts) are not links and are not shown.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { getTranslations } from "next-intl/server";
import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";

const isLink = (source: string | null): source is string => !!source && /^https?:\/\//i.test(source);

/** Renders nothing when neither source is a link. */
export async function RosterAnnouncementLinks({
  joinSource,
  leftSource,
  className,
}: {
  joinSource: string | null;
  leftSource: string | null;
  className?: string;
}) {
  const links = [
    { kind: "join" as const, href: joinSource },
    { kind: "left" as const, href: leftSource },
  ].filter((l): l is { kind: "join" | "left"; href: string } => isLink(l.href));
  if (links.length === 0) return null;
  const t = await getTranslations("rosterAnnouncement");

  return (
    <div className={cn("flex flex-wrap gap-x-4 gap-y-1", className)}>
      {links.map((l) => (
        <a
          key={l.kind}
          href={l.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-mono text-[10.5px] text-neutral-500 transition-colors hover:text-[#e4ae22] hover:underline active:translate-y-px"
        >
          <ExternalLink className="size-3" aria-hidden />
          {t(l.kind)}
        </a>
      ))}
    </div>
  );
}
