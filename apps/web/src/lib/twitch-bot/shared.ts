/**
 * GC-Stats - shared
 *
 * Settings of the Twitch chat bot shared by the dashboard and the server:
 * built-in commands, their variables, validation and text rendering. Pure.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

export const BOT_MODES = ["team", "player"] as const;
export type BotMode = (typeof BOT_MODES)[number];
export const NAME_SOURCES = ["twitch", "gcs"] as const;
export type NameSource = (typeof NAME_SOURCES)[number];

export const BUILTIN_COMMANDS = ["team", "match", "results"] as const;
export type BuiltinCommand = (typeof BUILTIN_COMMANDS)[number];

export const TWITCH_BOT_LIMITS = {
  prefix: 3,
  name: 25,
  text: 400,
  // Hard limit of a Twitch chat message.
  message: 500,
  count: 5,
  cooldown: 300,
  customCommands: 50,
} as const;

/** Text fields of each built-in command, each one with the variables it accepts. */
export const COMMAND_TEXTS = {
  team: {
    message: ["team", "list", "user", "channel"],
    item: ["player", "role"],
    empty: ["team", "user", "channel"],
  },
  match: {
    message: ["team", "list", "user", "channel"],
    item: ["team", "opponent", "date", "event", "stage", "format"],
    liveItem: ["team", "opponent", "score", "event", "stage", "format"],
    empty: ["team", "user", "channel"],
  },
  results: {
    message: ["team", "list", "user", "channel"],
    item: ["team", "opponent", "result", "score", "date", "event", "stage", "format"],
    empty: ["team", "user", "channel"],
  },
} as const satisfies Record<BuiltinCommand, Record<string, readonly string[]>>;

export const CUSTOM_BASE_VARIABLES = ["user", "channel", "team"] as const;
/** Previous matches, and live or upcoming ones, numbered from 1 (the closest to now): {lastmatch1-score}. */
export const MATCH_SLOTS = ["nextmatch", "lastmatch"] as const;
export type MatchSlot = (typeof MATCH_SLOTS)[number];
export const MATCH_FIELDS = ["opponent", "opponenttag", "date", "event", "stage", "format", "score", "result", "shortresult"] as const;
export type MatchField = (typeof MATCH_FIELDS)[number];

export type CommandTextKey = "message" | "item" | "liveItem" | "empty";

export type BuiltinCommandSettings = {
  enabled: boolean;
  name: string;
  /** Matches listed (match and results). */
  count: number;
  /** Coaches and managers listed too (team). */
  includeStaff: boolean;
  /** Texts of the "team" mode. Null = default text of the channel language. */
  texts: CommandTexts;
  /** Texts of the "player" mode, written apart: the same sentence rarely fits both. */
  playerTexts: CommandTexts;
};

export type CommandTexts = Partial<Record<CommandTextKey, string | null>>;

/** Settings field holding the texts of a mode. */
export const textsField = (mode: BotMode) => (mode === "player" ? "playerTexts" : "texts");

export type CommandsSettings = Record<BuiltinCommand, BuiltinCommandSettings>;

const DEFAULT_COUNTS: Record<BuiltinCommand, number> = { team: 1, match: 1, results: 3 };

export function defaultCommandSettings(command: BuiltinCommand): BuiltinCommandSettings {
  return { enabled: true, name: command, count: DEFAULT_COUNTS[command], includeStaff: false, texts: {}, playerTexts: {} };
}

/** Stored overrides merged over the defaults. */
export function resolveCommands(stored: Record<string, unknown>): CommandsSettings {
  return Object.fromEntries(
    BUILTIN_COMMANDS.map((c) => [c, { ...defaultCommandSettings(c), ...(stored[c] as Partial<BuiltinCommandSettings> | undefined) }]),
  ) as CommandsSettings;
}

export type TextError = "required" | "tooLong" | "unknownVariable";
export type FieldError = { code: TextError | "invalid" | "taken" | "range"; variable?: string };
export type FieldErrors = Record<string, FieldError>;

const VARIABLE_RE = /\{([A-Za-z0-9_-]+)\}/g;
const NAME_RE = /^[\p{L}\p{N}_-]+$/u;

// Every match variable is listed, so a typo or a number out of range is refused like any unknown variable.
export const CUSTOM_COMMAND_VARIABLES: readonly string[] = [
  ...CUSTOM_BASE_VARIABLES,
  ...MATCH_SLOTS.flatMap((slot) => Array.from({ length: TWITCH_BOT_LIMITS.count }, (_, i) => MATCH_FIELDS.map((field) => `${slot}${i + 1}-${field}`)).flat()),
];

/** How many matches of each slot a custom answer needs, 0 when it uses none. */
export function matchesNeeded(template: string): Record<MatchSlot, number> {
  const needed: Record<MatchSlot, number> = { nextmatch: 0, lastmatch: 0 };
  for (const [, key] of template.matchAll(VARIABLE_RE)) {
    if (!CUSTOM_COMMAND_VARIABLES.includes(key!)) continue;
    const found = /^(nextmatch|lastmatch)(\d+)-/.exec(key!);
    if (found) needed[found[1] as MatchSlot] = Math.max(needed[found[1] as MatchSlot], Number(found[2]));
  }
  return needed;
}

export function renderText(template: string, variables: Record<string, string>): string {
  return template.replace(VARIABLE_RE, (match, key: string) => (Object.hasOwn(variables, key) ? variables[key]! : match));
}

/** One chat line, cut to what Twitch accepts. */
export function toChatMessage(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  const chars = [...line];
  return chars.length > TWITCH_BOT_LIMITS.message ? `${chars.slice(0, TWITCH_BOT_LIMITS.message - 1).join("")}…` : line;
}

export function checkText(value: string, variables: readonly string[]): FieldError | null {
  if (!value.trim()) return { code: "required" };
  if (value.length > TWITCH_BOT_LIMITS.text) return { code: "tooLong" };
  for (const [, key] of value.matchAll(VARIABLE_RE)) {
    if (!variables.includes(key!)) return { code: "unknownVariable", variable: key };
  }
  return null;
}

export function normalizeName(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function checkName(name: string): FieldError | null {
  if (!name) return { code: "required" };
  if (name.length > TWITCH_BOT_LIMITS.name) return { code: "tooLong" };
  return NAME_RE.test(name) ? null : { code: "invalid" };
}

export function checkPrefix(prefix: string): FieldError | null {
  if (!prefix) return { code: "required" };
  if (prefix.length > TWITCH_BOT_LIMITS.prefix) return { code: "tooLong" };
  // "/" and "." start Twitch's own chat commands.
  return /\s/.test(prefix) || /^[/.]/.test(prefix) ? { code: "invalid" } : null;
}

const isIntIn = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

export function checkCooldown(value: unknown): FieldError | null {
  return isIntIn(value, 0, TWITCH_BOT_LIMITS.cooldown) ? null : { code: "range" };
}

/** Validates a built-in command sent by the dashboard. Errors are keyed by field name. */
export function parseBuiltinCommand(
  command: BuiltinCommand,
  input: unknown,
  takenNames: readonly string[],
): { ok: true; value: BuiltinCommandSettings } | { ok: false; errors: FieldErrors } {
  const raw = (input ?? {}) as Record<string, unknown>;
  const errors: FieldErrors = {};

  const name = normalizeName(raw.name);
  const nameError = checkName(name) ?? (takenNames.includes(name) ? { code: "taken" as const } : null);
  if (nameError) errors.name = nameError;

  if (!isIntIn(raw.count, 1, TWITCH_BOT_LIMITS.count)) errors.count = { code: "range" };
  if (typeof raw.enabled !== "boolean") errors.enabled = { code: "invalid" };
  if (typeof raw.includeStaff !== "boolean") errors.includeStaff = { code: "invalid" };

  // Errors of the "player" texts are keyed "playerTexts.<key>".
  const parseTexts = (input: unknown, errorPrefix: string): CommandTexts => {
    const rawTexts = (input ?? {}) as Record<string, unknown>;
    const texts: CommandTexts = {};
    for (const [key, variables] of Object.entries(COMMAND_TEXTS[command]) as [CommandTextKey, readonly string[]][]) {
      const value = rawTexts[key];
      if (value === null || value === undefined) continue;
      const error = typeof value === "string" ? checkText(value, variables) : { code: "invalid" as const };
      if (error) errors[`${errorPrefix}${key}`] = error;
      else texts[key] = (value as string).trim();
    }
    return texts;
  };
  const texts = parseTexts(raw.texts, "");
  const playerTexts = parseTexts(raw.playerTexts, "playerTexts.");

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { enabled: raw.enabled as boolean, name, count: raw.count as number, includeStaff: raw.includeStaff as boolean, texts, playerTexts },
  };
}

/** The command typed in a chat message, lowercase and without prefix, null when the message is not a command. */
export function parseChatCommand(message: string, prefix: string): string | null {
  const text = message.trim();
  if (!text.startsWith(prefix)) return null;
  const name = text.slice(prefix.length).split(/\s+/)[0]?.toLowerCase();
  return name || null;
}
