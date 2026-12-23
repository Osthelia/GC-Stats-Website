/**
 * GC-Stats - variable-picker-dialog
 *
 * Dialog listing the variables a text accepts, by category, shared by the bot
 * editors of the dashboard. A category with several sections (map 1, map 2...)
 * shows a row of numbers to switch between them.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@osthelia/dashboard-ui/components/dialog";

export type VariableCategory = {
  key: string;
  label: string;
  sections: { key: string; options: { key: string; label: string }[] }[];
};

export function VariablePickerDialog({
  open,
  onOpenChange,
  title,
  description,
  categories,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  categories: VariableCategory[];
  onPick: (key: string) => void;
}) {
  // Kept while closed, so the picker reopens where it was left.
  const [selection, setSelection] = useState({ category: "", section: 0 });
  const category = categories.find((c) => c.key === selection.category) ?? categories[0];
  const section = category?.sections[selection.section] ?? category?.sections[0];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[70vh] flex-col gap-3 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
          <div className="flex gap-1 overflow-x-auto sm:flex-col sm:overflow-y-auto">
            {categories.map((c) => (
              <Button
                key={c.key}
                type="button"
                onClick={() => setSelection({ category: c.key, section: 0 })}
                aria-pressed={c === category}
                size="sm"
                variant={c === category ? "default" : "ghost"}
                className="shrink-0 justify-start"
              >
                {c.label}
              </Button>
            ))}
          </div>
          <div className="flex min-h-0 flex-col gap-2">
            {category && category.sections.length > 1 && (
              <div className="flex flex-wrap gap-1">
                {category.sections.map((s, i) => (
                  <Button
                    key={s.key}
                    type="button"
                    size="xs"
                    variant={s === section ? "default" : "outline"}
                    aria-pressed={s === section}
                    onClick={() => setSelection({ category: category.key, section: i })}
                  >
                    {i + 1}
                  </Button>
                ))}
              </div>
            )}
            <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto rounded-md border p-1">
              {section?.options.map((option) => (
                <Button
                  key={option.key}
                  type="button"
                  onClick={() => {
                    onPick(option.key);
                    onOpenChange(false);
                  }}
                  variant="ghost"
                  size="sm"
                  className="shrink-0 justify-between gap-3"
                >
                  <span>{option.label}</span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">{`{${option.key}}`}</span>
                </Button>
              ))}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
