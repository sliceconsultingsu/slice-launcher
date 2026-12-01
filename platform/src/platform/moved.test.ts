import { describe, expect, it } from "vitest";
import { parseMoved, staying } from "./moved";

describe("built-in apps that have moved", () => {
  it("reads each old ID and the app that replaced it", () => {
    expect([...parseMoved("alumni:alumni-directory, notes-old : notes")]).toEqual([
      ["alumni", "alumni-directory"],
      ["notes-old", "notes"],
    ]);
  });

  it("is empty when nothing is set", () => {
    for (const setting of [undefined, null, "", "   ", 7]) expect(parseMoved(setting).size).toBe(0);
  });

  it("ignores anything that is not two app IDs, so a mistake redirects nobody", () => {
    for (const setting of [
      "alumni",
      "alumni:",
      ":alumni-directory",
      "alumni:alumni",
      "alumni:https://example.com",
      "alumni:../account",
      "alumni:a:b",
      "Alumni:alumni-directory",
    ])
      expect(parseMoved(setting).size).toBe(0);
    // One bad pair does not spoil a good one.
    expect([...parseMoved("x:, alumni:alumni-directory")]).toEqual([
      ["alumni", "alumni-directory"],
    ]);
  });

  it("leaves a moved app out of a catalog", () => {
    const catalog = [{ id: "alumni" }, { id: "ledger" }];
    expect(staying(catalog, parseMoved("alumni:alumni-directory"))).toEqual([{ id: "ledger" }]);
    expect(staying(catalog, parseMoved(""))).toEqual(catalog);
  });
});
