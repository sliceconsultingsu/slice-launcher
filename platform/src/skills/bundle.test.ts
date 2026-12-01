import { describe, expect, it } from "vitest";
import { checkChanges, checkVersion, parseSkill, readChanges, type SkillFile } from "./bundle";

const SKILL =
  "---\nname: Slice slides\ndescription: Build a deck the Slice way.\n---\n\n# How\nOne message a slide.";

describe("SKILL.md", () => {
  it("reads the name, description and instructions", () => {
    expect(parseSkill(SKILL)).toEqual({
      name: "Slice slides",
      description: "Build a deck the Slice way.",
      body: "# How\nOne message a slide.",
    });
  });

  it("reads Windows line endings, quoted values and ignores other keys", () => {
    expect(
      parseSkill(
        "---\r\nname: \"Slice slides\"\r\nlicense: none\r\ndescription: 'A deck.'\r\n---\r\nDo it.",
      ),
    ).toEqual({ name: "Slice slides", description: "A deck.", body: "Do it." });
  });

  it.each([
    ["# no front matter", /starts with three lines/],
    ["---\nname: A\ndescription: d\nbody with no closing line", /starts with three lines/],
    ["---\ndescription: x\n---\nbody", /name/],
    ["---\nname: A\n---\nbody", /description/],
    [`---\nname: A\ndescription: ${"x".repeat(201)}\n---\nb`, /200 characters/],
    [`---\nname: ${"x".repeat(81)}\ndescription: d\n---\nb`, /80 characters/],
    [`---\nname: A\ndescription: d\n---\n${"x".repeat(20_001)}`, /20,000 characters/],
    ["---\nname: A\ndescription: d\n---\n", /needs instructions/],
  ])("refuses a SKILL.md it cannot use: %#", (text, message) => {
    expect(() => parseSkill(text)).toThrow(message);
  });

  it("shows the lines to write when there is no front matter", () => {
    expect(() => parseSkill("Just do it.")).toThrow(
      "SKILL.md starts with three lines of front matter, then the instructions:\n---\nname: The skill's name\ndescription: One line on what it helps an AI do\n---",
    );
  });
});

describe("what one call changes", () => {
  const file = (path: string) => ({ path, text: "x" });

  it("reads text and base64 into bytes with their types", () => {
    const { files, remove } = readChanges(
      {
        files: [file("SKILL.md"), { path: "media/a.png", base64: "AAEC" }],
        remove: ["references/old.md"],
      },
      1e6,
    );
    expect(files.map(({ path, type }) => [path, type])).toEqual([
      ["SKILL.md", "text/markdown; charset=utf-8"],
      ["media/a.png", "image/png"],
    ]);
    expect([...files[1].body]).toEqual([0, 1, 2]);
    expect(remove).toEqual(["references/old.md"]);
  });

  it("takes an SVG as text", () => {
    expect(readChanges({ files: [{ path: "logo.svg", text: "<svg/>" }] }, 1e6).files).toHaveLength(
      1,
    );
  });

  it("refuses a path that is unusable, listed twice, or both sent and removed", () => {
    expect(() => readChanges({ files: [file("../a.md")] }, 1e6)).toThrow(/not a usable file path/);
    expect(() => readChanges({ files: [file("a.md"), file("A.md")] }, 1e6)).toThrow(/listed twice/);
    expect(() => readChanges({ files: [file("a.md")], remove: ["a.md"] }, 1e6)).toThrow(
      /both sent and removed/,
    );
    expect(() => readChanges({ files: [file("a.zip")] }, 1e6)).toThrow(
      /Allowed: md, txt, csv, json, png, jpg, jpeg, gif, webp, svg, pdf, pptx, potx, docx, xlsx/,
    );
    expect(() => readChanges({ files: [{ path: "a.png", text: "x" }] }, 1e6)).toThrow(/base64/);
    expect(() => readChanges({ files: [{ path: "media/deck.pptx", text: "x" }] }, 1e6)).toThrow(
      '"media/deck.pptx" must be sent as base64.',
    );
    expect(() =>
      readChanges({ files: [{ path: "a.md", text: "x", base64: "AA==" }] }, 1e6),
    ).toThrow(/either text or base64/);
    expect(() => readChanges({ files: [file("a.md")] }, 0)).toThrow(/more than/);
    expect(() => readChanges({ files: [] }, 1e6)).toThrow(/at least one file/);
    expect(() => readChanges({ files: [], remove: ["../x"] }, 1e6)).toThrow(
      /not a usable file path/,
    );
    expect(() => readChanges({ nonsense: true }, 1e6)).toThrow();
  });
});

describe("a whole version", () => {
  const f = (path: string, size = 1): SkillFile => ({
    path,
    type: "text/markdown; charset=utf-8",
    size,
    hash: "h",
  });
  const picture = (path: string, size: number): SkillFile => ({
    ...f(path, size),
    type: "image/png",
  });

  it("holds a document to the size a picture may be", () => {
    const deck = (size: number): SkillFile => ({ ...f("media/deck.pptx", size), type: "x" });
    expect(() => checkVersion([f("SKILL.md"), deck(10 * 1024 * 1024)])).not.toThrow();
    expect(() => checkVersion([f("SKILL.md"), deck(10 * 1024 * 1024 + 1)])).toThrow(
      '"media/deck.pptx" is larger than 10 MB.',
    );
  });

  it("accepts a skill within its limits", () => {
    expect(() =>
      checkVersion([f("SKILL.md"), picture("media/a.png", 10 * 1024 * 1024)]),
    ).not.toThrow();
  });

  it("refuses a version over its limits or without SKILL.md", () => {
    expect(() => checkVersion([f("a.md")])).toThrow(/needs a SKILL.md/);
    expect(() =>
      checkVersion([f("SKILL.md"), ...Array.from({ length: 100 }, (_, i) => f(`r/${i}.md`))]),
    ).toThrow(/100 files/);
    expect(() => checkVersion([f("SKILL.md"), f("r/a.md", 512 * 1024 + 1)])).toThrow(/512 KB/);
    expect(() =>
      checkVersion([f("SKILL.md"), picture("media/a.png", 10 * 1024 * 1024 + 1)]),
    ).toThrow(/10 MB/);
    expect(() =>
      checkVersion([
        f("SKILL.md"),
        picture("media/a.png", 9 * 1024 * 1024),
        picture("media/b.png", 9 * 1024 * 1024),
        picture("media/c.png", 9 * 1024 * 1024),
      ]),
    ).toThrow(/25 MB/);
  });
});

describe("files that arrive already as bytes", () => {
  const body = new Uint8Array([1]);
  const many = (count: number) =>
    Array.from({ length: count }, (_, n) => ({ path: `references/${n}.md`, body }));

  it("are held to the same count and path limits as a tool call", () => {
    expect(() => checkChanges(many(101), [], 1e6)).toThrow(
      "One call can send up to 100 files and remove up to 100.",
    );
    expect(() =>
      checkChanges(
        [],
        many(101).map((file) => file.path),
        1e6,
      ),
    ).toThrow("One call can send up to 100 files and remove up to 100.");
    expect(() => checkChanges([{ path: `${"a".repeat(198)}.md`, body }], [], 1e6)).toThrow(
      /not a usable file path/,
    );
    expect(() => checkChanges([], [`${"a".repeat(198)}.md`], 1e6)).toThrow(
      /not a usable file path/,
    );
    expect(checkChanges(many(100), [], 1e6).files).toHaveLength(100);
  });

  it("name a removed file once however often it is listed", () => {
    expect(checkChanges([], ["a.md", "a.md", "b.md"], 1e6).remove).toEqual(["a.md", "b.md"]);
  });
});
