import { describe, expect, it } from "vitest";
import { groupOf, skillType } from "./rules";

describe("a skill's files", () => {
  it("sorts a path into its group", () => {
    expect(groupOf("SKILL.md")).toBe("instructions");
    expect(groupOf("references/chart-rules.md")).toBe("references");
    expect(groupOf("examples/market-sizing.md")).toBe("examples");
    expect(groupOf("media/title.png")).toBe("media");
    expect(groupOf("logo.svg")).toBe("media");
    expect(groupOf("notes.txt")).toBe("other");
  });

  it("puts a picture among the examples with the examples", () => {
    expect(groupOf("examples/before.png")).toBe("examples");
  });

  it("allows text and pictures and nothing else", () => {
    expect(skillType("a.md")).toEqual({ type: "text/markdown; charset=utf-8", kind: "text" });
    expect(skillType("a.SVG")?.kind).toBe("picture");
    expect(skillType("media/a.jpeg")).toEqual({ type: "image/jpeg", kind: "picture" });
    for (const path of ["a.html", "a.js", "a.py", "a.pptx", "a.pdf", "a"])
      expect(skillType(path)).toBeNull();
  });
});
