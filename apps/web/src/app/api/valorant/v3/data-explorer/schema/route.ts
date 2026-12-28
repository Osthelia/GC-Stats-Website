/**
 * GC-Stats - route
 *
 * GET: views, measures and dimensions of the Data Explorer.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { withApiV1 } from "@/lib/api/v1/handler";
import { apiSchema } from "@/lib/data-explorer/api";

export async function GET(request: Request) {
  return withApiV1(request, "/v3/data-explorer/schema", apiSchema, 1, { cache: false });
}
