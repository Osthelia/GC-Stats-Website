/**
 * GC-Stats - admin-section-card
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@osthelia/dashboard-ui/components/card";
import { cn } from "@/lib/utils";

/** Titled card of a detail page: optional description, optional actions on the right of the header. */
export function AdminSectionCard({
  title,
  description,
  actions,
  className,
  contentClassName,
  flush = false,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  contentClassName?: string;
  /** No padding around the content, for a table that fills the card. */
  flush?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card className={cn("gap-4", flush && "overflow-hidden pb-0", className)}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {actions && <CardAction className="flex items-center gap-2">{actions}</CardAction>}
      </CardHeader>
      <CardContent className={cn(flush && "px-0", contentClassName)}>{children}</CardContent>
    </Card>
  );
}
