/**
 * GC-Stats - change-request-detail-panel
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { ChangeRequestStatusBadge } from "@/components/admin/change-request-status-badge";
import { ChangeRequestItemCard } from "@/components/admin/change-request-item-card";
import { AdminChangeRequestMessageThread } from "@/components/admin/change-request-message-thread";
import { resolveAllPendingItems } from "@/actions/admin-change-requests";
import type { AdminChangeRequestDetail, AdminChangeRequestItem, ChangeRequestStatus } from "@/lib/admin-change-requests";
import type { ChangeRequestMessageRow } from "@/lib/change-request-messages";
import { useGame } from "@/lib/use-game";

function overallStatus(items: AdminChangeRequestItem[]): ChangeRequestStatus {
  if (items.some((i) => i.status === "pending")) return "pending";
  const approvedCount = items.filter((i) => i.status === "approved").length;
  if (approvedCount === 0) return "rejected";
  if (approvedCount === items.length) return "approved";
  return "partial";
}

/**
 * Client-driven review UI — each item resolves independently (no full page
 * reload per accept/reject, per CLAUDE.md/SUIVI.MD's explicit ask for this
 * page), with local state tracking status so the header badge and the
 * bulk-action buttons stay in sync without a router.refresh().
 */
export function ChangeRequestDetailPanel({
  detail,
  canManage,
  messages,
}: {
  detail: AdminChangeRequestDetail;
  canManage: boolean;
  messages: ChangeRequestMessageRow[];
}) {
  const game = useGame();
  const t = useTranslations("admin.changeRequests.detail");
  const [items, setItems] = useState(detail.items);
  const [isPending, startTransition] = useTransition();
  const [bulkAction, setBulkAction] = useState<"approve" | "reject" | null>(null);
  const [bulkNote, setBulkNote] = useState("");

  // "withdrawn" is set externally (see admin-change-requests.ts) and never
  // produced by resolving items here — once a request loads as withdrawn it
  // stays withdrawn regardless of the (already fully-resolved) items below.
  const status = useMemo(() => (detail.status === "withdrawn" ? "withdrawn" : overallStatus(items)), [items, detail.status]);
  const pendingCount = items.filter((i) => i.status === "pending").length;

  function handleResolved(updated: AdminChangeRequestItem) {
    setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
  }

  function bulkResolve(action: "approve" | "reject") {
    const note = bulkNote;
    startTransition(async () => {
      const results = await resolveAllPendingItems(game, detail.id, action, note);
      setItems((prev) =>
        prev.map((it) => {
          const match = results.find((r) => r.itemId === it.id);
          if (!match || !match.result.ok) return it;
          return { ...it, status: match.result.status, applyError: match.result.applyError, resolutionNote: note.trim() || null };
        }),
      );
      setBulkNote("");
      if (results.some((r) => !r.result.ok && r.result.error === "otherGame")) toast.error(t("applyErrorCode.otherGame"));
      else if (results.some((r) => !r.result.ok && r.result.error === "alreadyResolved")) toast.error(t("alreadyResolved"));
      else toast.success(t("actionSuccess"));
    });
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
      <AdminSectionCard
        title={t("itemsHeading")}
        contentClassName="flex flex-col gap-3"
        actions={
          <>
            <ChangeRequestStatusBadge status={status} />
            {canManage && pendingCount > 1 && (
              <>
                <Button size="sm" disabled={isPending} onClick={() => setBulkAction("approve")}>
                  {isPending && <Spinner />}
                  {t("approveAll")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => setBulkAction("reject")}
                  className="text-destructive hover:text-destructive"
                >
                  {isPending && <Spinner />}
                  {t("rejectAll")}
                </Button>
              </>
            )}
          </>
        }
      >
        {items.map((item) => (
          <ChangeRequestItemCard key={item.id} item={item} canManage={canManage} onResolved={handleResolved} />
        ))}
      </AdminSectionCard>

      <div className="lg:sticky lg:top-4">
        <AdminChangeRequestMessageThread
          changeRequestId={detail.id}
          requesterUserId={detail.requesterUserId}
          messages={messages}
          canPost={canManage && status === "pending"}
        />
      </div>

      <AdminConfirmDialog
        open={bulkAction !== null}
        onOpenChange={(open) => {
          if (!open) {
            setBulkAction(null);
            setBulkNote("");
          }
        }}
        title={t("bulkConfirmTitle")}
        description={bulkAction === "approve" ? t("bulkConfirmApprove") : t("bulkConfirmReject")}
        confirmLabel={bulkAction === "approve" ? t("approveAll") : t("rejectAll")}
        cancelLabel={t("cancel")}
        onConfirm={() => {
          if (bulkAction) bulkResolve(bulkAction);
          setBulkAction(null);
        }}
        pending={isPending}
        destructive={bulkAction === "reject"}
      >
        <Textarea value={bulkNote} onChange={(e) => setBulkNote(e.target.value)} placeholder={t("notePlaceholder")} className="min-h-16" />
      </AdminConfirmDialog>
    </div>
  );
}
