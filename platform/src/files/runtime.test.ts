import { describe, expect, it } from "vitest";
import { filesEnabled } from "./runtime";

describe("the switch for Files", () => {
  const bucket = {};

  it("is on only for the exact setting and a bound bucket", () => {
    expect(filesEnabled({ FILES_ENABLED: "true", FILES: bucket })).toBe(true);
  });

  it("stays off for anything else", () => {
    expect(filesEnabled({ FILES_ENABLED: "TRUE", FILES: bucket })).toBe(false);
    expect(filesEnabled({ FILES_ENABLED: "1", FILES: bucket })).toBe(false);
    expect(filesEnabled({ FILES_ENABLED: "true" })).toBe(false);
    expect(filesEnabled({ FILES: bucket })).toBe(false);
    expect(filesEnabled({})).toBe(false);
  });
});
