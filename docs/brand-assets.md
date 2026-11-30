# Slice brand asset

`slice-logo.png` is the original, unmodified Slice Consulting logo supplied through Slice's shared Google Drive logo collection, retrieved October 3, 2026. It includes the orange slice, wordmark, and Syracuse University tagline.

The README shows this logo whole. Preserve its proportions and colors.

## In-app logo

Inside Slice OS the logo is the orange slice from `slice-logo.png` with the words **SLICE OS** beside it, on every page. It is two pictures, placed by `BrandMark` in `platform/src/lib/brand-mark.tsx`:

| File                                       | What it is                                                                                                                                                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `platform/public/brand/slice-mark.png`     | The slice: the logo's orange pixels, cropped to the slice's edges and scaled to 192 pixels tall. Nothing is recoloured or redrawn.                                                                                                   |
| `platform/public/brand/slice-os-words.svg` | The words, in capitals set a little apart like the original logo's, as outlines of League Spartan Bold, the typeface that matches the original logo's lettering, in that lettering's colour, `#373741`. No page loads a font for it. |

The words are centred on the slice's height. The slice is open at its lower right, where the original logo sets its lettering, so the words start just inside the slice picture's own box, 22 units (of the slice's 192) clear of the slice's edge. `platform/src/lib/brand-mark.tsx` and `platform/app/globals.css` hold that fit as shares of the slice's height, and a test checks they agree.

To make both again, if the logo or the words ever change:

```sh
python3 scripts/make-tab-icon.py platform/public/brand/slice-logo.png out
node scripts/make-logo-words.mjs \
  "$PWD/$(ls -d node_modules/.pnpm/@shuding+opentype.js@*/node_modules/@shuding/opentype.js)/dist/opentype.js" \
  platform/node_modules/@fontsource/league-spartan/files/league-spartan-latin-700-normal.woff \
  out/slice-mark-edge.json platform/public/brand/slice-os-words.svg
```

The second command prints the fit; copy its three numbers into `BRAND_WORDS_FIT` and the `.brand-words` styles if they changed. League Spartan is by The League of Moveable Type, under the SIL Open Font License 1.1; it comes with the project's dependencies (`@fontsource/league-spartan`), which the Alumni directory already uses for its headings. The maintainer chose the slice with the words on November 30, 2026.

## Browser tab icon

The icon on the browser tab, in bookmarks and on a phone's home screen is the orange slice from `slice-logo.png` on its own, because the whole logo cannot be read at 16 pixels. Nothing is recoloured or redrawn: `scripts/make-tab-icon.py` keeps the logo's orange pixels, makes every other pixel clear, centres the slice on a square and scales it down. It needs Python 3 with Pillow.

```sh
python3 scripts/make-tab-icon.py platform/public/brand/slice-logo.png out
```

| File                                       | Size             | Used for                                                 |
| ------------------------------------------ | ---------------- | -------------------------------------------------------- |
| `platform/public/favicon.ico`              | 16, 32 and 48 px | The address a browser asks for by itself                 |
| `platform/public/brand/tab-icon-32.png`    | 32 px            | The tab                                                  |
| `platform/public/brand/tab-icon-192.png`   | 192 px           | Larger places, such as a shortcut                        |
| `platform/public/brand/tab-icon-apple.png` | 180 px           | A phone's home screen; on white, since clear turns black |

`platform/src/lib/tab-icons.ts` names them for every page. Run the script again and copy its files over these, and `slice-mark.png` over the in-app logo's, if the logo is ever replaced.

## Member app icon

`platform/public/brand/member-app.svg` is the one icon every [member app](member-apps.md) shares in Slice OS: a small window drawn for this project on November 19, 2026, in the platform's ink and accent colors. It is original work with no third-party source.
