/**
 * GC-Stats - admin-form-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { Button } from "@osthelia/dashboard-ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@osthelia/dashboard-ui/components/dialog";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { cn } from "@/lib/utils";

const SIZES = { sm: "sm:max-w-md", md: "sm:max-w-lg", lg: "sm:max-w-2xl", xl: "sm:max-w-4xl" } as const;

/**
 * Modal around a form: title, description, scrollable body and a cancel / submit footer.
 * Every create or edit modal of the admin goes through it. Closing is blocked while `pending`.
 */
export function AdminFormDialog({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  cancelLabel,
  onSubmit,
  pending = false,
  submitDisabled = false,
  size = "md",
  footerExtra,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  submitLabel: string;
  cancelLabel: string;
  onSubmit: () => void;
  pending?: boolean;
  submitDisabled?: boolean;
  size?: keyof typeof SIZES;
  /** Left side of the footer (a secondary action, a hint). */
  footerExtra?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent className={cn("max-h-[90vh] overflow-y-auto", SIZES[size], className)}>
        <form
          className="contents"
          // Validation is done by the server, which returns the errors field by field.
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            // A dialog opened from another one would otherwise submit its parent too.
            e.stopPropagation();
            onSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : <DialogDescription className="sr-only">{title}</DialogDescription>}
          </DialogHeader>

          <div className="flex flex-col gap-4 py-2">{children}</div>

          <DialogFooter className="sm:items-center">
            {footerExtra && <div className="mr-auto">{footerExtra}</div>}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              {cancelLabel}
            </Button>
            <Button type="submit" disabled={pending || submitDisabled}>
              {pending && <Spinner />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
