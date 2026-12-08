import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PreviewView, readPreview } from "./preview";
import type { FileView } from "./service";

// Made-up files.
const file = (over: Partial<FileView>): FileView => ({
  id: "f1",
  name: "photo.png",
  kind: "picture",
  bytes: 1000,
  version: 2,
  role: "owner",
  owner: { id: "ana", name: "Ana Reyes" },
  changedAt: "2026-12-07T11:00:00.000Z",
  changedBy: { id: "ana", name: "Ana Reyes" },
  madeBy: null,
  deletedAt: null,
  thumb: false,
  draw: "picture",
  ...over,
});
const render = (over: Partial<Parameters<typeof PreviewView>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(PreviewView, {
      file: file({}),
      text: null,
      table: null,
      partial: false,
      error: null,
      onClose: () => {},
      ...over,
    }),
  );

describe("looking at a file", () => {
  it("draws a picture or a vector drawing as a picture", () => {
    expect(render()).toContain('<img src="/api/files/f1/content?version=2" alt="photo.png"');
    expect(render({ file: file({ name: "logo.svg", kind: "vector" }) })).toContain(
      'alt="logo.svg"',
    );
  });

  it("plays video and sound with the browser's own controls", () => {
    expect(render({ file: file({ name: "clip.mp4", kind: "video", draw: "video" }) })).toContain(
      '<video controls="" preload="metadata" src="/api/files/f1/content?version=2">',
    );
    expect(render({ file: file({ name: "memo.mp3", kind: "sound", draw: "sound" }) })).toContain(
      '<audio controls="" src="/api/files/f1/content?version=2">',
    );
  });

  it("shows text as text, so markup in it makes nothing", () => {
    const html = render({
      file: file({ name: "notes.txt", kind: "document", draw: "text" }),
      text: "<script>alert(1)</script>",
    });
    expect(html).toContain(
      '<pre class="files-preview-text">&lt;script&gt;alert(1)&lt;/script&gt;</pre>',
    );
    expect(html).not.toContain("<script>");
  });

  it("shows a table with its first row as headings, and says when there is more", () => {
    const html = render({
      file: file({ name: "sheet.csv", kind: "sheet", draw: "table" }),
      table: {
        rows: [
          ["Name", "Hours"],
          ["Ana", "3"],
        ],
        more: true,
      },
    });
    expect(html).toContain('<th scope="col">Name</th><th scope="col">Hours</th>');
    expect(html).toContain("<td>Ana</td><td>3</td>");
    expect(html).toContain("Showing the first 200 rows. Download the file for the rest.");
    expect(
      render({
        file: file({ name: "sheet.csv", kind: "sheet", draw: "table" }),
        table: { rows: [["Name"]], more: false },
      }),
    ).not.toContain("Showing the first");
  });

  it("says when only the start of a long file is shown", () => {
    const html = render({
      file: file({ name: "log.txt", kind: "document", draw: "text" }),
      text: "first lines",
      partial: true,
    });
    expect(html).toContain("Showing the start of this file.");
  });

  it("has the file's name and Download, and nothing that changes the file", () => {
    const html = render({ file: file({ role: "editor" }) });
    expect(html).toContain("photo.png");
    expect(html).toContain('href="/api/files/f1/content?download=1"');
    for (const change of ["Rename", "Delete", "Share", "Bring back", "Upload a newer version"])
      expect(html).not.toContain(change);
  });

  it("says what went wrong, and when it is waiting", () => {
    expect(
      render({ file: file({ draw: "text" }), error: "This file could not be read. Try again." }),
    ).toContain('role="alert">This file could not be read. Try again.</p>');
    expect(render({ file: file({ draw: "text" }) })).toContain(
      '<p role="status">Opening the file…</p>',
    );
  });
});

describe("reading the start of a text or a table", () => {
  const fetching = (body: string, status = 200) => {
    const asked: (string | null)[] = [];
    const fetchFn = (async (_url: RequestInfo | URL, init: RequestInit = {}) => {
      asked.push(new Headers(init.headers).get("range"));
      return new Response(body, { status });
    }) as typeof fetch;
    return { asked, fetchFn };
  };

  it("reads a small file whole", async () => {
    const { asked, fetchFn } = fetching("a,b\n1,2\n");
    expect(await readPreview(file({ bytes: 8, draw: "table" }), fetchFn)).toEqual({
      text: "a,b\n1,2\n",
      partial: false,
    });
    expect(asked).toEqual([null]);
  });

  it("reads only the first 512 KB of a larger one, up to its last whole line", async () => {
    const { asked, fetchFn } = fetching("line one\nline two\nline th", 206);
    expect(await readPreview(file({ bytes: 2 * 1024 ** 2, draw: "text" }), fetchFn)).toEqual({
      text: "line one\nline two\n",
      partial: true,
    });
    expect(asked).toEqual(["bytes=0-524287"]);
  });

  it("says why it could not read the file", async () => {
    const { fetchFn } = fetching(JSON.stringify({ error: "There is no file here." }), 404);
    await expect(readPreview(file({ draw: "text" }), fetchFn)).rejects.toThrow(
      "There is no file here.",
    );
  });
});
