import { describe, expect, it } from "vitest";
import { sanitizeNewsContent } from "./news-content-sanitize";

describe("sanitizeNewsContent", () => {
  it("keeps allowed formatting", () => {
    expect(sanitizeNewsContent("<p>Hello <strong>world</strong></p>")).toBe("<p>Hello <strong>world</strong></p>");
  });

  it("removes scripts and event handlers", () => {
    const out = sanitizeNewsContent('<p onclick="x()">a</p><script>alert(1)</script>');
    expect(out).toBe("<p>a</p>");
  });

  it("drops javascript: links", () => {
    expect(sanitizeNewsContent('<a href="javascript:alert(1)">x</a>')).not.toContain("javascript:");
  });

  it("forces a safe rel on links", () => {
    expect(sanitizeNewsContent('<a href="https://example.com">x</a>')).toContain('rel="noopener noreferrer nofollow"');
  });

  it("only allows color styles on spans", () => {
    expect(sanitizeNewsContent('<span style="color:#fff">a</span>')).toContain("color:#fff");
    expect(sanitizeNewsContent('<span style="position:fixed">a</span>')).not.toContain("position");
  });

  it("removes iframes", () => {
    expect(sanitizeNewsContent('<iframe src="https://evil.test"></iframe>')).toBe("");
  });
});
