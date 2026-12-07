// Builds what every app in the shape loads from Slice OS (docs/member-apps.md, "The app shape"):
// React, the kit and Slice's look, as three files in platform/public/slice-kit/1/. The launcher
// answers them at every app's own address. It also builds the server side of the kit, which is
// not served: the launcher puts it in front of an app's server code when the app is built. All
// of it is committed, so a release needs no extra step; `--check` fails when any of it no longer
// matches the source, and `pnpm lint` runs it.
//
//   node scripts/build-kit.mjs           write the files
//   node scripts/build-kit.mjs --check   fail if they are stale
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import process from "node:process";
import { fileURLToPath } from "node:url";

const platform = fileURLToPath(new URL("../platform/", import.meta.url));
const source = new URL("../platform/src/app-shape/kit/", import.meta.url);
export const OUT = new URL("../platform/public/slice-kit/1/", import.meta.url);
const require = createRequire(new URL("../platform/package.json", import.meta.url));

/** What a library exports by name, leaving out its private parts. */
const names = (id) =>
  Object.keys(require(id)).filter((name) => name !== "default" && !name.startsWith("__"));

/**
 * One module that is all of React: what "react", "react/jsx-runtime" and "react-dom/client"
 * export, from a single copy. An app's page maps all three names to this file, so an app, the
 * kit and React's own renderer can never end up with two Reacts.
 */
export function reactEntry() {
  const taken = new Set();
  const take = (id) =>
    names(id).filter((name) => {
      if (taken.has(name)) return false;
      taken.add(name);
      return true;
    });
  const parts = [
    ["React", "react"],
    ["Runtime", "react/jsx-runtime"],
    ["Client", "react-dom/client"],
  ];
  return [
    ...parts.map(([as, id]) => `import * as ${as} from ${JSON.stringify(id)};`),
    "export default React;",
    ...parts.map(([as, id]) => `export const { ${take(id).join(", ")} } = ${as};`),
  ].join("\n");
}

const shared = {
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  write: false,
  absWorkingDir: platform,
  legalComments: "eof",
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "silent",
};

/** The kit's files, by name, as text. */
export async function buildKit() {
  const react = await build({
    ...shared,
    stdin: { contents: reactEntry(), resolveDir: platform, loader: "js" },
  });
  const kit = await build({
    ...shared,
    entryPoints: [fileURLToPath(new URL("index.tsx", source))],
    jsx: "automatic",
    // React comes from the page's import map, so the kit and the app share one copy.
    external: ["react", "react/jsx-runtime", "react-dom/client"],
  });
  return {
    "react.js": react.outputFiles[0].text,
    "kit.js": kit.outputFiles[0].text,
    "kit.css": await readFile(new URL("kit.css", source), "utf8"),
  };
}

/** Where the server side of the kit is kept: a module holding it as text. */
export const SERVER_OUT = new URL("../platform/src/app-shape/server/built.ts", import.meta.url);

/**
 * The server side of the kit ("@slice/server") as one piece of code that imports nothing and
 * leaves what it exports in `__slice`. An app's server code is put after it (compile.ts).
 */
export async function buildServerKit() {
  const server = await build({
    ...shared,
    platform: "neutral",
    format: "iife",
    globalName: "__slice",
    entryPoints: [
      fileURLToPath(new URL("../platform/src/app-shape/server/index.ts", import.meta.url)),
    ],
  });
  return server.outputFiles[0].text;
}

/** The module the launcher imports that text from. */
export const serverModule = (text) =>
  `// Built by scripts/build-kit.mjs from index.ts in this folder ("pnpm kit:build"). Not written by hand.\nexport const SERVER_KIT = ${JSON.stringify(text)};\n`;

/** Whether the kept module differs from what the source builds to. */
export async function staleServer(text, file = SERVER_OUT) {
  return (await readFile(file, "utf8").catch(() => null)) !== serverModule(text);
}

/** The names of the files on disk that differ from what the source builds to. */
export async function stale(built, directory = OUT) {
  const differing = [];
  for (const [name, text] of Object.entries(built)) {
    const kept = await readFile(new URL(name, directory), "utf8").catch(() => null);
    if (kept !== text) differing.push(name);
  }
  return differing;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const built = await buildKit();
  const server = await buildServerKit();
  if (process.argv.includes("--check")) {
    const differing = await stale(built);
    if (await staleServer(server)) differing.push("server/built.ts");
    if (differing.length) {
      process.stderr.write(
        `The kit's built files are stale: ${differing.join(", ")}. Run "pnpm kit:build" and commit the result.\n`,
      );
      process.exit(1);
    }
    process.stdout.write("The kit's built files match their source.\n");
  } else {
    await mkdir(OUT, { recursive: true });
    for (const [name, text] of Object.entries(built)) await writeFile(new URL(name, OUT), text);
    await writeFile(SERVER_OUT, serverModule(server));
    process.stdout.write(
      `Wrote ${[...Object.entries(built), ["server/built.ts", server]]
        .map(([name, text]) => `${name} (${Math.round(text.length / 1024)} KB)`)
        .join(", ")}.\n`,
    );
  }
}
