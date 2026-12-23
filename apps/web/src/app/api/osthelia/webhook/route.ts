/**
 * GC-Stats - route
 *
 * Osthelia ID webhooks: keeps the local copy of the accounts up to date.
 * Deliveries are signed and checked by the handler.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { newsAuthors, users } from "@gc-stats/db";
import { logAccountActivity } from "@/lib/account-activity-log";
import { ostheliaServer } from "@/lib/osthelia";
import { syncOstheliaRoles } from "@/lib/osthelia-roles";
import { mirrorOstheliaUser } from "@/lib/osthelia-user-mirror";
import { revokeSiteSessions } from "@/lib/osthelia-account";
import { clearDeletedOrganization, syncOrganizationCopy } from "@/lib/osthelia-organizations";
import { disconnectUserChannels } from "@/lib/twitch-bot/channels";

export const POST = ostheliaServer.webhookHandler({
  onUserUpdated: ({ user }) => mirrorOstheliaUser(user),
  onAccountLinked: ({ user }) => mirrorOstheliaUser(user),
  onAccountUnlinked: async ({ user, account }) => {
    // The streamer can no longer manage the bot without the Twitch account.
    if (account.provider === "twitch") await disconnectUserChannels(user.id);
    await mirrorOstheliaUser(user);
  },
  onUserGroupsChanged: ({ user_id }) => syncOstheliaRoles(user_id),
  onUserDeleted: async ({ user_id }) => {
    // Before the delete: the channel rows cascade away with the ids needed to unsubscribe.
    await disconnectUserChannels(user_id);
    // The byline and its articles stay, but the foreign key would block the delete.
    await db.update(newsAuthors).set({ userId: null }).where(eq(newsAuthors.userId, user_id));
    await db.delete(users).where(eq(users.id, user_id));
    await logAccountActivity({ userId: user_id, event: "deleted", description: "Account deleted on Osthelia", properties: { section: "account" } });
  },
  onSessionsRevoked: ({ user_id }) => revokeSiteSessions(user_id),
  onOrganizationCreated: ({ organization }, event) => syncOrganizationCopy(organization, event.occurred_at),
  onOrganizationUpdated: ({ organization }, event) => syncOrganizationCopy(organization, event.occurred_at),
  onOrganizationDeleted: ({ organization_id }) => clearDeletedOrganization(organization_id),
  onOrganizationMemberAdded: ({ organization }, event) => syncOrganizationCopy(organization, event.occurred_at),
  onOrganizationMemberRemoved: ({ organization }, event) => syncOrganizationCopy(organization, event.occurred_at),
  onOrganizationMemberRoleChanged: ({ organization }, event) => syncOrganizationCopy(organization, event.occurred_at),
});
