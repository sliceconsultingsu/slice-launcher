import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StorageView } from "./storage-view";

// Made-up people.
const people = [
  { person: { id: "ana", name: "Ana Reyes", active: true }, files: 12, bytes: 1.2 * 1024 ** 3 },
  { person: { id: "max", name: "Max Chen", active: false }, files: 3, bytes: 812 * 1024 },
];

describe("what a Slice admin is shown", () => {
  it("is each person's files and size, largest first, under its own heading", () => {
    const html = renderToStaticMarkup(createElement(StorageView, { people }));
    expect(html).toMatch(/<h2[^>]*>Storage by person<\/h2>/);
    for (const heading of ["Person", "Files", "Size"])
      expect(html).toContain(`<th scope="col">${heading}</th>`);
    expect(html.indexOf("Ana Reyes")).toBeLessThan(html.indexOf("Max Chen"));
    expect(html).toContain("1.2 GB");
    expect(html).toContain("812 KB");
    expect(html).toContain("Max Chen (left Slice)");
    expect(html).not.toContain("Ana Reyes (left Slice)");
  });

  it("lets the admin open each person's files by their name", () => {
    const html = renderToStaticMarkup(createElement(StorageView, { people, onPerson: () => {} }));
    expect(html).toContain(
      '<button type="button" class="text-button" aria-label="Ana Reyes’s files">Ana Reyes</button>',
    );
    expect(html).toContain('aria-label="Max Chen’s files">Max Chen</button> (left Slice)');
    expect(renderToStaticMarkup(createElement(StorageView, { people }))).not.toContain("<button");
  });

  it("says when nobody stores anything", () => {
    expect(renderToStaticMarkup(createElement(StorageView, { people: [] }))).toContain(
      "Nobody stores any files yet.",
    );
  });
});
