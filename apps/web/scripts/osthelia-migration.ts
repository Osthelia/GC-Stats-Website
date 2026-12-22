/**
 * GC-Stats - osthelia-migration
 *
 * Moves GC-Stats accounts and organizations to Osthelia ID, in three steps:
 *
 *   export  reads GC-Stats (read only) and writes the export file
 *   import  writes the export file into the Osthelia ID database (re-runnable)
 *   verify  compares both databases user by user and prints the report
 *
 * Usage (from apps/web):
 *   GC_STATS_DATABASE_URL=… AUTH_SECRET=… OSTHELIA_DATABASE_URL=… OSTHELIA_BETTER_AUTH_SECRET=… npm run osthelia:export -- --out export.json [--skip-blocked]
 *   OSTHELIA_DATABASE_URL=… npm run osthelia:import -- --in export.json
 *   GC_STATS_DATABASE_URL=… AUTH_SECRET=… OSTHELIA_DATABASE_URL=… OSTHELIA_BETTER_AUTH_SECRET=… npm run osthelia:verify -- [--out report.json]
 *       [--sample-logins logins.json --osthelia-url http://127.0.0.1:3000 --site-origin https://gc-stats.app]
 *
 * AUTH_SECRET is GC-Stats' own secret (it decrypts the 2FA data);
 * OSTHELIA_BETTER_AUTH_SECRET is Osthelia ID's BETTER_AUTH_SECRET (it encrypts
 * the 2FA data for Osthelia ID, and reads it back to verify). The export
 * file holds password hashes and 2FA secrets: it is written readable by its
 * owner only, and must be deleted after the import. `--skip-blocked` leaves
 * out what can't move and is for dry runs only. `logins.json` is a list of
 * `{ "email": …, "password": … }`; a sample sign-in rehashes that password in
 * Osthelia ID, so verify again without it afterwards.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import pg from "pg";
import { ostheliaCipher } from "../src/lib/osthelia-migration/cipher";
import { ExportBlockedError, buildExport, readSource, readTargetTaken } from "../src/lib/osthelia-migration/export";
import { assertExportDocument, importExport } from "../src/lib/osthelia-migration/import";
import { verifyImport } from "../src/lib/osthelia-migration/verify";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const pool = (name: string) => new pg.Pool({ connectionString: required(name), max: 2 });

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { values } = parseArgs({
    args: rest,
    options: {
      out: { type: "string" },
      in: { type: "string" },
      "skip-blocked": { type: "boolean", default: false },
      "sample-logins": { type: "string" },
      "osthelia-url": { type: "string" },
      "site-origin": { type: "string" },
    },
  });

  if (command === "export") {
    if (!values.out) throw new Error("--out is required");
    required("AUTH_SECRET");
    const source = pool("GC_STATS_DATABASE_URL");
    const target = pool("OSTHELIA_DATABASE_URL");
    try {
      const document = await buildExport(await readSource(source), {
        cipher: ostheliaCipher(required("OSTHELIA_BETTER_AUTH_SECRET")),
        taken: await readTargetTaken(target),
        skipBlocked: values["skip-blocked"],
      });
      await writeFile(values.out, JSON.stringify(document), { mode: 0o600 });
      console.log("%s", JSON.stringify(document.report, null, 2));
    } catch (error) {
      if (!(error instanceof ExportBlockedError)) throw error;
      console.log("%s", JSON.stringify(error.report, null, 2));
      throw error;
    } finally {
      await Promise.all([source.end(), target.end()]);
    }
    return;
  }

  if (command === "import") {
    if (!values.in) throw new Error("--in is required");
    const document: unknown = JSON.parse(await readFile(values.in, "utf8"));
    assertExportDocument(document);
    const target = pool("OSTHELIA_DATABASE_URL");
    try {
      console.log("%s", JSON.stringify(await importExport(target, document), null, 2));
    } finally {
      await target.end();
    }
    return;
  }

  if (command === "verify") {
    required("AUTH_SECRET");
    const sampleLogins = values["sample-logins"]
      ? (JSON.parse(await readFile(values["sample-logins"], "utf8")) as { email: string; password: string }[])
      : undefined;
    const source = pool("GC_STATS_DATABASE_URL");
    const target = pool("OSTHELIA_DATABASE_URL");
    try {
      const report = await verifyImport(source, target, {
        cipher: ostheliaCipher(required("OSTHELIA_BETTER_AUTH_SECRET")),
        sampleLogins,
        ostheliaUrl: values["osthelia-url"],
        siteOrigin: values["site-origin"],
      });
      const text = JSON.stringify(report, null, 2);
      if (values.out) await writeFile(values.out, text);
      console.log("%s", text);
      process.exitCode = report.passed ? 0 : 1;
    } finally {
      await Promise.all([source.end(), target.end()]);
    }
    return;
  }

  throw new Error("Usage: osthelia-migration.ts export|import|verify (see the comment at the top of this file)");
}

main().catch((error) => {
  console.error("[osthelia-migration] %s", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
