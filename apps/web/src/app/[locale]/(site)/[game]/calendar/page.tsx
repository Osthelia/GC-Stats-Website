/**
 * GC-Stats - page
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { CalendarView, type CalendarSearchParams } from "@/components/calendar/calendar-view";
import { gameFromParams } from "@/lib/game";

export default async function GameCalendarPage({ params, searchParams }: { params: Promise<{ game: string }>; searchParams: CalendarSearchParams }) {
  return <CalendarView game={await gameFromParams(params)} searchParams={searchParams} />;
}
