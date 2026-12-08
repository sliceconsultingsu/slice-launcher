import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SiteHeader } from "../lib/site-header";
import { FilesLinkView } from "./files-link";

const render = (shown: boolean, current = false) =>
  renderToStaticMarkup(createElement(FilesLinkView, { shown, current }));

describe("the Files link in the side bar", () => {
  it("is not drawn while Files is switched off", () => {
    expect(render(false)).toBe("");
    expect(render(false, true)).toBe("");
  });

  it("leads to Files, with an icon drawn like the others", () => {
    const html = render(true);
    expect(html).toMatch(
      /^<a class="site-nav-link" href="\/files"><svg class="site-nav-icon"[^]*?<\/svg>Files<\/a>$/,
    );
    expect(html).not.toContain("aria-current");
  });

  it("is marked as the current page on Files", () => {
    expect(render(true, true)).toContain('aria-current="page"');
  });

  it("is not drawn before the side bar knows who is signed in", () => {
    expect(renderToStaticMarkup(createElement(SiteHeader, { here: "files" }))).not.toContain(
      'href="/files"',
    );
  });
});
