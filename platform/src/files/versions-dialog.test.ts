import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FileView } from "./service";
import { VersionsDialogView, type Version } from "./versions-dialog";

const file = { id: "f1", name: "deck.pptx", version: 3, role: "editor" } as FileView;
const now = new Date("2026-12-07T12:00:00.000Z");
// Made-up people.
const versions: Version[] = [
  {
    version: 3,
    bytes: Math.round(4.2 * 1024 ** 2),
    at: "2026-12-07T09:00:00.000Z",
    by: { id: "max", name: "Max Chen" },
  },
  {
    version: 2,
    bytes: 812 * 1024,
    at: "2026-12-06T09:00:00.000Z",
    by: { id: "ana", name: "Ana Reyes" },
  },
  { version: 1, bytes: 1024, at: "2026-11-30T09:00:00.000Z", by: { id: "ana", name: "Ana Reyes" } },
];
const render = (over: Partial<Parameters<typeof VersionsDialogView>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(VersionsDialogView, {
      file,
      versions,
      busy: false,
      now,
      onBringBack: () => {},
      onClose: () => {},
      ...over,
    }),
  );

describe("a file's versions", () => {
  it("lists each kept version, newest first, as one line", () => {
    const html = render();
    expect(html).toContain("Versions of deck.pptx");
    expect(html).toContain("Version 3 · 4.2 MB · Max Chen · 3 hours ago");
    expect(html).toContain("Version 2 · 812 KB · Ana Reyes · yesterday");
    expect(html).toContain("Version 1 · 1 KB · Ana Reyes · Nov 30, 2026");
    expect(html.indexOf("Version 3")).toBeLessThan(html.indexOf("Version 1"));
  });

  it("marks the newest Current and offers every other to be brought back or downloaded", () => {
    const html = render();
    expect(html.match(/>Current</g)).toHaveLength(1);
    expect(html.match(/>Bring back</g)).toHaveLength(2);
    expect(html).toContain('href="/api/files/f1/content?version=2&amp;download=1"');
    expect(html).toContain('href="/api/files/f1/content?version=1&amp;download=1"');
    expect(html).not.toContain("version=3&amp;");
  });

  it("does not offer to bring a version back to someone who can only look", () => {
    const html = render({ file: { ...file, role: "viewer" } });
    expect(html).not.toContain("Bring back");
    expect(html).toContain("version=2&amp;download=1");
  });

  it("says when it is waiting for the versions", () => {
    expect(render({ versions: null })).toContain('<p role="status">Loading versions…</p>');
  });
});
