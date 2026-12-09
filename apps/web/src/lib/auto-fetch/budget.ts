/**
 * GC-Stats - budget
 *
 * Caps the Riot requests of one auto fetch run, which happens once a minute.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

export const REQUESTS_PER_RUN = 60;

export class RequestBudget {
  private remaining: number;

  constructor(limit = REQUESTS_PER_RUN) {
    this.remaining = limit;
  }

  get empty(): boolean {
    return this.remaining <= 0;
  }

  /** False once the budget is spent. */
  take(): boolean {
    if (this.empty) return false;
    this.remaining--;
    return true;
  }

  exhaust(): void {
    this.remaining = 0;
  }
}
