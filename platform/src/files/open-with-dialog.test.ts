import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OpenWithView } from "./open-with-dialog";
import type { Offered } from "./opens";
import type { FileView } from "./service";

// A made-up file and made-up apps.
const file = { id: "f1", name: "budget.csv", version: 2, role: "editor" } as FileView;
const apps: Offered[] = [
  {
    id: "sheets-example",
    name: "Sheets example",
    until: "2027-01-07T12:00:00.000Z",
    canOpen: true,
  },
  { id: "charts-example", name: "Charts example", until: null, canOpen: true },
];
const render = (over: Partial<Parameters<typeof OpenWithView>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(OpenWithView, {
      file,
      apps,
      busy: false,
      error: null,
      onOpen: () => {},
      onTake: () => {},
      onClose: () => {},
      ...over,
    }),
  );

describe("choosing an app to open a file with", () => {
  it("is titled with the file's name, and has one row and one button for each app", () => {
    const html = render();
    expect(html).toContain("Open &quot;budget.csv&quot; with");
    expect(html.match(/<li/g)).toHaveLength(2);
    expect(html).toMatch(/>Open in Sheets example</);
    expect(html).toMatch(/>Open in Charts example</);
    expect(html.indexOf("Sheets example")).toBeLessThan(html.indexOf("Charts example"));
  });

  it("says until when an app can open the file, and offers to take it away, only where one can", () => {
    const html = render();
    // The day is written as the versions of a file write it.
    expect(html.match(/Can open this file until Jan 7, 2027/g)).toHaveLength(1);
    expect(html.match(/>Take away</g)).toHaveLength(1);
    expect(html).toContain('Take away<span class="sr-only"> from Sheets example</span>');
    const none = render({ apps: [apps[1]] });
    expect(none).not.toContain("Can open this file until");
    expect(none).not.toContain("Take away");
  });

  it("lists an app that has the file and no longer opens its kind, with only a way to take it away", () => {
    const html = render({
      apps: [
        {
          id: "old-example",
          name: "Old example",
          until: "2027-01-07T12:00:00.000Z",
          canOpen: false,
        },
      ],
    });
    expect(html).toContain("Can open this file until Jan 7, 2027");
    expect(html).toContain('Take away<span class="sr-only"> from Old example</span>');
    expect(html).not.toContain("Open in Old example");
  });

  it("says what an app is given", () => {
    expect(render()).toContain(
      "An app is given only this file, and acts as you: it can save a newer version only if you can.",
    );
  });

  it("says a refusal in an alert", () => {
    const html = render({ error: "Sheets example does not open this kind of file." });
    expect(html).toMatch(
      /<p[^>]*role="alert"[^>]*>Sheets example does not open this kind of file\.<\/p>/,
    );
    expect(render()).not.toContain('role="alert"');
  });

  it("disables every button of its own while a change is under way", () => {
    const buttons = (html: string) =>
      [...html.matchAll(/<button[^>]*>(?:Open in|Take away)/g)].map((match) => match[0]);
    expect(buttons(render())).toHaveLength(3);
    expect(buttons(render()).filter((button) => button.includes("disabled"))).toHaveLength(0);
    expect(
      buttons(render({ busy: true })).filter((button) => button.includes("disabled")),
    ).toHaveLength(3);
  });

  it("says so while the list is being asked for, and when no app is left to offer", () => {
    expect(render({ apps: null })).toMatch(/<p role="status">Loading apps…<\/p>/);
    const none = render({ apps: [] });
    expect(none).toContain("No app you can use opens this kind of file any more.");
    expect(none).not.toContain("<li");
  });
});
