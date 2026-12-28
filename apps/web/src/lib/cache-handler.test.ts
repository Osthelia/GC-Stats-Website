import { createRequire } from "node:module";
import { beforeEach, describe, expect, it } from "vitest";
import SharedTagsCache from "../../cache-handler.js";

const { tagsManifest, areTagsExpired } = createRequire(import.meta.url)("next/dist/server/lib/incremental-cache/tags-manifest.external");

const context = { fs: {}, serverDistDir: "", revalidatedTags: [], maxMemoryCacheSize: 1_000_000 };

function memoryStore() {
  const data = new Map<string, string>();
  return {
    read: async (keys: string[]) => keys.map((k) => data.get(k) ?? null),
    write: async (entries: [string, string][]) => entries.forEach(([k, v]) => data.set(k, v)),
  };
}

describe("shared cache tags", () => {
  // Each pod has its own manifest: emptying it between two calls stands for changing pod
  beforeEach(() => tagsManifest.clear());

  it("expires on one pod what another pod invalidated", async () => {
    const store = memoryStore();
    const before = Date.now() - 1000;
    await new SharedTagsCache(context, store).revalidateTag("match:lol:1");
    tagsManifest.clear();
    await new SharedTagsCache(context, store).pull(["match:lol:1"]);
    expect(areTagsExpired(["match:lol:1"], before)).toBe(true);
    expect(areTagsExpired(["match:lol:2"], before)).toBe(false);
  });

  it("keeps working when the store fails", async () => {
    const fail = async () => {
      throw new Error("down");
    };
    const pod = new SharedTagsCache(context, { read: fail, write: fail });
    const before = Date.now() - 1000;
    await pod.revalidateTag("match:lol:1");
    await pod.pull(["match:lol:1"]);
    expect(areTagsExpired(["match:lol:1"], before)).toBe(true);
  });
});
