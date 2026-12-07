import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { buildKit, reactEntry, stale } from "./build-kit.mjs";

const built = await buildKit();

test("one file is all of React: what an app, the kit and the page's start-up each import", async () => {
  const directory = await mkdtemp(join(tmpdir(), "slice-kit-"));
  await writeFile(join(directory, "react.mjs"), built["react.js"]);
  const react = await import(pathToFileURL(join(directory, "react.mjs")).href);
  // "react"
  for (const name of ["useState", "useEffect", "useSyncExternalStore", "createElement", "Fragment"])
    assert.ok(name in react, `react.js exports ${name}`);
  assert.equal(react.default.useState, react.useState);
  // "react/jsx-runtime", which every built screen imports
  assert.equal(typeof react.jsx, "function");
  assert.equal(typeof react.jsxs, "function");
  // "react-dom/client", which the kit starts the app with
  assert.equal(typeof react.createRoot, "function");
  // Nothing private is offered by name, and no name is exported twice.
  assert.ok(!/__CLIENT_INTERNALS/.test(reactEntry().split("\n").slice(-3).join("\n")));
});

test("the kit is small, brings no React of its own, and exports what an app is told it has", () => {
  const kit = built["kit.js"];
  assert.ok(kit.length < 20_000, "the kit holds no copy of React");
  for (const from of ['from"react"', 'from"react/jsx-runtime"', 'from"react-dom/client"'])
    assert.ok(kit.includes(from), `the kit imports ${from}`);
  const exported = /export\{([^}]*)\}/.exec(kit)[1];
  for (const name of [
    "Page",
    "Section",
    "Button",
    "Field",
    "Notice",
    "Badge",
    "Rows",
    "Row",
    "Link",
    "useMe",
    "usePerson",
    "Profile",
    "useStored",
    "useScreen",
    "go",
    "start",
  ])
    assert.match(exported, new RegExp(`\\bas ${name}\\b|\\b${name}\\b`), `the kit exports ${name}`);
  // Nothing in it reaches another address.
  assert.ok(!/https?:\/\//.test(kit));
  assert.ok(!/https?:\/\//.test(built["kit.css"]));
});

test("the files kept in the repository are what the source builds to", async () => {
  assert.deepEqual(await stale(built), []);
});

test("a kept file that differs from its source, or is missing, is reported", async () => {
  const directory = await mkdtemp(join(tmpdir(), "slice-kit-"));
  await writeFile(join(directory, "react.js"), built["react.js"]);
  await writeFile(join(directory, "kit.js"), `${built["kit.js"]}// changed by hand`);
  assert.deepEqual(await stale(built, pathToFileURL(`${directory}/`)), ["kit.js", "kit.css"]);
});
