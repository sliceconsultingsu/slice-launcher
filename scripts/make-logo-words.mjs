// Makes the words of the in-app logo, "SLICE OS", as outlines, and says where they sit beside
// the slice (docs/brand-assets.md). The words are drawn once from a font file, so every browser
// shows the same letters in the same place and no page loads a font for them.
//
//   node scripts/make-logo-words.mjs <opentype.js> <font.woff> <slice-mark.png's edge profile> <out.svg>
//
// <opentype.js> is the path of an opentype.js build (one comes with the project's dependencies,
// under node_modules/.pnpm/@shuding+opentype.js*). The edge profile is a JSON list with the
// rightmost orange pixel of each row of slice-mark.png, which scripts/make-tab-icon.py prints.
import console from "node:console";
import { createRequire } from "node:module";
import process from "node:process";
import { readFileSync, writeFileSync } from "node:fs";

const [, , lib, fontFile, profileFile, out] = process.argv;
// In capitals, a little apart, like the lettering of the original logo.
const TEXT = "SLICE OS";
/** Extra space after each letter, as a share of the type size. */
const TRACKING = 0.04;
/** The colour of the lettering in the original Slice Consulting logo. */
const INK = "#373741";
/** The slice picture's size, and how tall the capitals are beside it. */
const SLICE = { width: 176, height: 192 };
const CAP_HEIGHT = 58;
/** Clear space between the slice's edge and the first letter, at the letters' height. */
const GAP = 22;

const opentype = createRequire(import.meta.url)(lib);
const bytes = readFileSync(fontFile);
const font = opentype.parse(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
);
const path = font.getPath(TEXT, 0, 0, font.unitsPerEm, {
  kerning: true,
  letterSpacing: TRACKING,
});
const round = (n) => Math.round(n * 10) / 10;
let d = "";
let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
let [px, py] = [0, 0];
const see = (x, y) => {
  left = Math.min(left, x);
  top = Math.min(top, y);
  right = Math.max(right, x);
  bottom = Math.max(bottom, y);
};
for (const c of path.commands) {
  if (c.type === "Z") {
    d += "Z";
    continue;
  }
  const steps = c.type === "Q" || c.type === "C" ? 20 : 1;
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    if (c.type === "Q")
      see(u * u * px + 2 * u * t * c.x1 + t * t * c.x, u * u * py + 2 * u * t * c.y1 + t * t * c.y);
    else if (c.type === "C")
      see(
        u ** 3 * px + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t ** 3 * c.x,
        u ** 3 * py + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t ** 3 * c.y,
      );
    else see(c.x, c.y);
  }
  if (c.type === "M") d += `M${round(c.x)} ${round(c.y)}`;
  else if (c.type === "L") d += `L${round(c.x)} ${round(c.y)}`;
  else if (c.type === "Q") d += `Q${round(c.x1)} ${round(c.y1)} ${round(c.x)} ${round(c.y)}`;
  else
    d += `C${round(c.x1)} ${round(c.y1)} ${round(c.x2)} ${round(c.y2)} ${round(c.x)} ${round(c.y)}`;
  [px, py] = [c.x, c.y];
}

// The picture is as far above the capitals as below the baseline, so centring the picture
// centres the capitals, whatever rises above them (the l, the dot of the i) or dips below.
const cap = font.tables.os2.sCapHeight;
const spare = Math.ceil(Math.max(-top - cap, bottom, 0));
const box = {
  x: Math.floor(left),
  y: -(cap + spare),
  width: Math.ceil(right - left),
  height: cap + 2 * spare,
};
writeFileSync(
  out,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x} ${box.y} ${box.width} ${box.height}"><path fill="${INK}" d="${d}"/></svg>\n`,
);

// Where the words go: centred on the slice's height, and GAP clear of the slice's edge over the
// rows the capitals cover. The slice is open at its lower right, so the words start inside the
// slice picture's own box.
const scale = CAP_HEIGHT / cap;
const profile = JSON.parse(readFileSync(profileFile, "utf8"));
const rows = profile.slice(
  Math.floor(SLICE.height / 2 - CAP_HEIGHT / 2),
  Math.ceil(SLICE.height / 2 + CAP_HEIGHT / 2) + 1,
);
const start = Math.max(...rows) + GAP;
const share = (n) => Math.round((n / SLICE.height) * 10000) / 10000;
console.log(
  JSON.stringify({
    // All as shares of the slice's height.
    wordsHeight: share(box.height * scale),
    wordsWidth: share(box.width * scale),
    tuck: share(start - SLICE.width),
  }),
);
