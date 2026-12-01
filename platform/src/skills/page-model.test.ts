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
  cleanName,
  folderFor,
  planAdd,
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

describe("a file name from a person's computer", () => {
  it("is cleaned into a name a skill can hold", () => {
    expect(cleanName("Title Slide (final).PNG")).toBe("Title-Slide-final.png");
    expect(cleanName("  deck   template.pptx ")).toBe("deck-template.pptx");
    expect(cleanName("Résumé – Q3.pdf")).toBe("Resume-Q3.pdf");
    expect(cleanName("_draft notes.md")).toBe("draft-notes.md");
    expect(cleanName("chart_rules-v2.MD")).toBe("chart_rules-v2.md");
  });

  it("is refused when nothing usable is left or a skill cannot hold that kind", () => {
    for (const name of ["notes", ".env", "archive.zip", "???.png", "script.py", "", "a.pptx.exe"])
      expect(cleanName(name)).toBeNull();
  });

  it("is cut short when it is very long, keeping its ending", () => {
    const cleaned = cleanName(`${"a".repeat(300)}.png`)!;
    expect(cleaned).toHaveLength(84);
    expect(cleaned.endsWith(".png")).toBe(true);
  });

  it("goes with the media unless it is text", () => {
    expect(folderFor("a.png")).toBe("media");
    expect(folderFor("deck.pptx")).toBe("media");
    expect(folderFor("rules.md")).toBe("references");
  });
});

describe("what adding some files would do", () => {
  const existing = [f("SKILL.md"), f("media/title-slide.png"), f("references/rules.md")];
  const chosen = (name: string, size = 1000) => ({ name, size });

  it("gives each a path in its group and says when it replaces a file", () => {
    expect(
      planAdd([chosen("Cover Slide.PNG"), chosen("deck.pptx"), chosen("Checklist.md")], existing),
    ).toEqual([
      {
        name: "Cover Slide.PNG",
        size: 1000,
        folder: "media",
        path: "media/Cover-Slide.png",
        replaces: false,
        problem: null,
      },
      {
        name: "deck.pptx",
        size: 1000,
        folder: "media",
        path: "media/deck.pptx",
        replaces: false,
        problem: null,
      },
      {
        name: "Checklist.md",
        size: 1000,
        folder: "references",
        path: "references/Checklist.md",
        replaces: false,
        problem: null,
      },
    ]);
    expect(planAdd([chosen("title-slide.png")], existing)[0]).toMatchObject({
      path: "media/title-slide.png",
      replaces: true,
    });
  });

  it("takes the place of a file that differs only in capitals, under that file's own name", () => {
    expect(planAdd([chosen("Rules.MD")], existing)[0]).toMatchObject({
      path: "references/rules.md",
      replaces: true,
      problem: null,
    });
  });

  it("puts SKILL.md at the top of the skill, where the instructions live", () => {
    expect(planAdd([chosen("skill.MD")], [])[0]).toMatchObject({
      path: "SKILL.md",
      replaces: false,
      problem: null,
    });
    expect(planAdd([chosen("SKILL.md")], existing)[0]).toMatchObject({
      path: "SKILL.md",
      replaces: true,
    });
  });

  it("puts a file in the group the person chose", () => {
    expect(planAdd([chosen("before.png")], existing, { 0: "examples" })[0]).toMatchObject({
      folder: "examples",
      path: "examples/before.png",
    });
  });

  it("says why a file cannot be added", () => {
    const [kind, large, text, twice] = planAdd(
      [
        chosen("archive.zip"),
        chosen("huge.png", 10 * 1024 * 1024 + 1),
        chosen("long.md", 512 * 1024 + 1),
        chosen("SKILL.md"),
      ],
      existing,
      { 3: "references" },
    );
    expect(kind).toMatchObject({ path: null, problem: "A skill cannot hold this kind of file." });
    expect(large).toMatchObject({ path: "media/huge.png", problem: "Larger than 10 MB." });
    expect(text).toMatchObject({ problem: "Larger than 512 KB." });
    // The instructions live at the top of the skill, whatever group was chosen.
    expect(twice).toMatchObject({ path: "SKILL.md", replaces: true, problem: null });
    expect(
      planAdd([chosen("a.png"), chosen("A.PNG")], existing).map((item) => item.problem),
    ).toEqual([null, "Another file being added has this name."]);
  });
});

describe("the instructions a person starts from by hand", () => {
  it("are a SKILL.md the skill accepts, named as the skill was when it was started", async () => {
    const { starterSkill } = await import("./page-model");
    const { parseSkill } = await import("./bundle");
    const text = starterSkill("Slice\n slides", "Build a deck\nthe Slice way.");
    expect(
      text.startsWith("---\nname: Slice slides\ndescription: Build a deck the Slice way.\n---\n"),
    ).toBe(true);
    expect(parseSkill(text)).toMatchObject({
      name: "Slice slides",
      description: "Build a deck the Slice way.",
    });
    // A skill with nothing said about it still starts as something that can be saved.
    expect(parseSkill(starterSkill("", ""))).toMatchObject({ name: "My skill" });
  });
});
