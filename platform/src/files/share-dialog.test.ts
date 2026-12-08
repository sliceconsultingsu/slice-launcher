import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FileView } from "./service";
import { ShareDialogView, matches } from "./share-dialog";

// Made-up people.
const file = { id: "f1", name: "plan.md", owner: { id: "ana", name: "Ana Reyes" } } as FileView;
const people = [
  { id: "ana", name: "Ana Reyes" },
  { id: "max", name: "Max Chen" },
  { id: "lee", name: "Lee Park" },
  { id: "mai", name: "Mai Tran" },
];
const render = (over: Partial<Parameters<typeof ShareDialogView>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(ShareDialogView, {
      file,
      shares: [{ member: { id: "max", name: "Max Chen" }, role: "editor" }],
      people,
      query: "",
      busy: false,
      error: null,
      onQuery: () => {},
      onShare: () => {},
      onClose: () => {},
      ...over,
    }),
  );

describe("sharing a file", () => {
  it("lists who it is shared with, each with a role to change and a way to remove them", () => {
    const html = render();
    expect(html).toContain("Share plan.md");
    expect(html).toContain('<span class="manage-name">Max Chen</span>');
    expect(html).toContain('<span class="sr-only">Role for Max Chen</span>');
    expect(html).toMatch(
      /<option value="viewer">Viewer<\/option><option value="editor" selected="">Editor<\/option>/,
    );
    expect(html).toContain('Remove<span class="sr-only"> Max Chen</span>');
  });

  it("says when only its owner can open it", () => {
    expect(render({ shares: [] })).toContain("Only you can open this file.");
  });

  it("finds people by name as it is typed in, leaving out the owner and anyone already there", () => {
    expect(render()).toContain("Add a person");
    const html = render({ query: "ma" });
    expect(html).toContain("Add Mai Tran");
    expect(html).not.toContain("Add Max Chen");
    expect(html).not.toContain("Add Ana Reyes");
    expect(matches(people, "an", ["max"], "ana").map((person) => person.name)).toEqual([
      "Mai Tran",
    ]);
    expect(matches(people, "", [], "ana")).toEqual([]);
    expect(matches(people, "PARK", [], "ana").map((person) => person.id)).toEqual(["lee"]);
  });

  it("says when nobody matches, and shows what went wrong", () => {
    expect(render({ query: "zz" })).toContain("Nobody by that name.");
    expect(render({ error: "Choose an active member of Slice." })).toContain(
      '<p class="notice error-notice" role="alert">Choose an active member of Slice.</p>',
    );
  });

  it("says what each role can do", () => {
    const html = render();
    expect(html).toContain("<dt>Viewer</dt><dd>Opens and downloads it.</dd>");
    expect(html).toContain("<dt>Editor</dt><dd>Also puts a newer version in its place.</dd>");
  });
});
