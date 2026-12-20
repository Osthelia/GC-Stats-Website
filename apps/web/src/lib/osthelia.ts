/**
 * GC-Stats - osthelia
 *
 * The site's server side of Osthelia ID: session checks and the calls only a site may make. The options are checked on
 * first use, so the variables only have to be set where the server runs, not while the site is built.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { createOstheliaServer } from "@osthelia/auth/server";

export const ostheliaServer = createOstheliaServer({
  internalUrl: process.env.OSTHELIA_ID_INTERNAL_URL ?? "",
  serviceKey: process.env.OSTHELIA_ID_SERVICE_KEY ?? "",
  webhookSecret: process.env.OSTHELIA_ID_WEBHOOK_SECRET,
});
