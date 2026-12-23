/**
 * GC-Stats - report-review-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ShieldAlert } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { SanctionDialog } from "@/components/admin/sanction-dialog";
import { resolveReport, type ReportFieldErrors } from "@/actions/admin-reports";
import { hideForumMessage } from "@/actions/admin-forum";
import type { AdminReportRow } from "@/lib/admin-reports";
import { useGame } from "@/lib/use-game";

export function ReportReviewDialog({
  report,
  action,
  open,
  onOpenChange,
}: {
  report: AdminReportRow | null;
  action: "resolved" | "dismissed";
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.reports");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [note, setNote] = useState("");
  const [hideMessage, setHideMessage] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<ReportFieldErrors>({});
  const [sanctioning, setSanctioning] = useState(false);

  useEffect(() => {
    if (open) {
      setNote("");
      setHideMessage(false);
      setFieldErrors({});
    }
  }, [open, report?.id]);

  function handleSubmit() {
    if (!report) return;
    setFieldErrors({});
    startTransition(async () => {
      const result = await resolveReport(game, report.id, action, note);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }

      if (action === "resolved" && hideMessage && report.reportedMessageId !== null) {
        try {
          const hideResult = await hideForumMessage(report.reportedMessageId);
          if (!hideResult.ok) {
            toast.error(t("hideMessageError"));
          }
        } catch {
          toast.error(t("hideMessageError"));
        }
      }

      onOpenChange(false);
      router.refresh();
      toast.success(action === "resolved" ? t("resolveSuccess") : t("dismissSuccess"));
    });
  }

  const err = fieldErrors.note ? t(`error.${fieldErrors.note}`) : undefined;

  return (
    <>
      <AdminFormDialog
        open={open}
        onOpenChange={onOpenChange}
        title={action === "resolved" ? t("resolveTitle") : t("dismissTitle")}
        description={report?.reason}
        submitLabel={action === "resolved" ? t("resolveConfirm") : t("dismissConfirm")}
        cancelLabel={t("cancel")}
        onSubmit={handleSubmit}
        pending={isPending}
      >
        <AdminField label={t("noteLabel")} htmlFor="report-note" required error={err}>
          <Textarea
            id="report-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("notePlaceholder")}
            aria-invalid={!!fieldErrors.note}
            rows={4}
          />
        </AdminField>

        {action === "resolved" && report?.reportedMessageId != null && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={hideMessage} onCheckedChange={(checked) => setHideMessage(checked === true)} />
            {t("hideMessageLabel")}
          </label>
        )}

        {action === "resolved" && (
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setSanctioning(true)} disabled={isPending}>
            <ShieldAlert />
            {t("sanctionButton")}
          </Button>
        )}
      </AdminFormDialog>

      <SanctionDialog
        open={sanctioning}
        onOpenChange={setSanctioning}
        initialUser={report?.reportedUserId ? { id: report.reportedUserId, username: report.reportedUsername } : null}
      />
    </>
  );
}
