# Slice brand asset

`slice-logo.png` is the original, unmodified Slice Consulting logo supplied through Slice's shared Google Drive logo collection, retrieved October 3, 2026. It includes the orange slice, wordmark, and Syracuse University tagline.

The README shows this logo whole. Preserve its proportions and colors.

## In-app logo

Inside Slice OS the logo is the orange slice from `slice-logo.png` with the words **Slice OS** beside it, on every page. The slice is `platform/public/brand/slice-mark.png`: the logo's orange pixels, cropped to the slice's edges and scaled to 192 pixels tall, with nothing recoloured or redrawn. `scripts/make-tab-icon.py` makes it along with the tab icons below. The words are ordinary text in the interface's type, set by `BrandMark` in `platform/src/lib/brand-mark.tsx`, so there is no picture of them to keep in step. The maintainer chose this on November 30, 2026.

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
