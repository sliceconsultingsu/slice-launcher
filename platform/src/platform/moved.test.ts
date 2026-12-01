import { describe, expect, it } from "vitest";
import { notServed, parseHidden, parseMoved, staying } from "./moved";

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

  it("reads the built-in apps that are switched off, ignoring anything that is not an ID", () => {
    expect([...parseHidden("example, other-app")]).toEqual(["example", "other-app"]);
    for (const setting of [undefined, null, "", "none!", "../x", 7])
      expect(parseHidden(setting).size).toBe(0);
    // The word the smoke check uses to switch nothing off names no app that exists.
    expect([...parseHidden("none")]).toEqual(["none"]);
  });

  it("leaves a moved app and a hidden app out of a catalog", () => {
    const catalog = [{ id: "alumni" }, { id: "example" }, { id: "ledger" }];
    const unserved = notServed(parseMoved("alumni:alumni-directory"), parseHidden("example"));
    expect([...unserved].sort()).toEqual(["alumni", "example"]);
    expect(staying(catalog, unserved)).toEqual([{ id: "ledger" }]);
    expect(staying(catalog, notServed(parseMoved(""), parseHidden("")))).toEqual(catalog);
  });
});
