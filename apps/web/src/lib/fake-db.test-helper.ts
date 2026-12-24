/**
 * GC-Stats - fake-db test helper
 *
 * A stand-in for the drizzle client in unit tests: every query builder call is recorded and chains on, and each
 * awaited query answers the next of the given results. `transaction` runs its callback on the same fake.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

export type FakeCall = { method: string; args: unknown[] };

export function fakeDb() {
  const calls: FakeCall[] = [];
  const results: unknown[] = [];
  const chain: unknown = new Proxy(() => {}, {
    get(_, prop) {
      if (prop === "then")
        return (resolve: (value: unknown) => void, reject: (error: unknown) => void) => Promise.resolve(results.shift()).then(resolve, reject);
      if (prop === "transaction") return (run: (tx: unknown) => unknown) => run(chain);
      return (...args: unknown[]) => {
        calls.push({ method: String(prop), args });
        return chain;
      };
    },
  });
  return {
    db: chain as never,
    calls,
    /** Queues what the next awaited queries answer, in order. */
    answer: (...next: unknown[]) => results.push(...next),
    reset: () => {
      calls.length = 0;
      results.length = 0;
    },
    /** The tables passed to `method` (insert, update, delete, from), in call order. */
    tables: (method: string) => calls.filter((c) => c.method === method).map((c) => c.args[0]),
  };
}

/** One fake per test file (each file gets its own module instance), for `vi.mock("@gc-stats/db/client", ...)`. */
export const fake = fakeDb();
