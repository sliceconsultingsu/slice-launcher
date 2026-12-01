import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppIcon, TILE_COLORS, tileColor, tileLetters } from "@slice/ui";
import { iconAmong, PNG_ICON_BYTES, readIcon, SVG_ICON_BYTES } from "./app-icon";
import { builderGuide } from "./guide";

const text = (value: string) => new TextEncoder().encode(value);
const svg = (inside: string, attributes = 'viewBox="0 0 64 64"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}>${inside}</svg>`;
const good = svg(
  '<rect width="64" height="64" fill="#1d5c63"/><circle cx="32" cy="32" r="16" fill="#ffe3c4"/>',
);
/** A PNG's first bytes, saying how wide and tall it is. Nothing here reads past them. */
function png(width: number, height: number, length = 64) {
  const bytes = new Uint8Array(length);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}
const files = (...list: [string, Uint8Array][]) => list.map(([path, body]) => ({ path, body }));
const page: [string, Uint8Array] = ["index.html", text("<p>hi</p>")];

describe("the icon among an app's files", () => {
  it("is the file named icon.svg or icon.png at the top, and nothing else", () => {
    expect(readIcon(files(page))).toBeNull();
    expect(readIcon(files(page, ["icon.svg", text(good)]))).toBe("svg");
    expect(readIcon(files(page, ["icon.png", png(512, 512)]))).toBe("png");
    // A picture that happens to be called icon somewhere else is just one of the app's files.
    expect(readIcon(files(page, ["img/icon.svg", text("<svg><script/></svg>")]))).toBeNull();
    expect(iconAmong([{ path: "index.html" }, { path: "img/icon.png" }])).toBeNull();
    expect(iconAmong([{ path: "icon.png" }])).toBe("png");
  });

  it("refuses two icons, and an icon whose name is not in lower case", () => {
    expect(() => readIcon(files(["icon.svg", text(good)], ["icon.png", png(512, 512)]))).toThrow(
      "one icon",
    );
    expect(() => readIcon(files(["Icon.svg", text(good)]))).toThrow("exactly");
  });

  it("accepts what a drawing program writes around a plain picture", () => {
    const declared = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- drawn by hand -->\n${good}\n`;
    expect(readIcon(files(["icon.svg", text(declared)]))).toBe("svg");
    expect(readIcon(files(["icon.svg", text(String.fromCharCode(0xfeff) + good)]))).toBe("svg");
    const gradient = svg(
      '<defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient><clipPath id="c"><rect width="64" height="64"/></clipPath></defs><rect width="64" height="64" fill="url(#g)" clip-path="url(#c)"/><use href="#g"/>',
    );
    expect(readIcon(files(["icon.svg", text(gradient)]))).toBe("svg");
  });

  it.each([
    ["a script", svg("<script>alert(1)</script>"), "scripts"],
    ["an event handler", svg('<rect width="64" height="64" onload="x()"/>'), "event handlers"],
    ["a picture from elsewhere", svg('<image href="https://example.test/a.png"/>'), "embedded"],
    ["a page inside it", svg("<foreignObject><p>hi</p></foreignObject>"), "embedded"],
    ["text", svg('<text x="1" y="9">Notes</text>'), "text"],
    ["a style", svg('<rect style="fill:red" width="64" height="64"/>'), "styles"],
    ["a style sheet", svg("<style>rect{fill:red}</style>"), "styles"],
    ["a link", svg('<a href="#x"><rect width="64" height="64"/></a>'), "links"],
    ["animation", svg('<rect width="64" height="64"><animate attributeName="x"/></rect>'), "links"],
    ["something loaded by address", svg('<use href="https://example.test/a.svg#x"/>'), "outside"],
    ["a paint from elsewhere", svg('<rect fill="url(https://example.test/p.svg#g)"/>'), "outside"],
    ["a script address", svg('<use href="javascript:alert(1)"/>'), "outside"],
    ["an entity", `<!DOCTYPE svg [<!ENTITY x "y">]>${good}`, "one <svg>"],
    ["a CDATA section", svg("<![CDATA[ <script/> ]]>"), "CDATA"],
  ])("refuses an SVG icon with %s, and says so", (_what, picture, said) => {
    expect(() => readIcon(files(["icon.svg", text(picture)]))).toThrow(said);
  });

  it("refuses an SVG icon that is not square, has no viewBox, is not one picture or is too large", () => {
    const refused = (picture: string) => () => readIcon(files(["icon.svg", text(picture)]));
    expect(refused(svg("<rect/>", 'viewBox="0 0 64 32"'))).toThrow("square");
    expect(refused(svg("<rect/>", 'width="64" height="64"'))).toThrow("viewBox");
    expect(refused("<p>not a picture</p>")).toThrow("one <svg>");
    expect(refused(`${good}<p>after</p>`)).toThrow("one <svg>");
    expect(refused(svg(`<path d="${"M0 0".repeat(SVG_ICON_BYTES / 4)}"/>`))).toThrow("32 KB");
    expect(() => readIcon(files(["icon.svg", new Uint8Array([0xff, 0xfe, 0xfd])]))).toThrow(
      "UTF-8",
    );
  });

  it("answers at once for a file made to be slow to read", () => {
    // Thousands of comments and no picture: stepped over one at a time, then refused.
    const comments = "<!--x-->".repeat(3500);
    const started = Date.now();
    expect(() => readIcon(files(["icon.svg", text(`${comments}<p>no picture</p>`)]))).toThrow(
      "one <svg>",
    );
    expect(() => readIcon(files(["icon.svg", text(`<!--${"--><!--".repeat(4000)}`)]))).toThrow(
      "one <svg>",
    );
    expect(readIcon(files(["icon.svg", text(`${"<!--x-->".repeat(500)}${good}`)]))).toBe("svg");
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("refuses a PNG icon that is not a square PNG of a sensible size", () => {
    const refused = (body: Uint8Array) => () => readIcon(files(["icon.png", body]));
    expect(refused(text("not a picture at all, just some words here"))).toThrow("not a PNG");
    expect(refused(png(512, 256))).toThrow("square");
    expect(refused(png(32, 32))).toThrow("between 64 and 1024");
    expect(refused(png(2048, 2048))).toThrow("between 64 and 1024");
    expect(refused(png(512, 512, PNG_ICON_BYTES + 1))).toThrow("150 KB");
  });

  it("is satisfied by the icon in the starter app, for an app with or without server code", () => {
    for (const server of [true, false]) {
      const starter = builderGuide({ server }).starter.map((file) => ({
        path: file.path,
        body: text(file.text),
      }));
      expect(readIcon(starter)).toBe("svg");
    }
    expect(builderGuide({ server: false }).guide).toContain('"icon.svg"');
  });
});

describe("an app's icon on a card", () => {
  it("is a picture when the app has one", () => {
    const html = renderToStaticMarkup(createElement(AppIcon, { src: "/app-icons/alumni.svg" }));
    expect(html).toContain('<img src="/app-icons/alumni.svg" alt=""');
  });

  it("is a tile with the app's initials, in a colour of its own, when it has none", () => {
    const html = renderToStaticMarkup(
      createElement(AppIcon, {
        src: null,
        name: "Status reports",
        seed: "status-reports",
        size: 48,
      }),
    );
    expect(html).toContain(">SR</span>");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain(`background:${tileColor("status-reports")}`);
    expect(html).not.toContain("<img");
    // A skill's tile has a corner folded, so it is not taken for an app.
    expect(
      renderToStaticMarkup(
        createElement(AppIcon, { name: "Slides", seed: "slides", shape: "skill" }),
      ),
    ).toContain("clip-path:polygon");
    expect(html).not.toContain("clip-path");
  });

  it("takes the first letter of the first two words, whatever they are written in", () => {
    expect(tileLetters("Notes")).toBe("N");
    expect(tileLetters("status reports")).toBe("SR");
    expect(tileLetters("  The   alumni directory ")).toBe("TA");
    expect(tileLetters("2026 plan")).toBe("2P");
    expect(tileLetters("Élan — vital")).toBe("ÉV");
    expect(tileLetters("")).toBe("?");
    expect(tileLetters("!!!")).toBe("?");
  });

  it("gives an app the same colour every time, and spreads apps across the colours", () => {
    expect(tileColor("notes")).toBe(tileColor("notes"));
    const used = new Set(
      [
        "notes",
        "status-reports",
        "ledger",
        "p-pkd2md",
        "alumni",
        "plans",
        "crm",
        "polls",
        "wiki",
        "ops",
        "hr",
        "kb",
      ].map(tileColor),
    );
    expect(used.size).toBeGreaterThanOrEqual(5);
    for (const color of used) expect(TILE_COLORS).toContain(color);
  });
});
