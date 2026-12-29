/**
 * GC-Stats - osthelia-organization-logos
 *
 * The logos of an organization are shared with Osthelia ID as two links: `logo`, shown on the dark theme, and
 * `logo_light` when the light theme has its own. GC-Stats sends its own after a change, and keeps a copy of the ones
 * another app sets. The links last exchanged are stored on the organization, to tell the two apart.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, isNull } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { logos, organizations } from "@gc-stats/db";
import { deleteLogoFiles, tryStoreLogoPair, validateImageBuffer, MAX_IMAGE_BYTES } from "@gc-stats/storage";
import type { Organization } from "@osthelia/auth/server";
import { logActivity } from "@/lib/activity-log";
import { getEntityLogos, themedLogoUrls } from "@/lib/admin-logos";
import { closeRange, openRangeFrom, rangeIsOpen, rangeLower } from "@/lib/daterange";
import { guardedFetch } from "@/lib/data-explorer/guarded-fetch";
import { ostheliaServer } from "@/lib/osthelia";
import { logError } from "@/lib/monitoring/log-error";

type LogoLinks = { logo: string | null; light: string | null };

const same = (a: LogoLinks, b: LogoLinks) => a.logo === b.logo && a.light === b.light;

async function localLogoLinks(organizationId: number): Promise<LogoLinks> {
  const { dark, light } = themedLogoUrls(await getEntityLogos("organization", organizationId), "organization");
  return { logo: dark, light: light === dark ? null : light };
}

async function exchanged(organizationId: number) {
  const [row] = await db
    .select({
      ostheliaId: organizations.ostheliaId,
      logo: organizations.ostheliaLogo,
      light: organizations.ostheliaLogoLight,
      pending: organizations.ostheliaLogoPending,
      deletedAt: organizations.ostheliaDeletedAt,
    })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  return row;
}

const remember = (organizationId: number, { logo, light }: LogoLinks, pending = false) =>
  db.update(organizations).set({ ostheliaLogo: logo, ostheliaLogoLight: light, ostheliaLogoPending: pending }).where(eq(organizations.id, organizationId));

/**
 * After a logo change here: sends the current logos to Osthelia ID, or clears them when there is none left. The logo
 * is saved here already, so a failure is logged rather than reported to whoever changed it, and sent again with the
 * next snapshot. An organization not linked yet sends them when it is.
 */
export async function sendOrganizationLogo(organizationId: number): Promise<void> {
  try {
    const row = await exchanged(organizationId);
    if (!row?.ostheliaId || row.deletedAt) return;
    const links = await localLogoLinks(organizationId);
    // Stored first: the webhook of this change can arrive before the answer.
    await remember(organizationId, links);
    try {
      await ostheliaServer.organizations.update(row.ostheliaId, { logo: links.logo, logo_light: links.light });
    } catch (error) {
      await remember(organizationId, row, true);
      throw error;
    }
  } catch (error) {
    logError("[osthelia] organization #%d logo not sent", organizationId, error);
  }
}

// The link comes from an organization owner: fetched like any address a user gives.
async function download(url: string): Promise<Buffer> {
  const response = await guardedFetch(url, { method: "GET", headers: {}, timeoutMs: 10_000, maxBytes: MAX_IMAGE_BYTES });
  if (!response.ok) throw new Error(`Logo download answered ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  const validation = await validateImageBuffer(buffer);
  if (!validation.ok) throw new Error(`Logo refused: ${validation.error}`);
  return buffer;
}

async function store(url: string): Promise<string> {
  const stored = await tryStoreLogoPair("organization", await download(url));
  if (!stored.ok) throw new Error(`Logo not stored: ${stored.error}`);
  return stored.logo.id;
}

/**
 * Takes the logos of an Osthelia ID snapshot when another app changed them: they replace the current ones here, which
 * stay in the history. A failed download changes nothing, the next snapshot tries again.
 */
export async function receiveOrganizationLogos(organizationId: number, organization: Organization): Promise<void> {
  const incoming: LogoLinks = { logo: organization.logo, light: organization.logo_light };
  const stored: { id: string; theme: string | null }[] = [];
  const replaced: string[] = [];
  try {
    const row = await exchanged(organizationId);
    if (!row) return;
    // A change made here didn't get through: it wins.
    if (row.pending) return await sendOrganizationLogo(organizationId);
    // Nothing exchanged yet: the logos GC-Stats has win over what Osthelia ID holds.
    const firstExchange = row.logo === null && row.light === null;
    if (!firstExchange && same(incoming, row)) return;
    const local = await localLogoLinks(organizationId);
    if (firstExchange && local.logo) return await sendOrganizationLogo(organizationId);
    if (same(incoming, local)) {
      await remember(organizationId, incoming);
      return;
    }

    if (incoming.logo) stored.push({ id: await store(incoming.logo), theme: incoming.light ? "dark" : null });
    if (incoming.light) stored.push({ id: await store(incoming.light), theme: "light" });

    const today = new Date().toISOString().slice(0, 10);
    await db.transaction(async (tx) => {
      const current = await tx
        .select({ id: logos.id, period: logos.period })
        .from(logos)
        .where(and(eq(logos.entityType, "organization"), eq(logos.entityId, organizationId), eq(logos.isVisible, true), isNull(logos.game)));
      for (const entry of current.filter(({ period }) => rangeIsOpen(period))) {
        // A logo that started today has no past to keep.
        if (rangeLower(entry.period)?.startsWith(today)) {
          await tx.delete(logos).where(eq(logos.id, entry.id));
          replaced.push(entry.id);
        } else {
          await tx
            .update(logos)
            .set({ period: closeRange(entry.period, today) })
            .where(eq(logos.id, entry.id));
        }
      }
      for (const { id, theme } of stored) {
        await tx.insert(logos).values({ id, entityType: "organization", entityId: organizationId, period: openRangeFrom(today), theme, isVisible: true });
      }
      await tx.update(organizations).set({ ostheliaLogo: incoming.logo, ostheliaLogoLight: incoming.light }).where(eq(organizations.id, organizationId));
      await logActivity(
        {
          subject: "organization",
          subjectId: organizationId,
          event: "updated",
          description: `Logo of organization #${organizationId} changed on another app`,
          actorUserId: null,
          properties: { section: "logo" },
        },
        tx,
      );
    });
  } catch (error) {
    for (const { id } of stored) await deleteLogoFiles("organization", id).catch(() => {});
    logError("[osthelia] organization #%d logo not received", organizationId, error);
    return;
  }
  for (const id of replaced) await deleteLogoFiles("organization", id).catch(() => {});
}
