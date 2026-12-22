/**
 * GC-Stats - check-organization-permissions
 *
 * Checks that moving the member roles from the access row to organization + user changes no dashboard permission.
 * `snapshot` saves every member's organization permissions, read straight from the tables in either layout. After
 * the migration, `compare` reads them again, both from the tables and through the dashboard's own code, and lists
 * every difference with the snapshot.
 *
 * Usage (from apps/web):
 *   tsx --env-file=.env.local scripts/check-organization-permissions.ts snapshot before.json
 *   tsx --env-file=.env.local scripts/check-organization-permissions.ts compare before.json
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { readFileSync, writeFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables, LINKED_ORGANIZATION_FORBIDDEN_PERMISSIONS, LINKED_ORGANIZATION_PERMISSIONS } from "@gc-stats/db";
import { GAMES } from "@gc-stats/db/game";
import { getDashboardMemberships } from "../src/lib/dashboard-rbac";

/** `organizationId:userId` → whether the member is owner, and their sorted permissions. */
type Permissions = Record<string, { isOwner: boolean; permissions: string[] }>;

const rows = async <T>(query: ReturnType<typeof sql>) => (await db.execute(query)).rows as T[];

async function teamLinkedOrganizations(): Promise<Set<number>> {
  const linked = new Set<number>();
  for (const game of GAMES) {
    const { teams } = gameTables(game);
    for (const row of await db.selectDistinct({ id: teams.organizationId }).from(teams)) if (row.id !== null) linked.add(Number(row.id));
  }
  return linked;
}

/** The same rule as the dashboard: owner gets the ceiling, others the union of their roles within it; team-linked organizations adjusted. */
async function fromTables(): Promise<Permissions> {
  const [layout] = await rows<{ keyed: boolean }>(
    sql`SELECT NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'organization_access_roles' AND column_name = 'access_id') AS keyed`,
  );
  const members = await rows<{ organization_id: string; user_id: string; is_owner: boolean; ceiling: unknown }>(
    sql`SELECT a.organization_id, a.user_id, a.is_owner, o.max_permissions AS ceiling FROM organization_access a JOIN organizations o ON o.id = a.organization_id`,
  );
  const granted = await rows<{ organization_id: string; user_id: string; permission: string }>(
    layout?.keyed
      ? sql`SELECT r.organization_id, r.user_id, p.permission FROM organization_access_roles r JOIN organization_role_permissions p ON p.role_id = r.role_id`
      : sql`SELECT a.organization_id, a.user_id, p.permission FROM organization_access_roles r
            JOIN organization_access a ON a.id = r.access_id JOIN organization_role_permissions p ON p.role_id = r.role_id`,
  );
  const linked = await teamLinkedOrganizations();

  const result: Permissions = {};
  for (const member of members) {
    const key = `${member.organization_id}:${member.user_id}`;
    const ceiling = new Set(Array.isArray(member.ceiling) ? (member.ceiling as string[]) : []);
    let permissions = member.is_owner
      ? new Set(ceiling)
      : new Set(granted.filter((g) => `${g.organization_id}:${g.user_id}` === key && ceiling.has(g.permission)).map((g) => g.permission));
    if (linked.has(Number(member.organization_id))) {
      permissions = new Set([...permissions].filter((p) => !(LINKED_ORGANIZATION_FORBIDDEN_PERMISSIONS as string[]).includes(p)));
      for (const p of LINKED_ORGANIZATION_PERMISSIONS) permissions.add(p);
    }
    result[key] = { isOwner: member.is_owner, permissions: [...permissions].sort() };
  }
  return result;
}

/** What the dashboard itself resolves, for every member. */
async function fromDashboard(): Promise<Permissions> {
  const users = await rows<{ user_id: string }>(sql`SELECT DISTINCT user_id FROM organization_access`);
  const result: Permissions = {};
  for (const { user_id: userId } of users) {
    for (const membership of await getDashboardMemberships(userId)) {
      result[`${membership.organizationId}:${userId}`] = { isOwner: membership.isOwner, permissions: [...membership.permissions].sort() };
    }
  }
  return result;
}

function differences(label: string, expected: Permissions, actual: Permissions): string[] {
  const keys = [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort();
  return keys
    .filter((key) => JSON.stringify(expected[key] ?? null) !== JSON.stringify(actual[key] ?? null))
    .map((key) => `${label} ${key}: expected ${JSON.stringify(expected[key] ?? null)}, got ${JSON.stringify(actual[key] ?? null)}`);
}

async function main() {
  const [command, file] = process.argv.slice(2);
  if (!file || (command !== "snapshot" && command !== "compare")) throw new Error("Usage: check-organization-permissions.ts snapshot|compare <file>");

  if (command === "snapshot") {
    const snapshot = await fromTables();
    writeFileSync(file, JSON.stringify(snapshot, null, 2));
    console.log("%d memberships saved to %s", Object.keys(snapshot).length, file);
    process.exit(0);
  }

  const before = JSON.parse(readFileSync(file, "utf8")) as Permissions;
  const found = [...differences("tables", before, await fromTables()), ...differences("dashboard", before, await fromDashboard())];
  for (const line of found) console.log("%s", line);
  console.log("%d memberships compared, %d differences", Object.keys(before).length, found.length);
  process.exit(found.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("[organization permissions] check failed", error);
  process.exit(1);
});
