/**
 * GC-Stats - loading
 *
 * The page waits for the Osthelia website.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { Skeleton } from "@osthelia/dashboard-ui/components/skeleton";

export default function Loading() {
  return (
    <div className="mx-auto max-w-[clamp(1500px,88vw,2400px)] space-y-6 px-6 py-9 pb-[72px]">
      <Skeleton className="mx-auto h-12 w-72" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-80 w-full" />
    </div>
  );
}
