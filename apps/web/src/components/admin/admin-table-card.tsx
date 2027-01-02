/**
 * GC-Stats - admin-table-card
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { ComponentProps, ReactNode } from "react";
import { Card } from "@osthelia/dashboard-ui/components/card";
import { AdminListToolbar } from "@/components/admin/admin-list-toolbar";
import { AdminListPager } from "@/components/admin/admin-list-pager";

type SearchProps = Omit<ComponentProps<typeof AdminListToolbar>, "query">;
type PagerProps = ComponentProps<typeof AdminListPager>;

/** Card around an admin table. The header holds an optional search bar (and filters) on the left and optional actions (buttons) on the right, the footer an optional pager. */
export function AdminTableCard({
  id,
  search,
  actions,
  pager,
  children,
}: {
  /** Set it on a card further down a page: changing page then scrolls to the card, below the sticky header, instead of to the top of the page. */
  id?: string;
  search?: SearchProps & { query: Record<string, string> };
  actions?: ReactNode;
  pager?: PagerProps;
  children: ReactNode;
}) {
  return (
    <Card id={id} className="scroll-mt-16 gap-0 overflow-hidden py-0">
      {(search || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          {search && <AdminListToolbar {...search} />}
          {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
      {pager && <AdminListPager hash={id} {...pager} />}
    </Card>
  );
}
