/**
 * GC-Stats - route
 *
 * POST: answers a Data Explorer question in plain language.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { withApiV1 } from "@/lib/api/v1/handler";
import { apiAsk } from "@/lib/data-explorer/api";

export async function POST(request: Request) {
  return withApiV1(request, "/v3/data-explorer/ask", (key) => apiAsk(key, request), 10);
}
