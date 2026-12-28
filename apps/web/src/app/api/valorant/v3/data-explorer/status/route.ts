/**
 * GC-Stats - route
 *
 * GET: Data Explorer access, usage and model keys of the account of the API key.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { withApiV1 } from "@/lib/api/v1/handler";
import { apiStatus } from "@/lib/data-explorer/api";

export async function GET(request: Request) {
  return withApiV1(request, "/v3/data-explorer/status", apiStatus, 1, { cache: false });
}
