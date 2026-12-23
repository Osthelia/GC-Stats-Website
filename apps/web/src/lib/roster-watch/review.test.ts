import { describe, expect, it } from "vitest";
import { extractProfileHandle, normalizeXHandle, planReview, type ReviewableSignal } from "./review";

describe("extractProfileHandle", () => {
  it("reads the handle whatever the case of the link", () => {
    expect(extractProfileHandle("https://Twitter.com/Ana_VAL")).toBe("ana_val");
    expect(extractProfileHandle("HTTPS://X.COM/@Ana")).toBe("ana");
    expect(extractProfileHandle("  https://www.x.com/ana/status/1  ")).toBe("ana");
    expect(extractProfileHandle("https://x.com/ana?lang=fr")).toBe("ana");
  });

  it("rejects reserved routes", () => {
    expect(extractProfileHandle("https://x.com/intent/user?screen_name=ana")).toBeNull();
    expect(extractProfileHandle("https://x.com/home")).toBeNull();
  });

  it("never cuts a long name or follows a lookalike host", () => {
    expect(extractProfileHandle("https://x.com/averyveryverylonghandle")).toBeNull();
    expect(extractProfileHandle("https://notx.com/ana")).toBeNull();
    expect(extractProfileHandle("https://example.com/?u=x.com/ana")).toBeNull();
    expect(extractProfileHandle("")).toBeNull();
  });
});

const signal = (overrides: Partial<ReviewableSignal>): ReviewableSignal => ({ stage: "classified", verdict: "roster", status: "pending", ...overrides });

describe("planReview", () => {
  it("moves roster and unsure tweets to team_edited or ignored", () => {
    expect(planReview(signal({ verdict: "roster" }), { action: "team_edited" })).toMatchObject({ ok: true, patch: { status: "team_edited" } });
    expect(planReview(signal({ verdict: "unsure" }), { action: "ignored" })).toMatchObject({ ok: true, patch: { status: "ignored" } });
  });

  it("refuses to review a tweet twice", () => {
    expect(planReview(signal({ status: "ignored" }), { action: "ignored" })).toEqual({ ok: false, error: "invalidState" });
  });

  it("marks roster and unsure tweets as not roster without a reason", () => {
    for (const verdict of ["roster", "unsure"] as const) {
      expect(planReview(signal({ verdict }), { action: "marked_not_roster" })).toEqual({
        ok: true,
        patch: { status: "marked_not_roster", reviewTopic: null, reviewNote: null },
      });
    }
    expect(planReview(signal({ verdict: "not_roster" }), { action: "marked_not_roster" })).toEqual({ ok: false, error: "invalidState" });
  });

  it("reports a missed roster from the audit, note optional", () => {
    expect(planReview(signal({ verdict: "not_roster" }), { action: "reported_missed", reviewNote: "" })).toMatchObject({
      ok: true,
      patch: { status: "reported_missed", reviewNote: null },
    });
    expect(planReview(signal({ stage: "excluded", verdict: null }), { action: "reported_missed", reviewNote: "rule matchday" })).toMatchObject({ ok: true });
    expect(planReview(signal({ verdict: "roster" }), { action: "reported_missed", reviewNote: "" })).toEqual({ ok: false, error: "invalidState" });
  });

  it("rejects an oversized note", () => {
    expect(planReview(signal({ verdict: "not_roster" }), { action: "reported_missed", reviewNote: "x".repeat(1001) })).toMatchObject({
      ok: false,
      error: "noteTooLong",
    });
  });
});

describe("normalizeXHandle", () => {
  it("accepts handles and profile urls, lowercased", () => {
    expect(normalizeXHandle("@Team_GC")).toEqual({ ok: true, handle: "team_gc" });
    expect(normalizeXHandle("https://x.com/Team_GC?lang=en")).toEqual({ ok: true, handle: "team_gc" });
    expect(normalizeXHandle("twitter.com/Team_GC/")).toEqual({ ok: true, handle: "team_gc" });
  });

  it("rejects empty or invalid handles", () => {
    expect(normalizeXHandle("  ")).toEqual({ ok: false, error: "handleRequired" });
    expect(normalizeXHandle("x.com/home")).toEqual({ ok: false, error: "handleInvalid" });
    expect(normalizeXHandle("not a handle")).toEqual({ ok: false, error: "handleInvalid" });
    expect(normalizeXHandle("a".repeat(16))).toEqual({ ok: false, error: "handleInvalid" });
  });
});

describe("normalizeXHandle input", () => {
  it("rejects a non string value without throwing", () => {
    for (const value of [null, undefined, 12, {}]) expect(normalizeXHandle(value)).toEqual({ ok: false, error: "handleRequired" });
  });
});
