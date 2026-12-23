/**
 * GC-Stats - tournament-dialog
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Switch } from "@osthelia/dashboard-ui/components/switch";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { TagsInput } from "@/components/admin/tags-input";
import { OrganizationPicker } from "@/components/admin/organization-picker";
import { createTournament, updateTournament, type TournamentFieldErrors, type TournamentInput } from "@/actions/admin-tournaments";
import type { AdminTournamentDetailRow } from "@/lib/admin-tournaments";
import { useGame } from "@/lib/use-game";
import { DateInput } from "@osthelia/dashboard-ui/components/date-input";

const STATUS_VALUES = ["upcoming", "live", "finished"] as const;
const SOCIAL_KEYS = ["twitter", "twitch", "instagram", "youtube", "tiktok", "discord", "website"] as const;
const NONE = "none";

type FormState = TournamentInput;

function emptyState(): FormState {
  return {
    name: "",
    region: "",
    category: "",
    startDate: "",
    endDate: "",
    status: "upcoming",
    active: false,
    isOfficial: true,
    pointTypeId: null,
    organizerOrganizationId: null,
    location: "",
    prizePool: "",
    description: "",
    keywords: [],
    liquipediaLink: "",
    socials: {},
    playerPovPhrase: "",
  };
}

function stateFromTournament(tournament: AdminTournamentDetailRow): FormState {
  return {
    name: tournament.name,
    region: tournament.region ?? "",
    category: tournament.category ?? "",
    startDate: tournament.startDate?.slice(0, 10) ?? "",
    endDate: tournament.endDate?.slice(0, 10) ?? "",
    status: tournament.status,
    active: tournament.active,
    isOfficial: tournament.isOfficial,
    pointTypeId: tournament.pointTypeId,
    organizerOrganizationId: tournament.organizerOrganizationId,
    location: tournament.location ?? "",
    prizePool: tournament.prizePool ?? "",
    description: tournament.description ?? "",
    keywords: tournament.keywords,
    liquipediaLink: tournament.liquipediaLink ?? "",
    socials: tournament.socials,
    playerPovPhrase: tournament.playerPovPhrase ?? "",
  };
}

export function TournamentDialog({
  tournament,
  pointTypeOptions,
  open,
  onOpenChange,
  onSaved,
}: {
  tournament: AdminTournamentDetailRow | null;
  pointTypeOptions: { id: number; name: string }[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (id: number) => void;
}) {
  const game = useGame();
  const t = useTranslations("admin.tournaments");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<TournamentFieldErrors>({});
  const [form, setForm] = useState<FormState>(emptyState());
  const [organizer, setOrganizer] = useState<{ id: number; name: string } | null>(null);

  useEffect(() => {
    if (open) {
      setForm(tournament ? stateFromTournament(tournament) : emptyState());
      setOrganizer(
        tournament?.organizerOrganizationId != null ? { id: tournament.organizerOrganizationId, name: tournament.organizerOrganizationName ?? "" } : null,
      );
      setFieldErrors({});
    }
  }, [open, tournament]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  function handleSubmit() {
    setFieldErrors({});
    startTransition(async () => {
      const result = tournament ? await updateTournament(game, tournament.id, form) : await createTournament(game, form);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors);
        return;
      }
      onOpenChange(false);
      router.refresh();
      toast.success(tournament ? t("updateSuccess") : t("createSuccess"));
      onSaved?.(result.id);
    });
  }

  const err = (field: keyof TournamentFieldErrors) => (fieldErrors[field] ? t(`error.${fieldErrors[field]}`) : undefined);

  const statusOptions = STATUS_VALUES.map((value) => ({ value, label: t(`status.${value}`) }));
  const pointTypeSelectOptions = [{ value: NONE, label: t("fieldPointTypeNone") }, ...pointTypeOptions.map((p) => ({ value: String(p.id), label: p.name }))];

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={tournament ? t("editTitle") : t("createTitle")}
      description={tournament ? t("editDescription") : t("createDescription")}
      submitLabel={isPending ? t("saving") : t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
      size="lg"
    >
      <AdminField label={t("fieldName")} htmlFor="tn-name" required error={err("name")}>
        <Input id="tn-name" value={form.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!fieldErrors.name} />
      </AdminField>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AdminField label={t("fieldRegion")} htmlFor="tn-region" error={err("region")}>
          <Input id="tn-region" value={form.region} onChange={(e) => set("region", e.target.value)} aria-invalid={!!fieldErrors.region} />
        </AdminField>
        <AdminField label={t("fieldCategory")} htmlFor="tn-category" error={err("category")}>
          <Input id="tn-category" value={form.category} onChange={(e) => set("category", e.target.value)} aria-invalid={!!fieldErrors.category} />
        </AdminField>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AdminField label={t("fieldStartDate")} htmlFor="tn-start-date" error={err("startDate")}>
          <DateInput id="tn-start-date" value={form.startDate} onChange={(v) => set("startDate", v)} aria-invalid={!!fieldErrors.startDate} />
        </AdminField>
        <AdminField label={t("fieldEndDate")} htmlFor="tn-end-date" error={err("endDate")}>
          <DateInput id="tn-end-date" value={form.endDate} onChange={(v) => set("endDate", v)} aria-invalid={!!fieldErrors.endDate} />
        </AdminField>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AdminField label={t("fieldStatus")} htmlFor="tn-status" required error={err("status")}>
          <AdminSelectField
            id="tn-status"
            searchable={false}
            invalid={!!fieldErrors.status}
            value={form.status}
            options={statusOptions}
            onValueChange={(v) => v && set("status", v)}
          />
        </AdminField>

        <AdminField label={t("fieldPointType")} htmlFor="tn-point-type" error={err("pointTypeId")}>
          <AdminSelectField
            id="tn-point-type"
            invalid={!!fieldErrors.pointTypeId}
            value={form.pointTypeId === null ? NONE : String(form.pointTypeId)}
            options={pointTypeSelectOptions}
            labels={{ search: t("fieldPointTypeSearch"), empty: t("fieldPointTypeNoResults") }}
            onValueChange={(v) => set("pointTypeId", v === NONE ? null : Number(v))}
          />
        </AdminField>
      </div>

      <AdminField label={t("fieldOrganizer")} htmlFor="tn-organizer" error={err("organizerOrganizationId")}>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <OrganizationPicker
              id="tn-organizer"
              invalid={!!fieldErrors.organizerOrganizationId}
              value={organizer}
              onChange={(org) => {
                setOrganizer(org);
                set("organizerOrganizationId", org?.id ?? null);
              }}
              placeholder={t("organizerPlaceholder")}
              searchPlaceholder={t("organizerSearchPlaceholder")}
              noResultsLabel={t("organizerNoResults")}
            />
          </div>
          {organizer && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setOrganizer(null);
                set("organizerOrganizationId", null);
              }}
            >
              {t("organizerClear")}
            </Button>
          )}
        </div>
      </AdminField>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AdminField label={t("fieldLocation")} htmlFor="tn-location" error={err("location")}>
          <Input id="tn-location" value={form.location} onChange={(e) => set("location", e.target.value)} aria-invalid={!!fieldErrors.location} />
        </AdminField>
        <AdminField label={t("fieldPrizePool")} htmlFor="tn-prize-pool" error={err("prizePool")}>
          <Input id="tn-prize-pool" value={form.prizePool} onChange={(e) => set("prizePool", e.target.value)} aria-invalid={!!fieldErrors.prizePool} />
        </AdminField>
      </div>

      <AdminField label={t("fieldDescription")} htmlFor="tn-description" error={err("description")}>
        <Textarea
          id="tn-description"
          rows={3}
          value={form.description}
          onChange={(e) => set("description", e.target.value)}
          aria-invalid={!!fieldErrors.description}
        />
      </AdminField>

      <AdminField label={t("fieldKeywords")} htmlFor="tn-keywords" error={err("keywords")} hint={t("keywordsHint")}>
        <TagsInput
          value={form.keywords}
          onChange={(keywords) => set("keywords", keywords)}
          placeholder={t("keywordsPlaceholder")}
          addLabel={t("keywordsAdd")}
          emptyLabel={t("keywordsEmpty")}
          removeLabel={t("keywordsRemove")}
          disabled={isPending}
          invalid={!!fieldErrors.keywords}
        />
      </AdminField>

      <AdminField label={t("fieldLiquipedia")} htmlFor="tn-liquipedia" error={err("liquipediaLink")}>
        <Input
          id="tn-liquipedia"
          type="url"
          value={form.liquipediaLink}
          placeholder="https://liquipedia.net/…"
          onChange={(e) => set("liquipediaLink", e.target.value)}
          aria-invalid={!!fieldErrors.liquipediaLink}
        />
      </AdminField>

      <AdminField label={t("fieldPlayerPovPhrase")} htmlFor="tn-pov-phrase" error={err("playerPovPhrase")}>
        <Input
          id="tn-pov-phrase"
          value={form.playerPovPhrase}
          onChange={(e) => set("playerPovPhrase", e.target.value)}
          aria-invalid={!!fieldErrors.playerPovPhrase}
        />
      </AdminField>

      <label className="flex w-fit cursor-pointer items-center gap-3 text-sm font-medium">
        <Switch checked={form.active} onCheckedChange={(checked) => set("active", checked)} />
        {t("fieldActive")}
      </label>

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <label className="flex w-fit cursor-pointer items-center gap-3 text-sm font-medium">
            <Switch checked={form.isOfficial} onCheckedChange={(checked) => set("isOfficial", checked)} aria-invalid={!!fieldErrors.isOfficial} />
            {t("fieldOfficial")}
          </label>
          <AdminInfoHint>{t("officialHint")}</AdminInfoHint>
        </div>
        {fieldErrors.isOfficial && (
          <p role="alert" className="text-sm text-destructive">
            {err("isOfficial")}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <span className="text-sm font-medium">{t("sectionSocials")}</span>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {SOCIAL_KEYS.map((key) => (
            <AdminField
              key={key}
              label={t(`socialLabels.${key}`)}
              htmlFor={`tn-social-${key}`}
              error={fieldErrors.socials?.[key] ? t(`error.${fieldErrors.socials[key]}`) : undefined}
            >
              <Input
                id={`tn-social-${key}`}
                value={form.socials[key] ?? ""}
                onChange={(e) => set("socials", { ...form.socials, [key]: e.target.value })}
                aria-invalid={!!fieldErrors.socials?.[key]}
              />
            </AdminField>
          ))}
        </div>
      </div>
    </AdminFormDialog>
  );
}
