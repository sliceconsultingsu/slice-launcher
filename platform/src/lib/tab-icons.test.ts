import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FAVICON, TAB_ICONS } from "./tab-icons";

const read = (url: string) => readFileSync(new URL(`../../public${url}`, import.meta.url));

/** Width and height from a PNG's first chunk. */
function pngSize(file: Buffer) {
  expect(file.subarray(1, 4).toString("latin1")).toBe("PNG");
  return `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`;
}

describe("the browser tab icon", () => {
  it("names only files that are served, each at the size it says", () => {
    const pngs = [...TAB_ICONS.icon, ...TAB_ICONS.apple].filter((icon) => icon.type);
    expect(pngs).toHaveLength(3);
    for (const icon of pngs) expect(pngSize(read(icon.url))).toBe(icon.sizes);
  });

  it("has the icon a browser asks for by itself, with a 16px and a 32px picture", () => {
    const file = read(FAVICON);
    // An .ico starts 0, 0, 1, 0, then how many pictures it holds; each entry starts with its width.
    expect([...file.subarray(0, 4)]).toEqual([0, 0, 1, 0]);
    const count = file.readUInt16LE(4);
    const widths = Array.from({ length: count }, (_, index) => file[6 + index * 16]);
    expect(widths).toEqual([16, 32, 48]);
  });

  it("keeps the phone icon opaque, so it is not put on black", () => {
    // Colour type 2 is plain RGB with no transparency.
    expect(read(TAB_ICONS.apple[0].url)[25]).toBe(2);
  });
});
