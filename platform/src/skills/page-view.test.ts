import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SkillListed, SkillPage } from "./contracts";
import { MEDIA, SkillContent, type SkillLoad } from "./page-view";
import { groupOf, skillType } from "./rules";

const f = (path: string, size = 2048): SkillListed => ({
  path,
  group: groupOf(path),
  size,
  kind: skillType(path)?.kind ?? "text",
});
const page = (over: Partial<SkillPage> = {}): SkillPage => ({
  id: "slice-slides",
  name: "Slice slides",
  description: "Build a deck the Slice way.",
  version: 4,
  instructions: "# How to build a deck\n\nOne message a slide.",
  files: [
    f("SKILL.md"),
    f("references/chart-rules.md"),
    f("examples/market-sizing.md"),
    f("media/title-slide.png"),
    f("media/logo.svg"),
  ],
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
const owner = { role: "owner" as const, canManage: true };
const noop = () => {};
const actions = {
  onSelect: noop,
  onEdit: noop,
  onType: noop,
  onCancel: noop,
  onSave: noop,
  onLive: noop,
  onAdd: noop,
  onPopup: noop,
  onShowNewer: noop,
  onPick: noop,
  onFolder: noop,
  onAddFiles: noop,
  onCancelAdd: noop,
  onRemove: noop,
  onWrite: noop,
  onWriting: noop,
  onSaveWriting: noop,
  onCancelWriting: noop,
  reload: noop,
};
const show = (load: SkillLoad, props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    createElement(SkillContent, { skillId: "slice-slides", load, actions, ...props }),
  );
const loaded = (over: Partial<SkillPage> = {}): SkillLoad => ({ kind: "loaded", page: page(over) });

describe("a skill's page", () => {
  it("shows a viewer the instructions, the groups and the pictures, and a way to add it", () => {
    const html = show(loaded());
    expect(html).toContain("<h1>Slice slides</h1>");
    expect(html).toContain("Live, version 4");
    for (const title of ["Start here", "References", "Examples", "Media"])
      expect(html).toContain(title);
    expect(html).not.toContain("Other files");
    expect(html).toContain("One message a slide.");
    expect(html).toContain(
      'src="/api/skills/slice-slides/file?path=media%2Ftitle-slide.png&amp;v=4"',
    );
    expect(html).toContain('alt="Title slide"');
    expect(html).toContain("Add to your AI");
    for (const hidden of [">History<", ">Share<", ">Edit<", "Make it live"])
      expect(html).not.toContain(hidden);
  });

  it("shows who owns it beside its name, each a link to that person's profile", () => {
    const html = show(loaded(), {
      owners: [{ id: "ana", name: "Ana Example", title: "Project manager", made: true }],
    });
    expect(html).toContain('aria-label="Owners of Slice slides"');
    expect(html).toContain('<a class="owner-link" href="/people/ana">');
    expect(html).toContain("<strong>Ana Example</strong>");
    expect(html).toContain("Owner, started this skill");
    // Someone who was not told who owns it is shown no owners at all.
    expect(show(loaded())).not.toContain("owner-chips");
  });

  it("says so once it is added, and offers to remove it", () => {
    const html = show(loaded({ added: true }));
    expect(html).toContain("Added to your AI");
    expect(html).toContain(">Remove<");
    expect(html).not.toContain(">Add to your AI<");
  });

  it("gives an owner History, Share and Edit, and no button to add what their AI already reads", () => {
    const html = show(loaded(owner), { selected: "references/chart-rules.md", text: "# Rules" });
    for (const shown of [">History<", ">Share<", ">Edit<"]) expect(html).toContain(shown);
    expect(html).not.toContain("Add to your AI");
    expect(html).not.toContain("Make it live");
  });

  it("offers an owner Make it live while a preview is showing, and an editor only once something is live", () => {
    const preview = { version: 5, previewVersion: 5 };
    expect(show(loaded({ ...owner, ...preview }))).toContain("Make it live");
    const editor = { role: "editor" as const, canManage: false, ...preview };
    expect(show(loaded(editor))).toContain("Make it live");
    expect(show(loaded({ ...editor, liveVersion: null }))).not.toContain("Make it live");
  });

  it("never renders HTML that a member wrote", () => {
    const html = show(
      loaded({ instructions: "Hello <script>alert(1)</script><img src=x onerror=alert(1)>" }),
    );
    expect(html).toContain("Hello");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onerror");
    const text = show(loaded(), {
      selected: "references/chart-rules.md",
      text: "<b>bold</b> **strong**",
    });
    expect(text).not.toContain("<b>");
    expect(text).toContain("<strong>strong</strong>");
    const plain = show(loaded({ files: [f("SKILL.md"), f("notes.txt")] }), {
      selected: "notes.txt",
      text: "<b>not markup</b>",
    });
    expect(plain).toContain("&lt;b&gt;not markup&lt;/b&gt;");
  });

  it("puts only pictures in an image", () => {
    // The bar's own mark is an image too; what matters is which of the skill's files are.
    const shown = (html: string) =>
      [...html.matchAll(/<img[^>]+src="\/api\/skills\/[^"]*path=([^&"]+)/g)].map((found) =>
        decodeURIComponent(found[1]),
      );
    expect(
      shown(show(loaded(), { selected: "references/chart-rules.md", text: "# Rules" })),
    ).toEqual([]);
    expect(shown(show(loaded(), { selected: "media/logo.svg" }))).toEqual(["media/logo.svg"]);
    expect(shown(show(loaded(), { selected: MEDIA }))).toEqual([
      "media/logo.svg",
      "media/title-slide.png",
    ]);
    expect(shown(show(loaded()))).toEqual(["media/logo.svg", "media/title-slide.png"]);
  });

  it("lists a document as a file to download, never as a picture", () => {
    const withDeck = loaded({
      files: [f("SKILL.md"), f("media/title-slide.png"), f("media/template.pptx", 3 * 1024 * 1024)],
    });
    const start = show(withDeck);
    expect(start).toContain("Template");
    expect(start).not.toMatch(/<img[^>]+template\.pptx/);
    expect(show(withDeck, { selected: MEDIA })).toContain("1 picture and 1 document");
    const chosen = show(withDeck, { selected: "media/template.pptx" });
    expect(chosen).toContain("media/template.pptx · 3.0 MB");
    expect(chosen).toContain(
      'href="/api/skills/slice-slides/file?path=media%2Ftemplate.pptx&amp;v=4"',
    );
    expect(chosen).toContain(">Download<");
    expect(chosen).not.toContain(">Edit<");
    expect(chosen).not.toMatch(/<img[^>]+template\.pptx/);
  });

  it("lets an owner add files from their computer and remove one, and nobody else", () => {
    const mine = show(loaded(owner), { selected: "references/chart-rules.md", text: "# Rules" });
    expect(mine).toContain("Add files");
    expect(mine).toMatch(/<input[^>]+type="file"[^>]+multiple/);
    expect(mine).toContain(">Remove<");
    // The instructions are changed, never removed.
    expect(show(loaded(owner))).not.toContain(">Remove<");
    const theirs = show(loaded(), { selected: "references/chart-rules.md", text: "# Rules" });
    expect(theirs).not.toContain("Add files");
    expect(theirs).not.toContain('type="file"');
    expect(theirs).not.toContain(">Remove<");
  });

  it("shows what adding the chosen files would do before anything is saved", () => {
    const item = { size: 2048, folder: "media" as const, replaces: false, problem: null };
    const html = show(loaded(owner), {
      adding: [
        { ...item, name: "Cover Slide.PNG", path: "media/Cover-Slide.png" },
        { ...item, name: "title-slide.png", path: "media/title-slide.png", replaces: true },
        {
          ...item,
          name: "archive.zip",
          path: null,
          problem: "A skill cannot hold this kind of file.",
        },
      ],
    });
    expect(html).toContain('<h2 id="skill-file-title">Add files</h2>');
    expect(html).toContain("Cover Slide.PNG");
    expect(html).toContain("<code>media/Cover-Slide.png</code>");
    expect(html).toContain("Replaces the file there now.");
    expect(html).toContain("Left out: A skill cannot hold this kind of file.");
    expect(html).toMatch(/<option value="media" selected="">Media<\/option>/);
    expect(html).toContain("Add 2 files as a preview");
    expect(html).toContain("Cancel");
    // While adding, the file that was open is not shown.
    expect(html).not.toContain("One message a slide.");
  });

  it("offers nothing to add when no chosen file can be", () => {
    const html = show(loaded(owner), {
      adding: [
        {
          name: "a.zip",
          size: 1,
          folder: "media",
          path: null,
          replaces: false,
          problem: "A skill cannot hold this kind of file.",
        },
      ],
    });
    expect(html).toMatch(/<button[^>]+disabled=""[^>]*>Add as a preview<\/button>/);
  });

  it("opens a text file for editing with what it holds", () => {
    const html = show(loaded(owner), {
      selected: "references/chart-rules.md",
      text: "# Rules",
      draft: "# Rules, changed",
    });
    expect(html).toContain("<textarea");
    expect(html).toContain("# Rules, changed");
    expect(html).toContain("Save as preview");
  });

  it("hands an empty skill to its maker's AI in one line", () => {
    const html = show(
      loaded({ ...owner, version: 0, liveVersion: null, files: [], instructions: "" }),
      {
        connected: false,
      },
    );
    expect(html).toContain("Nothing here yet");
    expect(html).toContain(
      "Build my Slice skill. Skill ID: slice-slides. Read slice_skill_guide first and follow it.",
    );
    expect(html).toContain("Your AI is not connected to Slice yet");
    expect(html).toContain("Not built yet");
  });

  it("lets the owner of an empty skill start it from files on their computer", () => {
    const empty = { ...owner, version: 0, liveVersion: null, files: [], instructions: "" };
    const blank = show(loaded(empty));
    expect(blank).toContain("<h3>Build it with your AI</h3>");
    expect(blank).toContain("<h3>Or build it by hand</h3>");
    expect(blank).toContain("bring its files from your computer, starting with SKILL.md");
    expect(blank).toContain(">Write the instructions</button>");
    expect(blank).toMatch(/<input[^>]+type="file"/);
    // Someone who may only read an empty skill is offered neither.
    const reading = show(loaded({ ...empty, role: "viewer", canManage: false }));
    expect(reading).not.toContain("Or build it by hand");
    const item = { size: 300, folder: "media" as const, replaces: false, problem: null };
    const without = show(loaded(empty), {
      adding: [{ ...item, name: "title.png", path: "media/title.png" }],
    });
    expect(without).toContain("A skill starts with a SKILL.md");
    expect(without).toMatch(/<button[^>]+disabled=""[^>]*>Add 1 file as a preview<\/button>/);
    const withIt = show(loaded(empty), {
      adding: [
        { ...item, name: "SKILL.md", path: "SKILL.md", folder: "references" as const },
        { ...item, name: "title.png", path: "media/title.png" },
      ],
    });
    expect(withIt).not.toContain("A skill starts with a SKILL.md");
    expect(withIt).toContain(">Add 2 files as a preview</button>");
    // The instructions are not in a group, so there is no group to choose for them.
    expect(withIt.match(/<select/g)).toHaveLength(1);
    expect(withIt).not.toContain("Nothing here yet");
  });

  it("lets the owner of an empty skill write its instructions on the page", () => {
    const empty = { ...owner, version: 0, liveVersion: null, files: [], instructions: "" };
    const text = "---\nname: Slice slides\ndescription: Build a deck.\n---\n\n# Slice slides\n";
    const html = show(loaded(empty), { writing: { name: "SKILL.md", text } });
    expect(html).toContain('<h2 id="skill-file-title">Write the instructions</h2>');
    expect(html).toContain("name: Slice slides");
    expect(html).toContain('type="submit">Save as preview</button>');
    expect(html).toContain("Saving makes the skill&#x27;s first version");
    // The instructions have one name and no group to choose.
    expect(html).not.toContain("<span>Name</span>");
    expect(html).not.toContain("<select");
    expect(html).not.toContain("Nothing here yet");
    // Nothing written is nothing to save.
    expect(show(loaded(empty), { writing: { name: "SKILL.md", text: "  " } })).toMatch(
      /<button[^>]+disabled=""[^>]*>Save as preview<\/button>/,
    );
  });

  it("lets someone who runs a skill start a new text file in it by hand", () => {
    const html = show(loaded(owner));
    expect(html).toContain(">New file</button>");
    expect(show(loaded())).not.toContain(">New file</button>");
    const unnamed = show(loaded(owner), { writing: { name: "", text: "" } });
    expect(unnamed).toContain('<h2 id="skill-file-title">New file</h2>');
    expect(unnamed).toContain("End the name in .md, .txt, .csv or .json.");
    expect(unnamed).toMatch(/<button[^>]+disabled=""[^>]*>Save as preview<\/button>/);
    const named = show(loaded(owner), { writing: { name: "check list.md", text: "- one" } });
    expect(named).toContain("Saved as <code>references/check-list.md</code>.");
    expect(named).toContain('type="submit">Save as preview</button>');
    const moved = show(loaded(owner), {
      writing: { name: "check list.md", text: "- one", folder: "examples" },
    });
    expect(moved).toContain("Saved as <code>examples/check-list.md</code>.");
    const wrong = show(loaded(owner), { writing: { name: "deck.exe", text: "x" } });
    expect(wrong).toContain("It cannot be added: A skill cannot hold this kind of file.");
    expect(wrong).toMatch(/<button[^>]+disabled=""[^>]*>Save as preview<\/button>/);
  });

  it("says what is wrong when there is nothing to show", () => {
    expect(show({ kind: "loading" })).toContain("Loading this skill");
    expect(
      show({
        kind: "missing",
        message: "This skill is offline. Ask its owners when it will be back.",
      }),
    ).toContain("This skill is offline.");
    expect(show({ kind: "failed", message: "Check your connection, then try again." })).toContain(
      "Try again",
    );
  });

  it("offers a newer version instead of losing what is being typed", () => {
    const html = show(loaded(owner), {
      selected: "references/chart-rules.md",
      text: "a",
      draft: "b",
      newer: 6,
    });
    expect(html).toContain("Version 6 was published while you were editing.");
  });
});
