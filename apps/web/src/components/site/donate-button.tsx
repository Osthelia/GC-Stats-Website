/**
 * GC-Stats - donate-button
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { ArrowUpRight, Heart, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// Same platforms as the support dialog of osthelia.org, keep both in sync.
const DONATION_OPTIONS = [
  { key: "helloasso", href: "https://www.helloasso.com/associations/osthelia/formulaires/1" },
  { key: "paypal", href: "https://www.paypal.com/donate/?hosted_button_id=AGZ5M6NWP72RS" },
] as const;

const TRIGGER_CLASSES = {
  footer:
    "h-9 rounded-[10px] border border-neutral-800 bg-[var(--gcs-surface)] px-3.5 text-[var(--gcs-text-secondary)] hover:-translate-y-[3px] hover:border-[#e4ae22] hover:text-[#e4ae22] active:translate-y-0",
  primary: "rounded-lg bg-[#e4ae22] px-4 py-2 text-[#0e0e0e] hover:bg-[#c9981d]",
} as const;

export function DonateButton({ variant = "footer" }: { variant?: keyof typeof TRIGGER_CLASSES }) {
  const t = useTranslations("donate");
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        className={cn("inline-flex cursor-pointer items-center gap-2 text-[13px] font-semibold transition-all active:scale-95", TRIGGER_CLASSES[variant])}
      >
        <Heart aria-hidden="true" className="size-4" />
        {t("button")}
      </DialogTrigger>
      <DialogContent showCloseButton={false} className="gap-5 p-6 sm:max-w-md">
        <DialogClose
          aria-label={t("close")}
          className="absolute top-3 right-3 flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-90"
        >
          <XIcon aria-hidden="true" className="size-4" />
        </DialogClose>
        <DialogHeader className="pe-8">
          <DialogTitle className="text-lg font-semibold">{t("title")}</DialogTitle>
          <DialogDescription>{t("lead")}</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-3">
          {DONATION_OPTIONS.map(({ key, href }) => (
            <li key={key}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between gap-4 rounded-xl border border-border p-4 transition hover:border-[#e4ae22] active:scale-[0.98]"
              >
                <span className="flex min-w-0 flex-col gap-1">
                  <strong className="font-semibold">{t(`${key}.name`)}</strong>
                  <span className="text-[13px] text-muted-foreground">{t(`${key}.body`)}</span>
                  {t.has(`${key}.fee`) ? <span className="text-xs font-semibold text-[#e4ae22]">{t(`${key}.fee`)}</span> : null}
                </span>
                <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </a>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
