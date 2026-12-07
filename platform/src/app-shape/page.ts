// The two files Slice OS writes for every app in the shape, so no app writes them: the page the
// browser opens, and the entry that hands the app's screens to the kit. An app cannot replace
// either one.
import type { AppAbout } from "./kit/names";
import { KIT, LIBRARIES } from "./rules";

const text = (value: string) =>
  value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The app's own entry, built from its screens: where Slice OS's start-up meets the app's code. */
export const ENTRY = "app.entry.js";

/**
 * The page every address of the app answers with. It says where React and the kit are (the
 * import map), loads Slice's look and then the app's own, and starts the app.
 */
export function pageFor(app: { name: string; styled: boolean }): string {
  const imports = Object.fromEntries(
    Object.entries(LIBRARIES).map(([name, file]) => [name, `${KIT}/${file}`]),
  );
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${text(app.name)}</title>
    <script type="importmap">${JSON.stringify({ imports })}</script>
    <link rel="stylesheet" href="${KIT}/kit.css" />${
      app.styled ? '\n    <link rel="stylesheet" href="/app.css" />' : ""
    }
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/${ENTRY}"></script>
  </body>
</html>
`;
}

/**
 * The entry: every screen by name, and what the app says about itself (its name, its icon and
 * the sections of its bar), given to the kit, which draws the frame and shows the screen for
 * the address.
 */
export function entryFor(
  screens: readonly { name: string; path: string }[],
  about: AppAbout,
): string {
  const lines = screens.map(
    (screen, at) => `import * as screen${at} from ${JSON.stringify(`/${screen.path}`)};`,
  );
  const map = screens.map((screen, at) => `  ${JSON.stringify(screen.name)}: screen${at},`);
  // Written into a script, so nothing in a name can end it early.
  const said = JSON.stringify(about).replace(/</g, "\\u003c");
  return `import { start } from "@slice/kit";\n${lines.join("\n")}\n\nstart({\n${map.join("\n")}\n}, ${said});\n`;
}
