import { describe, expect, it } from "vitest";
import type { SkillListed, SkillPage } from "./contracts";
import {
  groupFiles,
  labelOf,
  mediaNote,
  skillBrief,
  standing,
  standingBadge,
  useMessage,
} from "./page-model";
import { groupOf, skillType } from "./rules";

const f = (path: string): SkillListed => ({
  path,
  group: groupOf(path),
  size: 10,
  kind: skillType(path)?.kind ?? "text",
});
const page = (over: Partial<SkillPage> = {}): SkillPage => ({
  id: "slice-slides",
  name: "Slice slides",
  description: "Build a deck the Slice way.",
  version: 4,
  instructions: "# How",
  files: [],
  byHand: false,
  changedByHand: [],
  removedByHand: [],
  role: "viewer",
  canManage: false,
  added: false,
  liveVersion: 4,
  previewVersion: null,
  at: "2026-11-30T10:00:00Z",
  by: "Ana",
  ...over,
});

describe("a skill's files on its page", () => {
  it("are grouped in reading order and named plainly", () => {
    const groups = groupFiles([
      f("media/title-slide.png"),
      f("references/chart_rules.md"),
      f("references/brand.md"),
      f("SKILL.md"),
      f("notes.txt"),
      f("examples/market-sizing.md"),
    ]);
    expect(groups.map((group) => [group.title, group.files.map((file) => file.label)])).toEqual([
      ["Start here", ["Instructions"]],
      ["References", ["Brand", "Chart rules"]],
      ["Examples", ["Market sizing"]],
      ["Media", ["Title slide"]],
      ["Other files", ["Notes"]],
    ]);
  });

  it("leave out a group with nothing in it, but always start with the instructions", () => {
    expect(groupFiles([]).map((group) => group.title)).toEqual(["Start here"]);
    expect(groupFiles([f("SKILL.md")]).map((group) => group.id)).toEqual(["instructions"]);
  });

  it("are named from the file's name alone", () => {
    expect(labelOf("SKILL.md")).toBe("Instructions");
    expect(labelOf("references/deep/chart_rules-v2.md")).toBe("Chart rules v2");
    expect(labelOf("media/logo.svg")).toBe("Logo");
    expect(labelOf("media/2026.png")).toBe("2026");
  });
});

describe("where a skill stands", () => {
  it("is said in a few words", () => {
    expect(standing(page({ version: 0, liveVersion: null }))).toBe("Not built yet");
    expect(standing(page())).toBe("Live, version 4");
    expect(standing(page({ version: 5, previewVersion: 5 }))).toBe("Preview, version 5");
    expect(standing(page({ version: 3, liveVersion: null }))).toBe("Offline");
  });

  it("marks a preview as waiting and a live skill as active", () => {
    expect(standingBadge(page())).toBe("status-active");
    expect(standingBadge(page({ version: 5, previewVersion: 5 }))).toBe("status-pending");
    expect(standingBadge(page({ version: 0, liveVersion: null }))).toBe("");
  });
});

describe("the messages for a member's AI", () => {
  it("hand over an empty skill in one line", () => {
    expect(skillBrief({ id: "s-7k2m9q" })).toBe(
      "Build my Slice skill. Skill ID: s-7k2m9q. Read slice_skill_guide first and follow it.",
    );
  });

  it("ask for a skill to be used, by name and ID", () => {
    expect(useMessage({ id: "slice-slides", name: "Slice slides" })).toBe(
      'Use the Slice skill "Slice slides" (skill ID: slice-slides) for this. Read it with slice_skill_read first.\n\nWhat I want to do:\n',
    );
  });
});

describe("how much media a skill holds", () => {
  it("is counted in pictures and documents", () => {
    const note = (...paths: string[]) => mediaNote(paths.map(f));
    expect(note("media/a.png")).toBe("1 picture");
    expect(note("media/a.png", "media/b.svg", "notes.md")).toBe("2 pictures");
    expect(note("media/deck.pptx")).toBe("1 document");
    expect(note("media/a.png", "media/deck.pptx", "media/brand.pdf")).toBe(
      "1 picture and 2 documents",
    );
    expect(note("SKILL.md")).toBe("No pictures or documents");
  });
});
