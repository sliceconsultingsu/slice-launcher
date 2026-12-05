import { describe, expect, it } from "vitest";
import {
  ACCOUNT_SCREENS,
  accountScreenForHash,
  movedFromAccount,
  placesFor,
  sectionForHash,
  sectionsFor,
} from "./places";

describe("which screens a person is shown on Organization and Platform", () => {
  it("shows an ordinary member the firm's people and nothing about running Slice OS", () => {
    expect(sectionsFor("organization", ["members.read"])).toEqual(["roster", "members"]);
    expect(sectionsFor("platform", ["members.read"])).toEqual([]);
    expect(placesFor(["members.read"])).toEqual(["organization"]);
  });

  it("shows someone who only assigns teams the positions and projects, not the member list", () => {
    expect(sectionsFor("organization", ["projects.manage"])).toEqual(["roster"]);
  });

  it("shows each Platform screen only to someone with its permission", () => {
    expect(sectionsFor("platform", ["levels.manage"])).toEqual(["levels"]);
    expect(sectionsFor("platform", ["audit.read"])).toEqual(["history"]);
    expect(sectionsFor("platform", ["levels.manage", "audit.read"])).toEqual(["levels", "history"]);
    expect(placesFor(["audit.read"])).toEqual(["platform"]);
  });

  it("links someone with no permissions to neither page", () => {
    expect(placesFor([])).toEqual([]);
    expect(sectionsFor("organization", [])).toEqual([]);
  });

  it("keeps every such screen off the account page", () => {
    expect(
      sectionsFor("account", ["members.manage", "projects.manage", "levels.manage", "audit.read"]),
    ).toEqual([]);
  });
});

describe("the screen an address names", () => {
  it("is one of that page's own screens", () => {
    expect(sectionForHash("organization", "#members")).toBe("members");
    expect(sectionForHash("platform", "#activity")).toBe("history");
  });

  it("is nothing for another page's screen, or no screen at all", () => {
    expect(sectionForHash("organization", "#activity")).toBeNull();
    expect(sectionForHash("platform", "")).toBeNull();
    expect(sectionForHash("account", "#members")).toBeNull();
  });
});

describe("addresses of the old account page", () => {
  it("lead to where each screen is now", () => {
    expect(movedFromAccount("#positions-and-projects")).toBe(
      "/organization#positions-and-projects",
    );
    expect(movedFromAccount("#members")).toBe("/organization#members");
    expect(movedFromAccount("#access-levels")).toBe("/platform#access-levels");
    expect(movedFromAccount("#activity")).toBe("/platform#activity");
    expect(movedFromAccount("#connected-apps")).toBe("/connect-ai#connected-apps");
  });

  it("stay on the account page for what is still there", () => {
    expect(movedFromAccount("")).toBeNull();
    expect(movedFromAccount("#overview")).toBeNull();
    expect(movedFromAccount("#profile")).toBeNull();
  });
});

describe("the screens of a person's own account", () => {
  it("are the overview and the profile, each a screen of its own", () => {
    expect(Object.values(ACCOUNT_SCREENS).map((screen) => screen.label)).toEqual([
      "Overview",
      "Profile",
    ]);
  });

  it("opens the profile when the address asks for it, and the overview otherwise", () => {
    expect(accountScreenForHash("#profile")).toBe("profile");
    expect(accountScreenForHash("")).toBe("overview");
    expect(accountScreenForHash("#anything-else")).toBe("overview");
  });
});
