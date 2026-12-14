"use client";

import * as React from "react";
import { cn } from "@osthelia/dashboard-ui/lib/utils";

type PageHeaderProps = {
  /** Link back to the list, shown above the header. */
  back?: React.ReactNode;
  /** Avatar, logo or icon, on the left. */
  media?: React.ReactNode;
  /** Small row above the title (badges, status, category). */
  badges?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Row of `PageHeaderMeta` items (dates, location, counters). */
  meta?: React.ReactNode;
  /** Longer text under the meta row (bio, description). */
  description?: React.ReactNode;
  /** Buttons, on the right. Stacked on a column with `actionsLayout="stack"`. */
  actions?: React.ReactNode;
  actionsLayout?: "row" | "stack";
  /** Tabs or links under the header, inside the card. */
  footer?: React.ReactNode;
  /** `card` is the framed header, `plain` has no frame (simple pages). */
  variant?: "card" | "plain";
  className?: string;
};

/** Header of a detail page: every slot is optional, only the title is required. */
function PageHeader({
  back,
  media,
  badges,
  title,
  subtitle,
  meta,
  description,
  actions,
  actionsLayout = "row",
  footer,
  variant = "card",
  className,
}: PageHeaderProps) {
  const stacked = actionsLayout === "stack";

  return (
    <header data-slot="page-header" className={cn("flex flex-col gap-3", className)}>
      {back ? <div className="text-sm">{back}</div> : null}
      <div
        className={cn("flex flex-col gap-4", variant === "card" && "rounded-2xl border border-border/60 bg-card p-4 text-card-foreground shadow-soft md:p-5")}
      >
        <div className={cn("flex flex-col gap-4 md:flex-row", stacked ? "md:items-stretch" : "md:items-start")}>
          {media ? <div className="shrink-0 self-center md:self-start">{media}</div> : null}
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            {badges ? <div className="flex flex-wrap items-center gap-2">{badges}</div> : null}
            <h1 className="text-2xl font-semibold tracking-tight break-words">{title}</h1>
            {subtitle ? <div className="text-sm text-muted-foreground">{subtitle}</div> : null}
            {meta ? <div className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted-foreground">{meta}</div> : null}
            {description ? (
              <div className="mt-1.5 max-w-3xl rounded-xl bg-muted/40 px-4 py-3 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">
                {description}
              </div>
            ) : null}
          </div>
          {actions ? (
            <div className={cn("flex flex-wrap gap-2", stacked ? "w-full md:w-48 md:shrink-0 md:flex-col [&>*]:md:w-full" : "md:max-w-md md:justify-end")}>
              {actions}
            </div>
          ) : null}
        </div>
        {footer ? <div className={cn(variant === "card" && "border-t border-border/60 pt-3")}>{footer}</div> : null}
      </div>
    </header>
  );
}

/** One item of the meta row: an optional icon element (not a component, it comes from server pages) and a value. */
function PageHeaderMeta({ icon, className, children }: { icon?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 [&_svg]:size-3.5 [&_svg]:shrink-0", className)}>
      {icon}
      {children}
    </span>
  );
}

/** Logo tile with a fallback image when the source is missing or fails to load. */
function PageHeaderLogo({ src, fallback, alt, className }: { src?: string | null; fallback: string; alt: string; className?: string }) {
  const [failed, setFailed] = React.useState(false);
  return (
    <div className={cn("flex size-24 items-center justify-center overflow-hidden rounded-xl border border-border/60 bg-muted/40 md:size-28", className)}>
      <img src={src && !failed ? src : fallback} alt={alt} className="size-full object-contain p-2" onError={() => setFailed(true)} />
    </div>
  );
}

export { PageHeader, PageHeaderMeta, PageHeaderLogo };
export type { PageHeaderProps };
