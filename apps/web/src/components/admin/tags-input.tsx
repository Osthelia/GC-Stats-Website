/**
 * GC-Stats - tags-input
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useState } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Badge } from "@osthelia/dashboard-ui/components/badge";

export function TagsInput({
  value,
  onChange,
  placeholder,
  addLabel,
  emptyLabel,
  removeLabel,
  disabled,
  invalid,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  placeholder: string;
  addLabel: string;
  emptyLabel: string;
  removeLabel: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const [draft, setDraft] = useState("");

  function commit() {
    const tag = draft.trim();
    if (tag && !value.includes(tag)) onChange([...value, tag]);
    setDraft("");
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-invalid={invalid}
          className="max-w-xs"
          disabled={disabled}
        />
        <Button type="button" variant="outline" onClick={commit} disabled={disabled || draft.trim() === ""}>
          <PlusIcon />
          {addLabel}
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {value.length === 0 && <p className="text-sm text-muted-foreground">{emptyLabel}</p>}
        {value.map((tag) => (
          <Badge key={tag} variant="secondary" className="gap-1 pr-1">
            {tag}
            {!disabled && (
              <button
                type="button"
                onClick={() => onChange(value.filter((t) => t !== tag))}
                aria-label={`${removeLabel} ${tag}`}
                className="grid size-4 place-items-center rounded-full transition-colors outline-none hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring active:scale-90"
              >
                <XIcon className="size-3" />
              </button>
            )}
          </Badge>
        ))}
      </div>
    </div>
  );
}
