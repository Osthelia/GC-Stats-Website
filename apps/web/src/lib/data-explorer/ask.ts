/**
 * GC-Stats - data-explorer ask
 *
 * A question asked from the site.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { getExplorerAccess } from "./access";
import { answerQuestion } from "./question";
import type { QuestionResult } from "./types";

export async function askQuestion(input: unknown, payer: unknown, key: unknown): Promise<QuestionResult> {
  const access = await getExplorerAccess();
  if (!access.ok) return { status: "error", code: access.reason };
  return answerQuestion(access, input, payer, key);
}
