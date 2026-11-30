import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BRAND_MARK, BRAND_SIZE, BrandMark } from "./brand-mark";
import { Checking, FrontPage, Launcher } from "./home-views";

const render = (compact = false) => renderToStaticMarkup(createElement(BrandMark, { compact }));

describe("the Slice OS logo", () => {
  it("is the orange slice and the product's name, as one link home", () => {
    const html = render();
    expect(html).toContain('<a class="brand" href="/" aria-label="Slice OS home">');
    expect(html).toContain(`src="${BRAND_MARK}"`);
    expect(html).toContain('<span class="brand-name">Slice OS</span>');
    // The words name the product, so the image says nothing to a screen reader.
    expect(html).toContain('alt=""');
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it("uses a file that ships with the app", () => {
    expect(existsSync(new URL(`../../public${BRAND_MARK}`, import.meta.url))).toBe(true);
  });

  it("is smaller in the slim bar over an app, and keeps its proportions", () => {
    expect(render()).toContain(`width="44" height="${BRAND_SIZE.header}"`);
    const compact = render(true);
    expect(compact).toContain('class="brand brand-compact"');
    expect(compact).toContain(`width="22" height="${BRAND_SIZE.bar}"`);
    expect(BRAND_SIZE.bar).toBeLessThan(BRAND_SIZE.header);
  });

  it("is in the header of the home page, signed in, signed out and while that is checked", () => {
    for (const view of [Launcher, FrontPage, Checking])
      expect(renderToStaticMarkup(createElement(view))).toContain('aria-label="Slice OS home"');
  });
});
