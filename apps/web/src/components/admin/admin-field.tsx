/**
 * GC-Stats - admin-field
 *
 * Form field of the admin dialogs: label, required mark, hint and the error returned by the server.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { Field, FieldError, FieldLabel } from "@osthelia/dashboard-ui/components/field";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { RequiredMark } from "@/components/admin/required-mark";

export function AdminField({
  label,
  htmlFor,
  required,
  error,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  error?: string | null;
  /** Help text shown in a tooltip behind an info icon next to the label, never as text under the input. */
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Field className={className} data-invalid={!!error}>
      <FieldLabel htmlFor={htmlFor}>
        {label}
        {required && <RequiredMark />}
        {hint && <AdminInfoHint>{hint}</AdminInfoHint>}
      </FieldLabel>
      {children}
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}
