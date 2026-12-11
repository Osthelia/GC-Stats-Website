import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { routing } from "@/i18n/routing";

const SRC = fileURLToPath(new URL("..", import.meta.url));
const MESSAGES_DIR = fileURLToPath(new URL(".", import.meta.url));
const REFERENCE_LOCALE = "en";

type Messages = { [key: string]: string | Messages };

function readMessages(locale: string): Messages {
  return JSON.parse(readFileSync(join(MESSAGES_DIR, `${locale}.json`), "utf8").replace(/^\u{FEFF}/u, "")) as Messages;
}

/** Flattens nested messages into dotted leaf keys. */
function flatten(messages: Messages, prefix = ""): string[] {
  return Object.entries(messages).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    // Arrays are read with t.raw(key), so the array itself counts as a key (items are leaves too).
    return typeof value === "string" ? [path] : Array.isArray(value) ? [path, ...flatten(value as unknown as Messages, path)] : flatten(value, path);
  });
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

/** Marks a translator created from a variable namespace (e.g. a prop); resolved against every namespace string found in code. */
const UNKNOWN_NAMESPACE = "\u0000";

const join2 = (ns: string, key: string) => (ns ? `${ns}.${key}` : key);

interface Usage {
  /** Static keys. Each entry lists the candidate fully qualified keys (a file can bind the same variable name to several namespaces). */
  keys: { candidates: string[]; file: string }[];
  /** Dynamic keys (template literals) reduced to their static prefix, same candidate logic. */
  prefixes: { candidates: string[]; file: string }[];
  /** Namespaces whose translator is used in a way we cannot trace (passed around, spread...). */
  namespaces: Set<string>;
  /** Every quoted string literal found in source files, used to resolve keys built from variables or maps. */
  literals: Set<string>;
  /** Keys formed by a string literal of a file combined with a namespace bound in that same file (ternaries, maps, option lists...). */
  looseKeys: Set<string>;
  /** Namespaces built from a template literal (`a.${x}`): static prefix + a string literal of the same file. */
  templateNamespaces: Set<string>;
}

const BINDING =
  /(?:const|let)\s+(\w+)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations)\(\s*(?:"([^"]*)"|\{[^}]*?namespace:\s*"([^"]*)"[^}]*\}|\{[^}]*\}|([A-Za-z_]\w*)|)\s*\)/g;
const DESTRUCTURED = /(?:const|let)\s+\[([^\]]+)\]\s*=\s*await\s+Promise\.all\(\s*\[([\s\S]*?)\]\s*\)/g;
const TRANSLATOR_CALL = /^(?:await\s+)?(?:useTranslations|getTranslations)\(\s*(?:"([^"]*)"|\{[^}]*?namespace:\s*"([^"]*)"[^}]*\}|\{[^}]*\}|)\s*\)$/;

/** Splits an array literal body on top level commas. */
function splitTopLevel(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of body) {
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function collectUsage(): Usage {
  const unknownNamespaceFiles: string[][] = [];
  const usage: Usage = { keys: [], prefixes: [], namespaces: new Set(), literals: new Set(), looseKeys: new Set(), templateNamespaces: new Set() };
  for (const file of walk(SRC)) {
    const code = readFileSync(file, "utf8");
    for (const m of code.matchAll(/(["'])([A-Za-z0-9_.\- ]{1,80})\1/g)) usage.literals.add(m[2] ?? "");
    if (!/useTranslations|getTranslations/.test(code)) continue;
    const rel = relative(SRC, file).replace(/\\/g, "/");
    const bindings = new Map<string, string[]>();
    const bind = (name: string, ns: string) => bindings.set(name, [...(bindings.get(name) ?? []), ns]);
    for (const m of code.matchAll(BINDING)) bind(m[1] ?? "", m[2] ?? m[3] ?? (m[4] ? UNKNOWN_NAMESPACE : ""));
    for (const m of code.matchAll(DESTRUCTURED)) {
      const names = splitTopLevel(m[1] ?? "");
      const items = splitTopLevel(m[2] ?? "");
      names.forEach((name, i) => {
        const call = items[i]?.match(TRANSLATOR_CALL);
        if (name && call) bind(name, call[1] ?? call[2] ?? "");
      });
    }
    const fileLiterals = [...code.matchAll(/(["'])([A-Za-z0-9_.]{1,80})\1/g)].map((m) => m[2] ?? "");
    for (const m of code.matchAll(/(?:useTranslations|getTranslations)\(\s*`([^`$]*)\$\{/g)) {
      for (const lit of fileLiterals) usage.templateNamespaces.add(`${m[1] ?? ""}${lit}.`);
    }
    for (const nss of bindings.values()) {
      for (const ns of nss) {
        if (ns === UNKNOWN_NAMESPACE) unknownNamespaceFiles.push(fileLiterals);
        else for (const lit of fileLiterals) usage.looseKeys.add(join2(ns, lit));
      }
    }
    for (const [name, nss] of bindings) {
      const call = new RegExp(`\\b${name}(?:\\.(?:rich|raw|markup|has))?\\(\\s*(["'\`])((?:\\\\.|(?!\\1).)*)\\1`, "g");
      for (const m of code.matchAll(call)) {
        const quote = m[1];
        const body = m[2] ?? "";
        if (quote === "`" && body.includes("${")) {
          usage.prefixes.push({ candidates: nss.map((ns) => join2(ns, body.slice(0, body.indexOf("${")))), file: rel });
        } else {
          usage.keys.push({ candidates: nss.map((ns) => join2(ns, body)), file: rel });
        }
      }
      // Translator referenced without being called with a literal (passed as prop, dynamic key...).
      const callNonLiteral = new RegExp(`\\b${name}(?:\\.(?:rich|raw|markup|has))?\\(\\s*(?!["'\`])`, "g");
      const bare = new RegExp(`[(,:=]\\s*${name}\\s*[,)}]`, "g");
      if (callNonLiteral.test(code) || bare.test(code)) nss.forEach((ns) => usage.namespaces.add(ns));
    }
  }
  const namespaces = new Set<string>();
  for (const key of flatten(readMessages(REFERENCE_LOCALE))) {
    const parts = key.split(".");
    for (let i = 1; i < parts.length; i++) namespaces.add(parts.slice(0, i).join("."));
  }
  const codeNamespaces = [...usage.literals].filter((l) => namespaces.has(l));
  const expand = (u: { candidates: string[] }) => {
    u.candidates = u.candidates.flatMap((c) =>
      c.startsWith(UNKNOWN_NAMESPACE) ? codeNamespaces.map((ns) => join2(ns, c.slice(UNKNOWN_NAMESPACE.length + 1))) : [c],
    );
  };
  if (usage.namespaces.has(UNKNOWN_NAMESPACE)) codeNamespaces.forEach((ns) => usage.namespaces.add(ns));
  for (const lits of unknownNamespaceFiles) for (const ns of codeNamespaces) for (const lit of lits) usage.looseKeys.add(join2(ns, lit));
  usage.keys.forEach(expand);
  usage.prefixes.forEach(expand);
  return usage;
}

describe("translations", () => {
  const locales = routing.locales as readonly string[];
  const reference = new Set(flatten(readMessages(REFERENCE_LOCALE)));

  it("has a messages file for every routing locale", () => {
    const files = readdirSync(MESSAGES_DIR)
      .filter((f) => f.endsWith(".json") && !f.includes("baseline"))
      .map((f) => f.replace(/\.json$/, ""));
    expect(files.sort()).toEqual([...locales].sort());
  });

  it.each(locales.filter((l) => l !== REFERENCE_LOCALE))("%s has exactly the same keys as en", (locale) => {
    const keys = new Set(flatten(readMessages(locale)));
    const missing = [...reference].filter((k) => !keys.has(k));
    const extra = [...keys].filter((k) => !reference.has(k));
    expect({ missing, extra }).toEqual({ missing: [], extra: [] });
  });

  const usage = collectUsage();

  it("every key used in code exists in en", () => {
    const missing = usage.keys.filter((u) => !u.candidates.some((k) => reference.has(k))).map((u) => `${u.candidates.join(" | ")} (${u.file})`);
    expect(missing).toEqual([]);
  });

  it("every dynamic key prefix used in code matches at least one en key", () => {
    const missing = usage.prefixes
      .filter((u) => !u.candidates.some((p) => [...reference].some((k) => k.startsWith(p))))
      .map((u) => `${u.candidates.join("* | ")}* (${u.file})`);
    expect(missing).toEqual([]);
  });

  it("has no new unused keys in en (see unused-keys.baseline.json)", () => {
    const used = new Set(usage.keys.flatMap((u) => u.candidates));
    // Prefixes with no static part (e.g. t(`${x}`) on a root translator) cannot be traced and are ignored.
    const prefixes = usage.prefixes.flatMap((u) => u.candidates).filter((p) => p !== "");
    const unused = [...reference].filter((k) => {
      if (
        used.has(k) ||
        usage.looseKeys.has(k) ||
        usage.literals.has(k) ||
        [...usage.templateNamespaces].some((n) => k.startsWith(n)) ||
        prefixes.some((p) => k.startsWith(p))
      )
        return false;
      // A parent of a used key (e.g. t.raw("items") for items.0) counts as used.
      if ([...used].some((u) => u.startsWith(`${k}.`)) || /\.\d+$/.test(k)) return false;
      // Inside namespaces whose translator receives computed keys, accept a key when its last segment
      // appears as a string literal somewhere in the code (enum values, maps, option lists...).
      const dynamicNs = [...usage.namespaces].some((ns) => ns !== "" && k.startsWith(`${ns}.`));
      const leaf = k.slice(k.lastIndexOf(".") + 1);
      return !(dynamicNs && (usage.literals.has(leaf) || usage.literals.has(leaf.replace(/_/g, " "))));
    });
    const baselineFile = join(MESSAGES_DIR, "unused-keys.baseline.json");
    // Regenerate with: UPDATE_I18N_BASELINE=1 npm test --workspace=apps/web
    if (process.env.UPDATE_I18N_BASELINE) writeFileSync(baselineFile, `${JSON.stringify(unused.sort(), null, 2)}\n`);
    const baseline = new Set(JSON.parse(readFileSync(baselineFile, "utf8")) as string[]);
    // New orphans must be removed from every locale file (or used in code).
    expect(unused.filter((k) => !baseline.has(k))).toEqual([]);
    // Baseline entries that are now used or deleted must be dropped from the baseline.
    expect([...baseline].filter((k) => !unused.includes(k))).toEqual([]);
  });
});
