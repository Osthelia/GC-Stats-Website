/**
 * GC-Stats - webhooks-panel
 *
 * Webhook endpoints of a partner API key, on its dashboard page.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Check, Copy, Eye, Pencil, Plus, RefreshCw, RotateCw, Send, Trash2, Webhook, X } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Checkbox } from "@osthelia/dashboard-ui/components/checkbox";
import { DataTable, SortHeader, type ColumnDef } from "@osthelia/dashboard-ui/components/data-table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@osthelia/dashboard-ui/components/dialog";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Switch } from "@osthelia/dashboard-ui/components/switch";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { TeamPicker } from "@/components/admin/team-picker";
import { FormattedDate } from "@/components/formatted-date";
import {
  createWebhookEndpoint,
  deleteWebhookEndpoint,
  redeliverWebhook,
  revealWebhookSecret,
  rotateWebhookSecret,
  searchWebhookTeams,
  sendWebhookTest,
  setWebhookEndpointActive,
  updateWebhookEndpoint,
  type WebhookFieldErrors,
  type WebhookSendResult,
} from "@/actions/webhooks";
import {
  ROSTER_WEBHOOK_EVENT,
  WEBHOOK_EVENTS,
  WEBHOOK_KINDS,
  WEBHOOK_LIMITS,
  WEBHOOK_OFFICIAL_FILTERS,
  type WebhookDeliveryView,
  type WebhookEndpointView,
  type WebhookEvent,
  type WebhookKeyScope,
  type WebhookKind,
  type WebhookOfficialFilter,
} from "@/lib/webhooks/shared";

type FormState = {
  kind: WebhookKind;
  url: string;
  description: string;
  events: WebhookEvent[];
  filterRegions: string[];
  filterTeams: { id: number; name: string }[];
  filterOfficial: WebhookOfficialFilter;
};

const EMPTY_FORM: FormState = {
  kind: "standard",
  url: "",
  description: "",
  events: [...WEBHOOK_EVENTS],
  filterRegions: [],
  filterTeams: [],
  filterOfficial: "all",
};

const DELIVERY_STATUS_VARIANT: Record<string, "success" | "warning" | "destructive"> = {
  success: "success",
  pending: "warning",
  failed: "destructive",
};

function SecretBox({ secret }: { secret: string }) {
  const t = useTranslations("dashboard.webhooks");
  const [copied, setCopied] = useState(false);
  async function handleCopy() {
    await navigator.clipboard.writeText(secret);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 overflow-x-auto rounded-lg border bg-muted px-3 py-2 font-mono text-xs">{secret}</code>
      <Button type="button" variant="outline" size="icon-sm" onClick={handleCopy} aria-label={t("copySecret")}>
        {copied ? <Check className="text-success" /> : <Copy />}
      </Button>
    </div>
  );
}

function EndpointDialog({
  scope,
  regions,
  editing,
  open,
  onOpenChange,
  onCreated,
}: {
  scope: WebhookKeyScope;
  regions: string[];
  editing: WebhookEndpointView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (secret: string) => void;
}) {
  const t = useTranslations("dashboard.webhooks");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<FormState>(
    editing
      ? {
          kind: editing.kind,
          url: editing.url,
          description: editing.description ?? "",
          events: editing.events,
          filterRegions: editing.filterRegions,
          filterTeams: editing.filterTeams,
          filterOfficial: editing.filterOfficial,
        }
      : EMPTY_FORM,
  );
  const [fieldErrors, setFieldErrors] = useState<WebhookFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  const err = (field: keyof WebhookFieldErrors) => (fieldErrors[field] ? t(`error.${field}.${fieldErrors[field]}`, { ...WEBHOOK_LIMITS }) : undefined);

  const discord = form.kind === "discord";

  function handleSubmit() {
    setFieldErrors({});
    setFormError(null);
    startTransition(async () => {
      const input = {
        kind: form.kind,
        url: form.url,
        description: form.description,
        events: discord ? [ROSTER_WEBHOOK_EVENT] : form.events,
        filterRegions: form.filterRegions,
        filterTeamIds: form.filterTeams.map((team) => team.id),
        filterOfficial: form.filterOfficial,
      };
      try {
        const result = editing ? await updateWebhookEndpoint(scope, editing.id, input) : await createWebhookEndpoint(scope, input);
        if (!result.ok) {
          if (result.fieldErrors) setFieldErrors(result.fieldErrors);
          setFormError(t(`error.${result.error}`, { max: WEBHOOK_LIMITS.endpointsPerAccount }));
          return;
        }
        toast.success(editing ? t("updated") : t("created"));
        onOpenChange(false);
        if (result.secret) onCreated(result.secret);
        router.refresh();
      } catch {
        setFormError(t("error.network"));
      }
    });
  }

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? t("editTitle") : t("addTitle")}
      description={t("dialogDescription")}
      submitLabel={isPending ? t("saving") : t("save")}
      cancelLabel={t("cancel")}
      onSubmit={handleSubmit}
      pending={isPending}
      size="lg"
    >
      <AdminField label={t("kind.label")} htmlFor="wh-kind" required error={err("kind")} hint={t(`kind.hint.${form.kind}`)}>
        <AdminSelectField
          id="wh-kind"
          options={WEBHOOK_KINDS.map((v) => ({ value: v, label: t(`kind.${v}`) }))}
          value={form.kind}
          disabled={!!editing}
          onValueChange={(v) => v && set("kind", v as WebhookKind)}
        />
      </AdminField>

      <AdminField label={t("url")} htmlFor="wh-url" required error={err("url")} hint={discord ? t("urlHintDiscord") : t("urlHint")}>
        <Input
          id="wh-url"
          value={form.url}
          onChange={(e) => set("url", e.target.value)}
          placeholder={discord ? "https://discord.com/api/webhooks/..." : "https://example.com/webhooks/gcs"}
          maxLength={WEBHOOK_LIMITS.urlMaxLength}
          aria-invalid={!!fieldErrors.url}
        />
      </AdminField>

      <AdminField label={t("descriptionLabel")} htmlFor="wh-description" error={err("description")}>
        <Input
          id="wh-description"
          value={form.description}
          onChange={(e) => set("description", e.target.value)}
          maxLength={WEBHOOK_LIMITS.descriptionMaxLength}
          aria-invalid={!!fieldErrors.description}
        />
      </AdminField>

      {!discord && (
        <AdminField label={t("events")} htmlFor="wh-events" required error={err("events")}>
          <div id="wh-events" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {WEBHOOK_EVENTS.map((event) => (
              <label
                key={event}
                className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors hover:bg-muted active:bg-muted/70"
              >
                <Checkbox checked={form.events.includes(event)} onCheckedChange={() => set("events", toggle(form.events, event))} />
                <span className="flex flex-col">
                  <span className="font-medium">{t(`event.${event}`)}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">{event}</span>
                </span>
              </label>
            ))}
          </div>
        </AdminField>
      )}

      <div className="flex flex-col gap-3 rounded-xl border p-3">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          {t("filtersTitle")}
          <AdminInfoHint>{t("filtersHint")}</AdminInfoHint>
        </p>

        {!discord && (
          <>
            <AdminField label={t("official.label")} htmlFor="wh-official" error={err("filterOfficial")}>
              <AdminSelectField
                id="wh-official"
                options={WEBHOOK_OFFICIAL_FILTERS.map((v) => ({ value: v, label: t(`official.${v}`) }))}
                value={form.filterOfficial}
                onValueChange={(v) => v && set("filterOfficial", v as WebhookOfficialFilter)}
              />
            </AdminField>

            <AdminField label={t("regions")} htmlFor="wh-regions" error={err("filterRegions")} hint={t("regionsHint")}>
              <div id="wh-regions" className="flex flex-wrap gap-1.5">
                {regions.map((region) => {
                  const on = form.filterRegions.includes(region);
                  return (
                    <Button
                      key={region}
                      type="button"
                      size="xs"
                      variant={on ? "default" : "outline"}
                      className="rounded-full"
                      aria-pressed={on}
                      onClick={() => set("filterRegions", toggle(form.filterRegions, region))}
                    >
                      {region}
                    </Button>
                  );
                })}
              </div>
            </AdminField>
          </>
        )}

        <AdminField label={t("teams")} htmlFor="wh-teams" error={err("filterTeamIds")} hint={t("teamsHint")}>
          <div className="flex flex-col gap-2">
            {form.filterTeams.length < WEBHOOK_LIMITS.filterTeams && (
              <TeamPicker
                id="wh-teams"
                value={null}
                onChange={(team) => team && !form.filterTeams.some((x) => x.id === team.id) && set("filterTeams", [...form.filterTeams, team])}
                placeholder={t("teamsPlaceholder")}
                searchPlaceholder={t("teamsSearch")}
                noResultsLabel={t("teamsNoResults")}
                search={searchWebhookTeams}
              />
            )}
            {form.filterTeams.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {form.filterTeams.map((team) => (
                  <Badge key={team.id} variant="secondary" className="gap-1 pr-1">
                    {team.name}
                    <button
                      type="button"
                      onClick={() =>
                        set(
                          "filterTeams",
                          form.filterTeams.filter((x) => x.id !== team.id),
                        )
                      }
                      aria-label={t("removeTeam", { name: team.name })}
                      className="rounded-sm p-0.5 transition-colors hover:bg-background/60 active:bg-background"
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </AdminField>
      </div>

      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
    </AdminFormDialog>
  );
}

export function WebhooksPanel({
  scope,
  endpoints,
  deliveries,
  regions,
  keyActive,
  partnerAccess,
  accountFull,
}: {
  scope: WebhookKeyScope;
  endpoints: WebhookEndpointView[];
  deliveries: WebhookDeliveryView[];
  regions: string[];
  keyActive: boolean;
  /** Without it nothing is sent, so nothing can be added, enabled, tested or redelivered. */
  partnerAccess: boolean;
  /** The cap counts the endpoints of every key of the account. */
  accountFull: boolean;
}) {
  const t = useTranslations("dashboard.webhooks");
  const router = useRouter();
  const [dialog, setDialog] = useState<{ editing: WebhookEndpointView | null } | null>(null);
  const [secret, setSecret] = useState<{ title: string; value: string } | null>(null);
  const [deleting, setDeleting] = useState<WebhookEndpointView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // The path of a Discord webhook URL is its secret token.
  const displayUrl = (e: WebhookEndpointView) => (e.kind === "discord" ? new URL(e.url).hostname : e.url);
  const endpointUrl = new Map(endpoints.map((e) => [e.id, displayUrl(e)]));

  async function run<T>(key: string, action: () => Promise<T>): Promise<T | null> {
    setBusy(key);
    try {
      return await action();
    } catch {
      toast.error(t("error.network"));
      return null;
    } finally {
      setBusy(null);
    }
  }

  function reportSend(result: WebhookSendResult | null) {
    if (!result) return;
    if (!result.ok) toast.error(t(`error.${result.error}`));
    else if (result.delivered) toast.success(t("testSuccess", { status: result.statusCode ?? 0 }));
    else toast.error(t("testFailed", { error: result.error ?? "-" }));
    router.refresh();
  }

  async function handleToggle(endpoint: WebhookEndpointView) {
    const result = await run(`toggle-${endpoint.id}`, () => setWebhookEndpointActive(scope, endpoint.id, !endpoint.isActive));
    if (result && !result.ok) toast.error(t(`error.${result.error}`));
    else if (result) router.refresh();
  }

  async function handleReveal(endpoint: WebhookEndpointView) {
    const result = await run(`reveal-${endpoint.id}`, () => revealWebhookSecret(scope, endpoint.id));
    if (result?.ok) setSecret({ title: t("secretTitle"), value: result.secret });
    else if (result) toast.error(t("error.notFound"));
  }

  async function handleRotate(endpoint: WebhookEndpointView) {
    const result = await run(`rotate-${endpoint.id}`, () => rotateWebhookSecret(scope, endpoint.id));
    if (result?.ok) setSecret({ title: t("secretRotatedTitle"), value: result.secret });
    else if (result) toast.error(t("error.notFound"));
  }

  async function handleDelete() {
    if (!deleting) return;
    const target = deleting;
    const result = await run(`delete-${target.id}`, () => deleteWebhookEndpoint(scope, target.id));
    setDeleting(null);
    if (result?.ok) {
      toast.success(t("deleted"));
      router.refresh();
    } else if (result) toast.error(t("error.notFound"));
  }

  const deliveryColumns = useMemo<ColumnDef<WebhookDeliveryView>[]>(
    () => [
      {
        id: "createdAt",
        accessorFn: (d) => new Date(d.createdAt).getTime(),
        header: ({ column }) => <SortHeader column={column}>{t("columnDate")}</SortHeader>,
        cell: ({ row }) => (
          <span className="text-xs whitespace-nowrap">
            <FormattedDate date={row.original.createdAt} mode="datetime" />
          </span>
        ),
      },
      {
        accessorKey: "eventType",
        header: ({ column }) => <SortHeader column={column}>{t("columnEvent")}</SortHeader>,
        cell: ({ row }) => (
          <span className="font-mono text-xs">
            {row.original.eventType}
            {row.original.entityId != null && <span className="text-muted-foreground"> #{row.original.entityId}</span>}
          </span>
        ),
      },
      {
        id: "endpoint",
        accessorFn: (d) => endpointUrl.get(d.endpointId) ?? "",
        header: ({ column }) => <SortHeader column={column}>{t("columnEndpoint")}</SortHeader>,
        cell: ({ row }) => (
          <span className="block max-w-[220px] truncate font-mono text-xs text-muted-foreground">{endpointUrl.get(row.original.endpointId) ?? "-"}</span>
        ),
      },
      {
        accessorKey: "status",
        header: ({ column }) => <SortHeader column={column}>{t("columnStatus")}</SortHeader>,
        cell: ({ row }) => {
          const d = row.original;
          return (
            <span className="flex items-center gap-1.5">
              <Badge variant={DELIVERY_STATUS_VARIANT[d.status] ?? "secondary"}>{t(`status.${d.status}`)}</Badge>
              {(d.lastStatusCode != null || d.lastError) && d.status !== "success" && (
                <span className="text-xs text-muted-foreground">{d.lastError ?? d.lastStatusCode}</span>
              )}
            </span>
          );
        },
      },
      {
        accessorKey: "attempts",
        header: ({ column }) => <SortHeader column={column}>{t("columnAttempts")}</SortHeader>,
        cell: ({ row }) => <span className="text-xs tabular-nums">{row.original.attempts}</span>,
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => {
          const d = row.original;
          if (d.status === "pending") return null;
          return (
            <div className="flex justify-end">
              <Button
                variant="ghost"
                size="xs"
                onClick={async () => reportSend(await run(`redeliver-${d.id}`, () => redeliverWebhook(scope, d.id)))}
                disabled={!partnerAccess || busy === `redeliver-${d.id}`}
              >
                {busy === `redeliver-${d.id}` ? <Spinner /> : <RotateCw />}
                {t("redeliver")}
              </Button>
            </div>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run and reportSend only close over stable setters and the router
    [t, busy, scope, endpoints, partnerAccess],
  );

  return (
    <>
      <AdminSectionCard
        title={
          <span className="flex items-center gap-2">
            <Webhook className="size-4" />
            {t("title")}
            <AdminInfoHint>{t("description")}</AdminInfoHint>
          </span>
        }
        actions={
          <>
            <Button variant="outline" size="icon-sm" onClick={() => router.refresh()} aria-label={t("refresh")}>
              <RefreshCw />
            </Button>
            <Button size="sm" onClick={() => setDialog({ editing: null })} disabled={!keyActive || !partnerAccess || accountFull}>
              <Plus />
              {t("add")}
            </Button>
          </>
        }
        contentClassName="flex flex-col gap-6"
      >
        {!keyActive && <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">{t("keyInactive")}</p>}
        {!partnerAccess && <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">{t("error.noPartnerAccess")}</p>}

        {endpoints.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="flex flex-col gap-3">
            {endpoints.map((endpoint) => (
              <div key={endpoint.id} className="flex flex-col gap-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2">
                      <Badge variant="secondary">{t(`kind.${endpoint.kind}`)}</Badge>
                      <span className="truncate font-mono text-sm">{displayUrl(endpoint)}</span>
                    </p>
                    {endpoint.description && <p className="text-xs text-muted-foreground">{endpoint.description}</p>}
                    {endpoint.disabledReason === "failing" && !endpoint.isActive && <p className="mt-1 text-xs text-destructive">{t("disabledFailing")}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    {busy === `toggle-${endpoint.id}` && <Spinner />}
                    <span className="text-xs text-muted-foreground">{endpoint.isActive ? t("active") : t("inactive")}</span>
                    <Switch
                      checked={endpoint.isActive}
                      onCheckedChange={() => handleToggle(endpoint)}
                      disabled={busy === `toggle-${endpoint.id}`}
                      aria-label={t("toggle")}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {endpoint.events.map((event) => (
                    <Badge key={event} variant="outline" className="font-mono text-[11px]">
                      {event}
                    </Badge>
                  ))}
                </div>

                <dl className="grid grid-cols-1 gap-1 text-xs text-muted-foreground sm:grid-cols-3">
                  {endpoint.kind !== "discord" && (
                    <>
                      <div>
                        <dt className="inline font-medium text-foreground">{t("official.label")}: </dt>
                        <dd className="inline">{t(`official.${endpoint.filterOfficial}`)}</dd>
                      </div>
                      <div>
                        <dt className="inline font-medium text-foreground">{t("regions")}: </dt>
                        <dd className="inline">{endpoint.filterRegions.length ? endpoint.filterRegions.join(", ") : t("any")}</dd>
                      </div>
                    </>
                  )}
                  <div>
                    <dt className="inline font-medium text-foreground">{t("teams")}: </dt>
                    <dd className="inline">{endpoint.filterTeams.length ? endpoint.filterTeams.map((team) => team.name).join(", ") : t("any")}</dd>
                  </div>
                </dl>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => reportSend(await run(`test-${endpoint.id}`, () => sendWebhookTest(scope, endpoint.id)))}
                    disabled={!partnerAccess || busy === `test-${endpoint.id}`}
                  >
                    {busy === `test-${endpoint.id}` ? <Spinner /> : <Send />}
                    {busy === `test-${endpoint.id}` ? t("testing") : t("test")}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setDialog({ editing: endpoint })}>
                    <Pencil />
                    {t("edit")}
                  </Button>
                  {endpoint.kind !== "discord" && (
                    <>
                      <Button variant="outline" size="sm" onClick={() => handleReveal(endpoint)} disabled={busy === `reveal-${endpoint.id}`}>
                        {busy === `reveal-${endpoint.id}` ? <Spinner /> : <Eye />}
                        {t("showSecret")}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => handleRotate(endpoint)} disabled={busy === `rotate-${endpoint.id}`}>
                        {busy === `rotate-${endpoint.id}` ? <Spinner /> : <RotateCw />}
                        {t("rotateSecret")}
                      </Button>
                    </>
                  )}
                  <Button variant="destructive" size="sm" onClick={() => setDeleting(endpoint)}>
                    <Trash2 />
                    {t("delete")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </AdminSectionCard>

      <AdminSectionCard title={t("deliveriesTitle")} flush>
        <DataTable columns={deliveryColumns} data={deliveries} getRowId={(d) => String(d.id)} empty={t("deliveriesEmpty")} />
      </AdminSectionCard>

      {dialog && (
        <EndpointDialog
          key={dialog.editing?.id ?? "new"}
          scope={scope}
          regions={regions}
          editing={dialog.editing}
          open
          onOpenChange={(open) => !open && setDialog(null)}
          onCreated={(value) => setSecret({ title: t("secretCreatedTitle"), value })}
        />
      )}

      <Dialog open={!!secret} onOpenChange={(open) => !open && setSecret(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{secret?.title}</DialogTitle>
            <DialogDescription>{t("secretDescription")}</DialogDescription>
          </DialogHeader>
          {secret && <SecretBox secret={secret.value} />}
          <DialogFooter>
            <Button onClick={() => setSecret(null)}>{t("close")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AdminConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteTitle")}
        description={t("deleteDescription", { url: deleting ? displayUrl(deleting) : "" })}
        confirmLabel={t("delete")}
        cancelLabel={t("cancel")}
        onConfirm={handleDelete}
        pending={busy?.startsWith("delete-") ?? false}
        destructive
      />
    </>
  );
}
