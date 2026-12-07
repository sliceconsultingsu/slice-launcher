# DM Sans

The typeface Slice OS is set in. Slice OS serves these files itself, so a member's browser asks
no other site for them.

| File                                  | What it holds                                          |
| ------------------------------------- | ------------------------------------------------------ |
| `dm-sans-latin-wght-normal.woff2`     | Every weight (100 to 1000), upright, for Latin letters |
| `dm-sans-latin-ext-wght-normal.woff2` | The same for the extended Latin letters some names use |
| `OFL.txt`                             | The licence, which has to travel with the files        |

DM Sans is by the DM Sans Project Authors (<https://github.com/googlefonts/dm-fonts>), under the
SIL Open Font License 1.1. The files are unchanged copies from the npm package
`@fontsource-variable/dm-sans`, version 5.3.1.

To take a newer version: download that package, copy the two files of the same names from its
`files` folder and its `LICENSE` over `OFL.txt`, and update the version above. The `@font-face`
rules that use them are at the top of `platform/app/globals.css`.
