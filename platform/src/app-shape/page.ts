// The two files Slice OS writes for every app in the shape, so no app writes them: the page the
// browser opens, and the entry that hands the app's screens to the kit. An app cannot replace
// either one. An app with screens open to people outside Slice gets a second pair, which loads
// those screens and nothing of the member side.
import type { AppAbout } from "./kit/names";
import { KIT, LIBRARIES } from "./rules";

const text = (value: string) =>
  value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The app's own entry, built from its screens: where Slice OS's start-up meets the app's code. */
export const ENTRY = "app.entry.js";

/** The page and the entry of an app's open screens, served to people outside Slice. */
export const OPEN_PAGE = "open/index.html";
export const OPEN_ENTRY = "open/app.entry.js";

/** A page: where React and the kit are (the import map), Slice's look, the app's own, the entry. */
function write(page: { name: string; stylesheet: string | null; entry: string; open: boolean }) {
  const imports = Object.fromEntries(
    Object.entries(LIBRARIES).map(([name, file]) => [name, `${KIT}/${file}`]),
  );
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />${
      // Asks search engines to leave an open page out. Slice OS says the same in a header.
      page.open ? '\n    <meta name="robots" content="noindex, nofollow" />' : ""
    }
    <title>${text(page.name)}</title>
    <script type="importmap">${JSON.stringify({ imports })}</script>
    <link rel="stylesheet" href="${KIT}/kit.css" />${
      page.stylesheet ? `\n    <link rel="stylesheet" href="/${page.stylesheet}" />` : ""
    }
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/${page.entry}"></script>
  </body>
</html>
`;
}

/**
 * The page every address of the app answers with. It says where React and the kit are (the
 * import map), loads Slice's look and then the app's own, and starts the app.
 */
export const pageFor = (app: { name: string; styled: boolean }): string =>
  write({ name: app.name, stylesheet: app.styled ? "app.css" : null, entry: ENTRY, open: false });

/**
 * The page every open screen's address answers with. It loads the open screens' own entry and
 * stylesheet, so nothing of the member side reaches someone who is not signed in.
 */
export const openPageFor = (app: { name: string; styled: boolean }): string =>
  write({
    name: app.name,
    stylesheet: app.styled ? "open/app.css" : null,
    entry: OPEN_ENTRY,
    open: true,
  });

/** An entry: every screen by name, and what the app says about itself, given to the kit. */
function hand(to: string, screens: readonly { name: string; path: string }[], about: unknown) {
  const lines = screens.map(
    (screen, at) => `import * as screen${at} from ${JSON.stringify(`/${screen.path}`)};`,
  );
  const map = screens.map((screen, at) => `  ${JSON.stringify(screen.name)}: screen${at},`);
  // Written into a script, so nothing in a name can end it early.
  const said = JSON.stringify(about).replace(/</g, "\\u003c");
  return `import { ${to} } from "@slice/kit";\n${lines.join("\n")}\n\n${to}({\n${map.join("\n")}\n}, ${said});\n`;
}

/**
 * The entry: every screen by name, and what the app says about itself (its name, its icon and
 * the sections of its bar), given to the kit, which draws the frame and shows the screen for
 * the address.
 */
export const entryFor = (
  screens: readonly { name: string; path: string }[],
  about: AppAbout,
): string => hand("start", screens, about);

/**
 * The entry of the open screens: each by name, and the app's name, given to the kit's plain
 * frame (startOpen), which draws no bar and asks Slice OS nothing.
 */
export const openEntryFor = (
  screens: readonly { name: string; path: string }[],
  about: { name: string },
): string => hand("startOpen", screens, about);
