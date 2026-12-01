import { describe, expect, it } from "vitest";
import { ORGANIZATION_MEMBER_ROLES, organizationRoleColor } from "./organization-roles";

describe("organizationRoleColor", () => {
  it("gives every role a color triplet", () => {
    for (const role of ORGANIZATION_MEMBER_ROLES) {
      expect(organizationRoleColor(role)).toEqual({ bg: expect.any(String), text: expect.any(String), ring: expect.any(String) });
    }
  });

  it("gives every known role a dedicated color, not the neutral fallback", () => {
    const fallback = organizationRoleColor("not-a-role");
    for (const role of ORGANIZATION_MEMBER_ROLES) expect(organizationRoleColor(role)).not.toBe(fallback);
  });

  it("falls back to a neutral gray for an unknown role", () => {
    expect(organizationRoleColor("unknown").text).toBe("#a3a3a3");
  });
});
