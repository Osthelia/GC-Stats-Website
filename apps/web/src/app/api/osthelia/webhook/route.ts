/**
 * GC-Stats - osthelia webhook route
 *
 * Receives Osthelia ID's signed webhooks. The signature, the timestamp and repeated deliveries are checked by the
 * @osthelia/auth handler; a handler that throws answers 500 so the delivery is retried.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { ostheliaServer } from "@/lib/osthelia";
import { clearDeletedOrganization, syncOrganizationCopy } from "@/lib/osthelia-organizations";
import { updateProfileCopy } from "@/lib/osthelia-profile";
import { deleteSiteUser, revokeSiteSessions } from "@/lib/osthelia-account";

export const dynamic = "force-dynamic";

export const POST = ostheliaServer.webhookHandler({
  onUserUpdated: ({ user }) => updateProfileCopy(user),
  onUserDeleted: ({ user_id }) => deleteSiteUser(user_id),
  onSessionsRevoked: ({ user_id }) => revokeSiteSessions(user_id),
  onOrganizationCreated: ({ organization }, event) => syncOrganizationCopy(organization, event.occurred_at),
  onOrganizationUpdated: ({ organization }, event) => syncOrganizationCopy(organization, event.occurred_at),
  onOrganizationDeleted: ({ organization_id }) => clearDeletedOrganization(organization_id),
  onOrganizationMemberAdded: ({ organization }, event) => syncOrganizationCopy(organization, event.occurred_at),
  onOrganizationMemberRemoved: ({ organization }, event) => syncOrganizationCopy(organization, event.occurred_at),
  onOrganizationMemberRoleChanged: ({ organization }, event) => syncOrganizationCopy(organization, event.occurred_at),
});
