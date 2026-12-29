/**
 * GC-Stats - twitch-bot-panel
 *
 * Dashboard of the Twitch chat bot for the user's own channel: adding the bot,
 * its settings, the built-in commands and the custom ones.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Braces, Eye, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { localeDisplay, routing, type AppLocale } from "@/i18n/routing";
import { GAMES, type GameSlug } from "@gc-stats/db/game";
import { Badge } from "@osthelia/dashboard-ui/components/badge";
import { Button } from "@osthelia/dashboard-ui/components/button";
import { Input } from "@osthelia/dashboard-ui/components/input";
import { Spinner } from "@osthelia/dashboard-ui/components/spinner";
import { Switch } from "@osthelia/dashboard-ui/components/switch";
import { Textarea } from "@osthelia/dashboard-ui/components/textarea";
import { AdminConfirmDialog } from "@/components/admin/admin-confirm-dialog";
import { AdminField } from "@/components/admin/admin-field";
import { AdminFormDialog } from "@/components/admin/admin-form-dialog";
import { AdminInfoHint } from "@/components/admin/admin-info-hint";
import { AdminSectionCard } from "@/components/admin/admin-section-card";
import { AdminSelectField } from "@/components/admin/admin-select-field";
import { PersonPicker } from "@/components/admin/person-picker";
import { TeamPicker } from "@/components/admin/team-picker";
import { VariablePickerDialog, type VariableCategory } from "@/components/dashboard/variable-picker-dialog";
import { TwitchIcon } from "@/components/icons/brand-icons";
import { TIMEZONE_IDS } from "@/lib/timezones";
import {
  deleteTwitchBotCustomCommand,
  previewTwitchBotCommand,
  removeTwitchBot,
  saveTwitchBotCommand,
  saveTwitchBotCustomCommand,
  saveTwitchBotSettings,
  searchTwitchBotPlayers,
  searchTwitchBotTeams,
  type TwitchActionResult,
} from "@/actions/twitch-bot";
import {
  BOT_MODES,
  BUILTIN_COMMANDS,
  COMMAND_TEXTS,
  CUSTOM_BASE_VARIABLES,
  MATCH_FIELDS,
  MATCH_SLOTS,
  NAME_SOURCES,
  textsField,
  TWITCH_BOT_LIMITS,
  type BotMode,
  type BuiltinCommand,
  type BuiltinCommandSettings,
  type CommandsSettings,
  type CommandTextKey,
  type FieldErrors,
  type NameSource,
} from "@/lib/twitch-bot/shared";

type CustomCommand = { id: number; name: string; response: string; isEnabled: boolean };

type Channel = {
  login: string;
  connection: "listening" | "pending" | "off";
  revoked: boolean;
  game: string | null;
  /** Chosen team, null = automatic detection. */
  teamId: number | null;
  team: { id: number; name: string } | null;
  mode: BotMode;
  /** Chosen player, null = automatic detection. */
  personId: number | null;
  player: { id: number; handle: string; countryCode?: string | null; secondaryCountryCode?: string | null } | null;
  nameSource: NameSource;
  sharedChatSourceOnly: boolean;
  prefix: string;
  locale: string;
  timezone: string;
  cooldownSeconds: number;
  isEnabled: boolean;
  commands: CommandsSettings;
  customCommands: CustomCommand[];
};

type DefaultTexts = Record<BuiltinCommand, Partial<Record<CommandTextKey, string>>>;

const OUTCOMES = ["added", "botAuthorized", "denied", "failed", "wrongAccount", "subscribeFailed", "unavailable"];
const SUCCESS_OUTCOMES = ["added", "botAuthorized"];
const GAME_NAMES: Record<GameSlug, string> = { valorant: "VALORANT", lol: "League of Legends" };

/** Text of a command with the button inserting a variable at the cursor. */
function VariableField({
  id,
  label,
  required,
  error,
  rows,
  placeholder,
  value,
  categories,
  onChange,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  rows: number;
  placeholder?: string;
  value: string;
  categories: VariableCategory[];
  onChange: (value: string) => void;
}) {
  const t = useTranslations("dashboard.twitch.variables");
  const [open, setOpen] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  function insert(key: string) {
    const start = area.current?.selectionStart ?? value.length;
    const end = area.current?.selectionEnd ?? start;
    // An empty field starts from its default text, so inserting does not replace the whole sentence.
    const current = value || placeholder || "";
    const at = value ? start : current.length;
    const token = `{${key}}`;
    const next = `${current.slice(0, at)}${token}${current.slice(value ? end : at)}`;
    // Cutting the text would leave half a variable.
    if (next.length > TWITCH_BOT_LIMITS.text) {
      toast.error(t("tooLong"));
      return;
    }
    onChange(next);
    // Waits for the picker to close, which gives the focus back to its button.
    setTimeout(() => {
      area.current?.focus();
      area.current?.setSelectionRange(at + token.length, at + token.length);
    }, 150);
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <AdminField className="w-full" label={label} htmlFor={id} required={required} error={error}>
        <Textarea
          ref={area}
          id={id}
          rows={rows}
          maxLength={TWITCH_BOT_LIMITS.text}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </AdminField>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Braces />
        {t("insert")}
      </Button>
      <VariablePickerDialog open={open} onOpenChange={setOpen} title={t("insert")} description={t("hint")} categories={categories} onPick={insert} />
    </div>
  );
}

/** Runs a server action, keeping the field errors it returns and showing everything else in a toast. */
function useSave() {
  const t = useTranslations("dashboard.twitch");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errors, setErrors] = useState<FieldErrors>({});

  function run(action: () => Promise<TwitchActionResult>, success: string, onDone?: () => void) {
    setErrors({});
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) {
          toast.success(success);
          onDone?.();
          router.refresh();
          return;
        }
        setErrors(result.fieldErrors ?? {});
        toast.error(t(`error.${result.error}`, { max: TWITCH_BOT_LIMITS.customCommands }));
      } catch {
        toast.error(t("error.network"));
      }
    });
  }

  const error = (field: string) => {
    const e = errors[field];
    return e ? t(`fieldError.${e.code}`, { variable: e.variable ?? "" }) : undefined;
  };

  return { isPending, run, error };
}

function SettingsCard({ channel, games }: { channel: Channel; games: GameSlug[] }) {
  const t = useTranslations("dashboard.twitch");
  const { isPending, run, error } = useSave();
  const [form, setForm] = useState({
    game: (games.find((g) => g === channel.game) ?? games[0] ?? GAMES[0]) as GameSlug,
    // The detected team is not a choice: empty means automatic detection. A chosen team that
    // cannot be shown keeps its id, so saving does not silently drop it.
    team: channel.teamId === null ? null : (channel.team ?? { id: channel.teamId, name: t("settings.teamUnavailable") }),
    mode: channel.mode,
    player: channel.personId === null ? null : (channel.player ?? { id: channel.personId, handle: t("settings.playerUnavailable") }),
    nameSource: channel.nameSource,
    sharedChatSourceOnly: channel.sharedChatSourceOnly,
    prefix: channel.prefix,
    locale: channel.locale,
    timezone: channel.timezone,
    cooldownSeconds: String(channel.cooldownSeconds),
    isEnabled: channel.isEnabled,
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  const unavailable = channel.teamId !== null && !channel.team && form.team?.id === channel.teamId;
  const teamError = error("teamId") ?? (unavailable ? t("settings.teamUnavailable") : undefined);
  const detected =
    channel.mode === "team" && channel.teamId === null && !form.team
      ? channel.team
        ? t("settings.detected", { team: channel.team.name })
        : t("settings.notDetected")
      : null;

  const playerUnavailable = channel.mode === "player" && channel.personId !== null && !channel.player && form.player?.id === channel.personId;
  const playerError = error("personId") ?? (playerUnavailable ? t("settings.playerUnavailable") : undefined);
  // Only known once the saved mode is "player".
  const detectedPlayer =
    channel.mode === "player" && channel.personId === null && !form.player
      ? channel.player
        ? t("settings.playerDetected", { player: channel.player.handle })
        : t("settings.playerNotDetected")
      : null;

  return (
    <AdminSectionCard title={t("settings.title")}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () =>
              saveTwitchBotSettings({
                game: form.game,
                teamId: form.team?.id ?? null,
                mode: form.mode,
                personId: form.player?.id ?? null,
                nameSource: form.nameSource,
                sharedChatSourceOnly: form.sharedChatSourceOnly,
                prefix: form.prefix,
                locale: form.locale,
                timezone: form.timezone,
                cooldownSeconds: form.cooldownSeconds.trim() ? Number(form.cooldownSeconds) : null,
                isEnabled: form.isEnabled,
              }),
            t("saved"),
          );
        }}
      >
        <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
          <Switch checked={form.isEnabled} onCheckedChange={(v) => set("isEnabled", v)} />
          {t("settings.enabled")}
        </label>
        <div className="flex items-center gap-3 text-sm font-medium">
          <label className="flex cursor-pointer items-center gap-3">
            <Switch checked={form.sharedChatSourceOnly} onCheckedChange={(v) => set("sharedChatSourceOnly", v)} />
            {t("settings.sharedChat")}
          </label>
          <AdminInfoHint>{t("settings.sharedChatHint")}</AdminInfoHint>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label={t("settings.game")} htmlFor="tw-game" required error={error("game")}>
            <AdminSelectField
              id="tw-game"
              options={games.map((g) => ({ value: g, label: GAME_NAMES[g] }))}
              value={form.game}
              onValueChange={(v) =>
                v &&
                setForm((prev) => ({ ...prev, game: v as GameSlug, team: v === prev.game ? prev.team : null, player: v === prev.game ? prev.player : null }))
              }
            />
          </AdminField>

          <AdminField label={t("settings.mode")} htmlFor="tw-mode" required error={error("mode")} hint={t("settings.modeHint")}>
            <AdminSelectField
              id="tw-mode"
              options={BOT_MODES.map((m) => ({ value: m, label: t(`settings.modes.${m}`) }))}
              value={form.mode}
              onValueChange={(v) => v && set("mode", v as BotMode)}
            />
          </AdminField>

          {form.mode === "player" ? (
            <AdminField
              label={t("settings.player")}
              htmlFor="tw-player"
              error={playerError}
              hint={[t("settings.playerHint"), detectedPlayer].filter(Boolean).join(" ")}
            >
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <PersonPicker
                    key={form.game}
                    id="tw-player"
                    value={form.player}
                    onChange={(player) => set("player", player)}
                    placeholder={t("settings.teamPlaceholder")}
                    searchPlaceholder={t("settings.playerSearch")}
                    noResultsLabel={t("settings.playerNoResults")}
                    search={(query) => searchTwitchBotPlayers(form.game, query)}
                    invalid={!!playerError}
                  />
                </div>
                {form.player && (
                  <Button type="button" variant="outline" size="icon" onClick={() => set("player", null)} aria-label={t("settings.playerClear")}>
                    <X />
                  </Button>
                )}
              </div>
            </AdminField>
          ) : (
            <AdminField label={t("settings.team")} htmlFor="tw-team" error={teamError} hint={[t("settings.teamHint"), detected].filter(Boolean).join(" ")}>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <TeamPicker
                    key={form.game}
                    id="tw-team"
                    value={form.team}
                    onChange={(team) => set("team", team)}
                    placeholder={t("settings.teamPlaceholder")}
                    searchPlaceholder={t("settings.teamSearch")}
                    noResultsLabel={t("settings.teamNoResults")}
                    search={(query) => searchTwitchBotTeams(form.game, query)}
                    invalid={!!teamError}
                  />
                </div>
                {form.team && (
                  <Button type="button" variant="outline" size="icon" onClick={() => set("team", null)} aria-label={t("settings.teamClear")}>
                    <X />
                  </Button>
                )}
              </div>
            </AdminField>
          )}

          <AdminField label={t("settings.nameSource")} htmlFor="tw-name-source" required error={error("nameSource")} hint={t("settings.nameSourceHint")}>
            <AdminSelectField
              id="tw-name-source"
              options={NAME_SOURCES.map((s) => ({ value: s, label: t(`settings.nameSources.${s}`) }))}
              value={form.nameSource}
              onValueChange={(v) => v && set("nameSource", v as NameSource)}
            />
          </AdminField>

          <AdminField label={t("settings.prefix")} htmlFor="tw-prefix" required error={error("prefix")} hint={t("settings.prefixHint")}>
            <Input id="tw-prefix" value={form.prefix} maxLength={TWITCH_BOT_LIMITS.prefix} onChange={(e) => set("prefix", e.target.value)} />
          </AdminField>

          <AdminField label={t("settings.cooldown")} htmlFor="tw-cooldown" required error={error("cooldownSeconds")} hint={t("settings.cooldownHint")}>
            <Input
              id="tw-cooldown"
              type="number"
              min={0}
              max={TWITCH_BOT_LIMITS.cooldown}
              value={form.cooldownSeconds}
              onChange={(e) => set("cooldownSeconds", e.target.value)}
            />
          </AdminField>

          <AdminField label={t("settings.language")} htmlFor="tw-locale" required error={error("locale")}>
            <AdminSelectField
              id="tw-locale"
              options={routing.locales.map((l) => ({ value: l, label: `${localeDisplay[l as AppLocale].flag} ${localeDisplay[l as AppLocale].name}` }))}
              value={form.locale}
              onValueChange={(v) => v && set("locale", v)}
            />
          </AdminField>

          <AdminField label={t("settings.timezone")} htmlFor="tw-timezone" required error={error("timezone")}>
            <AdminSelectField
              id="tw-timezone"
              searchable
              options={TIMEZONE_IDS.map((zone) => ({ value: zone, label: zone.replaceAll("_", " ") }))}
              value={form.timezone}
              onValueChange={(v) => v && set("timezone", v)}
            />
          </AdminField>
        </div>

        <Button type="submit" className="self-start" disabled={isPending}>
          {isPending && <Spinner />}
          {t("save")}
        </Button>
      </form>
    </AdminSectionCard>
  );
}

const commandTitleKey = (command: BuiltinCommand, mode: BotMode) =>
  command === "team" && mode === "player" ? ("command.team.playerTitle" as const) : (`command.${command}.title` as const);

function BuiltinDialog({
  mode,
  command,
  settings,
  defaults,
  onClose,
}: {
  mode: BotMode;
  command: BuiltinCommand;
  settings: BuiltinCommandSettings;
  defaults: Partial<Record<CommandTextKey, string>>;
  onClose: () => void;
}) {
  const t = useTranslations("dashboard.twitch");
  const { isPending, run, error } = useSave();
  const [form, setForm] = useState(settings);
  const categoriesOf = (variables: readonly string[]): VariableCategory[] => [
    {
      key: "general",
      label: t("variables.general"),
      sections: [{ key: "all", options: variables.map((v) => ({ key: v, label: t(`variables.name.${v}` as "variables.name.team") })) }],
    },
  ];
  const texts = Object.entries(COMMAND_TEXTS[command]) as [CommandTextKey, readonly string[]][];
  // Only the texts of the current mode are edited, the other ones are sent back untouched.
  const field = textsField(mode);

  return (
    <AdminFormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(commandTitleKey(command, mode))}
      description={t("command.dialogDescription")}
      submitLabel={t("save")}
      cancelLabel={t("cancel")}
      onSubmit={() => run(() => saveTwitchBotCommand(command, form), t("saved"), onClose)}
      pending={isPending}
      size="lg"
    >
      <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
        <Switch checked={form.enabled} onCheckedChange={(enabled) => setForm({ ...form, enabled })} />
        {t("command.enabled")}
      </label>

      <AdminField label={t("command.name")} htmlFor="tw-name" required error={error("name")}>
        <Input id="tw-name" value={form.name} maxLength={TWITCH_BOT_LIMITS.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </AdminField>

      {command === "team" ? (
        <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
          <Switch checked={form.includeStaff} onCheckedChange={(includeStaff) => setForm({ ...form, includeStaff })} />
          {t("command.includeStaff")}
        </label>
      ) : (
        <AdminField label={t("command.count")} htmlFor="tw-count" required error={error("count")}>
          <AdminSelectField
            id="tw-count"
            options={Array.from({ length: TWITCH_BOT_LIMITS.count }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
            value={String(form.count)}
            onValueChange={(v) => v && setForm({ ...form, count: Number(v) })}
          />
        </AdminField>
      )}

      {texts.map(([key, variables]) => (
        <VariableField
          key={key}
          id={`tw-${key}`}
          label={t(`command.text.${key}`)}
          error={error(mode === "player" ? `playerTexts.${key}` : key)}
          rows={2}
          placeholder={defaults[key]}
          value={form[field][key] ?? ""}
          categories={categoriesOf(variables)}
          onChange={(value) => setForm((prev) => ({ ...prev, [field]: { ...prev[field], [key]: value || null } }))}
        />
      ))}
    </AdminFormDialog>
  );
}

function BuiltinCommandsCard({ channel, defaultTexts }: { channel: Channel; defaultTexts: DefaultTexts }) {
  const t = useTranslations("dashboard.twitch");
  const [editing, setEditing] = useState<BuiltinCommand | null>(null);
  const [previewing, setPreviewing] = useState<BuiltinCommand | null>(null);
  const [previews, setPreviews] = useState<Partial<Record<BuiltinCommand, string>>>({});

  async function handlePreview(command: BuiltinCommand) {
    setPreviewing(command);
    try {
      const text = await previewTwitchBotCommand(command);
      if (text === null) toast.error(t("error.rateLimited"));
      else setPreviews((prev) => ({ ...prev, [command]: text }));
    } catch {
      toast.error(t("error.network"));
    } finally {
      setPreviewing(null);
    }
  }

  return (
    <AdminSectionCard title={t("command.title")} contentClassName="flex flex-col gap-3">
      {BUILTIN_COMMANDS.map((command) => {
        const settings = channel.commands[command];
        return (
          <div key={command} className="flex flex-col gap-2 rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-mono text-sm font-medium">
                  {channel.prefix}
                  {settings.name}
                  {!settings.enabled && <Badge variant="outline">{t("command.disabled")}</Badge>}
                </p>
                <p className="text-xs text-muted-foreground">{t(commandTitleKey(command, channel.mode))}</p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => handlePreview(command)} disabled={previewing === command}>
                  {previewing === command ? <Spinner /> : <Eye />}
                  {t("command.preview")}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setEditing(command)}>
                  <Pencil />
                  {t("edit")}
                </Button>
              </div>
            </div>
            {previews[command] && <p className="rounded-lg bg-muted px-3 py-2 text-sm break-words">{previews[command]}</p>}
          </div>
        );
      })}

      {editing && (
        <BuiltinDialog
          key={editing}
          mode={channel.mode}
          command={editing}
          settings={channel.commands[editing]}
          defaults={defaultTexts[editing]}
          onClose={() => {
            setPreviews((prev) => ({ ...prev, [editing]: undefined }));
            setEditing(null);
          }}
        />
      )}
    </AdminSectionCard>
  );
}

function CustomDialog({ editing, onClose }: { editing: CustomCommand | null; onClose: () => void }) {
  const t = useTranslations("dashboard.twitch");
  const { isPending, run, error } = useSave();
  const option = (key: string, name: string) => ({ key, label: t(`variables.name.${name}` as "variables.name.team") });
  const categories: VariableCategory[] = [
    { key: "general", label: t("variables.general"), sections: [{ key: "all", options: CUSTOM_BASE_VARIABLES.map((v) => option(v, v)) }] },
    ...MATCH_SLOTS.map((slot) => ({
      key: slot,
      label: t(`variables.${slot}`),
      sections: Array.from({ length: TWITCH_BOT_LIMITS.count }, (_, i) => ({
        key: `${slot}${i + 1}`,
        options: MATCH_FIELDS.map((field) => option(`${slot}${i + 1}-${field}`, field)),
      })),
    })),
  ];
  const [form, setForm] = useState({ name: editing?.name ?? "", response: editing?.response ?? "", isEnabled: editing?.isEnabled ?? true });

  return (
    <AdminFormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={editing ? t("custom.editTitle") : t("custom.addTitle")}
      submitLabel={t("save")}
      cancelLabel={t("cancel")}
      onSubmit={() => run(() => saveTwitchBotCustomCommand(editing?.id ?? null, form), t("saved"), onClose)}
      pending={isPending}
      size="lg"
    >
      <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
        <Switch checked={form.isEnabled} onCheckedChange={(isEnabled) => setForm({ ...form, isEnabled })} />
        {t("command.enabled")}
      </label>
      <AdminField label={t("command.name")} htmlFor="tw-custom-name" required error={error("name")}>
        <Input id="tw-custom-name" value={form.name} maxLength={TWITCH_BOT_LIMITS.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </AdminField>
      <VariableField
        id="tw-custom-response"
        label={t("custom.response")}
        required
        error={error("response")}
        rows={3}
        value={form.response}
        categories={categories}
        onChange={(response) => setForm((prev) => ({ ...prev, response }))}
      />
    </AdminFormDialog>
  );
}

function CustomCommandsCard({ channel }: { channel: Channel }) {
  const t = useTranslations("dashboard.twitch");
  const { isPending, run } = useSave();
  const [dialog, setDialog] = useState<{ editing: CustomCommand | null } | null>(null);
  const [deleting, setDeleting] = useState<CustomCommand | null>(null);

  return (
    <AdminSectionCard
      title={t("custom.title")}
      actions={
        <Button size="sm" onClick={() => setDialog({ editing: null })} disabled={channel.customCommands.length >= TWITCH_BOT_LIMITS.customCommands}>
          <Plus />
          {t("custom.add")}
        </Button>
      }
      contentClassName="flex flex-col gap-3"
    >
      {channel.customCommands.length === 0 && <p className="text-sm text-muted-foreground">{t("custom.empty")}</p>}
      {channel.customCommands.map((command) => (
        <div key={command.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 font-mono text-sm font-medium">
              {channel.prefix}
              {command.name}
              {!command.isEnabled && <Badge variant="outline">{t("command.disabled")}</Badge>}
            </p>
            <p className="truncate text-xs text-muted-foreground">{command.response}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setDialog({ editing: command })}>
              <Pencil />
              {t("edit")}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setDeleting(command)}>
              <Trash2 />
              {t("delete")}
            </Button>
          </div>
        </div>
      ))}

      {dialog && <CustomDialog key={dialog.editing?.id ?? "new"} editing={dialog.editing} onClose={() => setDialog(null)} />}

      <AdminConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("custom.deleteTitle")}
        description={t("custom.deleteDescription")}
        confirmLabel={t("delete")}
        cancelLabel={t("cancel")}
        onConfirm={() =>
          deleting &&
          run(
            () => deleteTwitchBotCustomCommand(deleting.id),
            t("custom.deleted"),
            () => setDeleting(null),
          )
        }
        pending={isPending}
        destructive
      />
    </AdminSectionCard>
  );
}

export function TwitchBotPanel({
  outcome,
  configured,
  games,
  defaultTexts,
  channel,
}: {
  outcome: string | null;
  configured: boolean;
  games: GameSlug[];
  defaultTexts: DefaultTexts;
  channel: Channel | null;
}) {
  const t = useTranslations("dashboard.twitch");
  const locale = useLocale();
  const { isPending, run } = useSave();
  const [removing, setRemoving] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const connectHref = `/api/twitch-bot/connect?locale=${locale}`;

  // A full page load, the route redirects to Twitch.
  const connectButton = (label: string, variant: "default" | "outline") => (
    <Button size="sm" variant={variant} asChild>
      <a href={connectHref} onClick={() => setConnecting(true)}>
        {connecting ? <Spinner /> : <TwitchIcon className="size-4" />}
        {label}
      </a>
    </Button>
  );

  return (
    <>
      {/* "added" is not announced while the badge says the bot is not listening yet. */}
      {outcome && OUTCOMES.includes(outcome) && !(outcome === "added" && channel && channel.connection !== "listening") && (
        <p
          role="status"
          className={`rounded-lg border px-3 py-2 text-sm ${SUCCESS_OUTCOMES.includes(outcome) ? "border-primary/40 bg-primary/10" : "border-warning/40 bg-warning/10 text-warning"}`}
        >
          {t(`outcome.${outcome}` as "outcome.added")}
        </p>
      )}

      {!channel ? (
        <AdminSectionCard title={t("add.title")} contentClassName="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">{configured ? t("add.body") : t("outcome.unavailable")}</p>
          {configured && connectButton(t("add.button"), "default")}
        </AdminSectionCard>
      ) : (
        <>
          <AdminSectionCard title={`twitch.tv/${channel.login}`} contentClassName="flex flex-col items-start gap-3">
            <Badge variant={channel.connection === "listening" && channel.isEnabled ? "default" : "outline"}>
              {channel.connection === "pending"
                ? t("status.pending")
                : channel.connection === "off"
                  ? t(channel.revoked ? "status.revoked" : "status.notListening")
                  : t(channel.isEnabled ? "status.active" : "status.paused")}
            </Badge>
            <p className="text-sm text-muted-foreground">{t("status.modHint")}</p>
            <div className="flex flex-wrap gap-2">
              {configured && connectButton(t("status.reconnect"), channel.connection === "listening" ? "outline" : "default")}
              <Button size="sm" variant="outline" onClick={() => setRemoving(true)}>
                <Trash2 />
                {t("status.remove")}
              </Button>
            </div>
          </AdminSectionCard>

          <SettingsCard channel={channel} games={games} />
          <BuiltinCommandsCard channel={channel} defaultTexts={defaultTexts} />
          <CustomCommandsCard channel={channel} />

          <AdminConfirmDialog
            open={removing}
            onOpenChange={setRemoving}
            title={t("status.removeTitle")}
            description={t("status.removeDescription")}
            confirmLabel={t("status.remove")}
            cancelLabel={t("cancel")}
            onConfirm={() => run(removeTwitchBot, t("status.removed"), () => setRemoving(false))}
            pending={isPending}
            destructive
          />
        </>
      )}
    </>
  );
}
