import { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { isDnsFailure, retryDnsFailures } from "../../../../packages/db/src/dns-retry";

const dnsError = () => Object.assign(new Error("getaddrinfo EAI_AGAIN db"), { code: "EAI_AGAIN", syscall: "getaddrinfo" });
const client = { release: () => {} };

function poolWith(connect: () => Promise<unknown>) {
  const pool = new Pool();
  pool.connect = connect as Pool["connect"];
  return retryDnsFailures(pool, [0, 0]);
}

describe("retryDnsFailures", () => {
  it("retries until the name resolves", async () => {
    const connect = vi.fn().mockRejectedValueOnce(dnsError()).mockResolvedValue(client);
    await expect(poolWith(connect).connect()).resolves.toBe(client);
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it("gives up after the last delay, through the callback too", async () => {
    const connect = vi.fn().mockRejectedValue(dnsError());
    const pool = poolWith(connect);
    const error = await new Promise((resolve) => pool.connect((failure) => resolve(failure)));
    expect(isDnsFailure(error)).toBe(true);
    expect(connect).toHaveBeenCalledTimes(3);
  });

  it("does not retry other errors", async () => {
    const connect = vi.fn().mockRejectedValue(Object.assign(new Error("refused"), { code: "ECONNREFUSED" }));
    await expect(poolWith(connect).connect()).rejects.toThrow("refused");
    expect(connect).toHaveBeenCalledTimes(1);
  });
});
