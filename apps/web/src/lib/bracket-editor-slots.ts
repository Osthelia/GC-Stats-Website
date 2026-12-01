/**
 * GC-Stats - bracket-editor-slots
 *
 * What feeds a match slot in the bracket editor, shared by the canvas and the in-place save.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import type { EditorSlotSource } from "@/actions/admin-bracket-editor";

export function editorSlotSource({
  fedByEdge,
  seed,
  entrantId,
  knownEntrantIds,
}: {
  fedByEdge: boolean;
  seed: { sourceType: string; sourceRef: unknown } | undefined;
  /** The entrant stored on the match for this slot. */
  entrantId: number | null;
  /** Entrants of the tournament. */
  knownEntrantIds: ReadonlySet<number>;
}): EditorSlotSource {
  if (fedByEdge) return { type: "edge" };
  if (seed?.sourceType === "bye") return { type: "bye" };
  if (seed?.sourceType === "seed") {
    const seeded = (seed.sourceRef as { seed: number }).seed;
    if (knownEntrantIds.has(seeded)) return { type: "entrant", entrantId: seeded };
  }
  // Imported matches carry their entrants without any seed.
  if ((!seed || seed.sourceType === "seed") && entrantId !== null) return { type: "entrant", entrantId };
  return { type: "unset" };
}
