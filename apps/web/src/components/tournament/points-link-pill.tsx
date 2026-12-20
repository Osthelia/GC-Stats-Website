/**
 * GC-Stats - points-link-pill
 *
 * Header button to the public ranking of a point type, same format as the Liquipedia pill.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { TrophyIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";

export function PointsLinkPill({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-1.5 rounded-lg border border-neutral-800 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-neutral-300 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#5c4c22] hover:text-[#e4ae22] active:scale-[0.97]"
    >
      <TrophyIcon className="h-3.5 w-3.5" />
      {label}
    </Link>
  );
}
