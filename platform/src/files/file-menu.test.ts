import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FileMenuView, RenameField, actionsFor, deleteQuestion, leftFor } from "./file-menu";
import type { FileView } from "./service";

// A made-up file.
const file = (over: Partial<FileView> = {}): FileView => ({
  id: "f1",
  name: "plan.md",
  kind: "document",
  bytes: 10,
  version: 3,
  role: "owner",
  owner: { id: "ana", name: "Ana Reyes" },
  changedAt: "2026-12-07T11:00:00.000Z",
  changedBy: { id: "ana", name: "Ana Reyes" },
  madeBy: null,
  deletedAt: null,
  thumb: false,
  draw: "text",
  ...over,
});

describe("what a person can do with a file", () => {
  it("is everything but bringing it back, for its owner", () => {
    expect(actionsFor(file())).toEqual([
      "open",
      "download",
      "rename",
      "share",
      "versions",
      "new-version",
      "delete",
    ]);
  });

  it("is opening, downloading and versions, for an editor", () => {
    expect(actionsFor(file({ role: "editor" }))).toEqual([
      "open",
      "download",
      "versions",
      "new-version",
    ]);
  });

  it("is opening and downloading, for a viewer", () => {
    expect(actionsFor(file({ role: "viewer" }))).toEqual(["open", "download"]);
  });

  it("is only bringing it back, for the owner of a deleted file", () => {
    expect(actionsFor(file({ deletedAt: "2026-12-01T00:00:00.000Z" }))).toEqual(["restore"]);
  });

  it("leaves out opening a file the page cannot draw", () => {
    expect(actionsFor(file({ draw: null, role: "viewer" }))).toEqual(["download"]);
  });
});

describe("opening a file with an app", () => {
  const budget = (over: Partial<FileView> = {}) =>
    file({ name: "budget.csv", draw: "table", ...over });

  it("is offered straight after Open, when the person has an app for the file's ending", () => {
    expect(actionsFor(budget(), ["csv", "md"])).toEqual([
      "open",
      "open-with",
      "download",
      "rename",
      "share",
      "versions",
      "new-version",
      "delete",
    ]);
    // The ending is read whatever its letters' case.
    expect(actionsFor(budget({ name: "BUDGET.CSV" }), ["csv"])).toContain("open-with");
  });

  it("comes first for a file the page cannot draw", () => {
    expect(actionsFor(file({ name: "plan.docx", draw: null }), ["docx"]).slice(0, 2)).toEqual([
      "open-with",
      "download",
    ]);
  });

  it("is offered to a viewer too", () => {
    expect(actionsFor(budget({ role: "viewer" }), ["csv"])).toEqual([
      "open",
      "open-with",
      "download",
    ]);
  });

  it("is never offered for another ending, a name with none, or a deleted file", () => {
    expect(actionsFor(budget(), ["md"])).not.toContain("open-with");
    expect(actionsFor(budget({ name: "csv" }), ["csv"])).not.toContain("open-with");
    expect(actionsFor(budget({ deletedAt: "2026-12-01T00:00:00.000Z" }), ["csv"])).toEqual([
      "restore",
    ]);
  });

  it("is never offered where the page was told of no apps", () => {
    expect(actionsFor(budget())).not.toContain("open-with");
    expect(actionsFor(budget(), [])).not.toContain("open-with");
  });

  it("is offered for a file an app has, whatever its kind, so the app can be taken off it", () => {
    expect(actionsFor(budget(), [], true)).toContain("open-with");
    expect(actionsFor(budget(), [], false)).not.toContain("open-with");
  });

  it("is a line of the menu, in plain words", () => {
    const html = renderToStaticMarkup(
      createElement(FileMenuView, {
        file: budget(),
        openWith: ["csv"],
        open: true,
        onToggle: () => {},
        onAction: () => {},
      }),
    );
    expect(html).toContain(
      '<button type="button">Open with<span class="sr-only"> budget.csv</span>',
    );
    expect(html.indexOf(">Open<")).toBeLessThan(html.indexOf(">Open with<"));
    expect(html.indexOf(">Open with<")).toBeLessThan(html.indexOf(">Download<"));
  });
});

describe("the menu on a file", () => {
  const render = (over: Partial<FileView> = {}) =>
    renderToStaticMarkup(
      createElement(FileMenuView, {
        file: file(over),
        open: true,
        onToggle: () => {},
        onAction: () => {},
      }),
    );

  it("draws exactly what the person can do, in plain words", () => {
    const html = render();
    const labels = [...html.matchAll(/<li>(?:<button[^>]*>|<a[^>]*>)([^<]+)/g)].map(
      (match) => match[1],
    );
    expect(labels).toEqual([
      "Open",
      "Download",
      "Rename",
      "Share",
      "Versions",
      "Upload a newer version",
      "Delete",
    ]);
    expect(render({ role: "viewer" })).not.toContain("Rename");
    expect(render({ deletedAt: "2026-12-01T00:00:00.000Z" })).toMatch(/>Bring back</);
  });

  it("downloads with a link", () => {
    expect(render()).toContain('<a href="/api/files/f1/content?download=1" download="">Download');
  });

  it("names the file for screen readers, and is closed until asked", () => {
    const closed = renderToStaticMarkup(
      createElement(FileMenuView, {
        file: file(),
        open: false,
        onToggle: () => {},
        onAction: () => {},
      }),
    );
    expect(closed).toContain('aria-label="More for plan.md"');
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).not.toContain("card-menu-list");
  });
});

describe("deleting and renaming", () => {
  it("asks before deleting", () => {
    expect(deleteQuestion("plan.md")).toBe('Delete "plan.md"? It stays under Deleted for 30 days.');
  });

  it("says how long a deleted file has", () => {
    const now = new Date("2026-12-07T12:00:00.000Z");
    expect(leftFor("2026-11-25T12:00:00.000Z", now)).toBe("Removed for good in 18 days");
    expect(leftFor("2026-11-19T12:00:00.000Z", now)).toBe("Removed for good in 12 days");
    expect(leftFor("2026-11-08T13:00:00.000Z", now)).toBe("Removed for good in 1 day");
    expect(leftFor("2026-11-01T12:00:00.000Z", now)).toBe("Removed for good soon");
  });

  it("renames in a field on the file, with the name it has", () => {
    const html = renderToStaticMarkup(
      createElement(RenameField, {
        name: "plan.md",
        busy: false,
        onSave: () => {},
        onCancel: () => {},
      }),
    );
    expect(html).toContain('<form class="files-rename"');
    expect(html).toContain('<span class="sr-only">New name for plan.md</span>');
    expect(html).toContain('value="plan.md"');
    expect(html).toContain(">Save</button>");
    expect(html).toContain(">Cancel</button>");
  });
});
