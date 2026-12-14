/**
 * GC-Stats - admin-back-link
 *
 * Link back to the list, shown above the header of a detail page.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { ArrowLeftIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";

export function AdminBackLink({ href, label }: { href: React.ComponentProps<typeof Link>["href"]; label: string }) {
  return (
    <Link
      href={href}
      className="-mx-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px"
    >
      <ArrowLeftIcon className="size-4" aria-hidden="true" />
      {label}
    </Link>
  );
}
