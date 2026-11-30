import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BRAND_MARK, BRAND_SIZE, BRAND_WORDS, BRAND_WORDS_FIT, BrandMark } from "./brand-mark";
import { Checking, FrontPage, Launcher } from "./home-views";

const render = (compact = false) => renderToStaticMarkup(createElement(BrandMark, { compact }));
const shipped = (address: string) => new URL(`../../public${address}`, import.meta.url);

describe("the Slice OS logo", () => {
  it("is the orange slice and the words, as one link home", () => {
    const html = render();
    expect(html).toContain('<a class="brand" href="/" aria-label="Slice OS home">');
    expect(html).toContain(`<img class="brand-slice" src="${BRAND_MARK}"`);
    expect(html).toContain(`<img class="brand-words" src="${BRAND_WORDS}"`);
    // The link carries the name, so neither picture repeats it to a screen reader.
    expect(html.match(/alt=""/g)).toHaveLength(2);
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it("uses files that ship with the app", () => {
    expect(existsSync(shipped(BRAND_MARK))).toBe(true);
    expect(existsSync(shipped(BRAND_WORDS))).toBe(true);
  });

  it("draws the words as outlines in the logo's own colour, with no font to load", () => {
    const svg = readFileSync(shipped(BRAND_WORDS), "utf8");
    expect(svg).toContain('<path fill="#373741"');
    expect(svg).not.toContain("<text");
    expect(svg).not.toContain("font");
    expect(svg).not.toContain("href");
  });

  it("keeps the picture's proportions the same as its fit beside the slice", () => {
    const svg = readFileSync(shipped(BRAND_WORDS), "utf8");
    const [, , width, height] = svg
      .match(/viewBox="([^"]+)"/)![1]
      .split(" ")
      .map(Number);
    expect(width / height).toBeCloseTo(BRAND_WORDS_FIT.width / BRAND_WORDS_FIT.height, 2);
  });

  it("is sized by the styles from the same numbers", () => {
    const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
    expect(css).toContain(`height: ${BRAND_WORDS_FIT.height}em;`);
    expect(css).toContain(`margin-left: ${BRAND_WORDS_FIT.tuck}em;`);
    expect(css).toMatch(new RegExp(`\\.brand \\{[^}]*font-size: ${BRAND_SIZE.header}px;`));
    expect(css).toMatch(new RegExp(`\\.brand-compact \\{[^}]*font-size: ${BRAND_SIZE.bar}px;`));
    // The words sit closer than the edge of the slice's picture, never apart from it.
    expect(BRAND_WORDS_FIT.tuck).toBeLessThan(0);
  });

  it("is smaller in the slim bar over an app, and keeps its proportions", () => {
    expect(render()).toContain(`width="44" height="${BRAND_SIZE.header}"`);
    expect(render()).toContain('width="95" height="20"');
    const compact = render(true);
    expect(compact).toContain('class="brand brand-compact"');
    expect(compact).toContain(`width="22" height="${BRAND_SIZE.bar}"`);
    expect(compact).toContain('width="48" height="10"');
    expect(BRAND_SIZE.bar).toBeLessThan(BRAND_SIZE.header);
  });

  it("is in the header of the home page, signed in, signed out and while that is checked", () => {
    for (const view of [Launcher, FrontPage, Checking])
      expect(renderToStaticMarkup(createElement(view))).toContain('aria-label="Slice OS home"');
  });
});
