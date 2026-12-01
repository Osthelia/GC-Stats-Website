import { describe, expect, it } from "vitest";
import {
  PERSON_CHANGE_REQUEST_FIELDS,
  TEAM_CHANGE_REQUEST_FIELDS,
  fieldsForSubject,
  readBooleanValue,
  readFieldValue,
  readSelectValue,
  readTagsValue,
} from "./change-request-fields";

describe("fieldsForSubject", () => {
  it("returns the fields of each subject", () => {
    expect(fieldsForSubject("team")).toBe(TEAM_CHANGE_REQUEST_FIELDS);
    expect(fieldsForSubject("person")).toBe(PERSON_CHANGE_REQUEST_FIELDS);
  });

  it("has unique keys, and only a website field on teams", () => {
    for (const fields of [TEAM_CHANGE_REQUEST_FIELDS, PERSON_CHANGE_REQUEST_FIELDS]) {
      const keys = fields.map((f) => f.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
    expect(TEAM_CHANGE_REQUEST_FIELDS.some((f) => f.key === "socials.website")).toBe(true);
    expect(PERSON_CHANGE_REQUEST_FIELDS.some((f) => f.key === "socials.website")).toBe(false);
  });

  it("marks the name and handle as required, and gives selects their options", () => {
    expect(TEAM_CHANGE_REQUEST_FIELDS.find((f) => f.key === "name")?.required).toBe(true);
    expect(PERSON_CHANGE_REQUEST_FIELDS.find((f) => f.key === "handle")?.required).toBe(true);
    for (const f of [...TEAM_CHANGE_REQUEST_FIELDS, ...PERSON_CHANGE_REQUEST_FIELDS]) {
      if (f.type === "select") expect(f.options?.length).toBeGreaterThan(0);
      if (f.type === "tags") expect(f.maxItems).toBeGreaterThan(0);
    }
  });
});

describe("value readers", () => {
  const entity = { name: "Team", isActive: 1, tags: ["a", 2, "b"], pronouns: 1, nothing: null, socials: { twitter: "https://x.com/a" } };

  it("reads a dot path", () => {
    expect(readFieldValue(entity, "socials.twitter")).toBe("https://x.com/a");
    expect(readFieldValue(entity, "name")).toBe("Team");
  });

  it("returns an empty string for a missing path or a non string", () => {
    expect(readFieldValue(entity, "socials.discord")).toBe("");
    expect(readFieldValue(entity, "name.deeper")).toBe("");
    expect(readFieldValue(entity, "isActive")).toBe("");
  });

  it("reads booleans, tags and selects", () => {
    expect(readBooleanValue(entity, "isActive")).toBe(true);
    expect(readBooleanValue(entity, "missing")).toBe(false);
    expect(readTagsValue(entity, "tags")).toEqual(["a", "b"]);
    expect(readTagsValue(entity, "name")).toEqual([]);
    expect(readSelectValue(entity, "pronouns")).toBe("1");
    expect(readSelectValue(entity, "nothing")).toBe("");
  });
});
