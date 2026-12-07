import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import {
  buildKit,
  buildServerKit,
  reactEntry,
  serverModule,
  stale,
  staleServer,
} from "./build-kit.mjs";

const built = await buildKit();
const server = await buildServerKit();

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
    "useData",
    "track",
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

test("the server side of the kit is one piece of code that imports nothing and names no address", async () => {
  assert.match(server, /^"use strict";var __slice=/);
  assert.ok(!/\bimport\b|\brequire\(/.test(server), "it imports nothing");
  assert.ok(!/https?:\/\//.test(server));
  // Run as it stands, it leaves what an app's server.ts imports in __slice.
  const directory = await mkdtemp(join(tmpdir(), "slice-kit-"));
  await writeFile(join(directory, "server.mjs"), `${server}export default __slice;`);
  const kit = (await import(pathToFileURL(join(directory, "server.mjs")).href)).default;
  for (const name of ["serve", "refuse", "MOST"]) assert.ok(name in kit, `it exports ${name}`);
  const worker = kit.serve({ api: { "GET /api/hello": ({ me }) => ({ hello: me.name }) } });
  const answer = await worker.fetch(
    new globalThis.Request("https://app.slice.example/api/hello", {
      headers: { "X-Slice-Member-Id": "m1", "X-Slice-Member-Name": "Riley%20Example" },
    }),
    {},
  );
  assert.deepEqual(await answer.json(), { hello: "Riley Example" });
});

test("the kept server side is what its source builds to, and a change by hand is reported", async () => {
  assert.equal(await staleServer(server), false);
  const directory = await mkdtemp(join(tmpdir(), "slice-kit-"));
  const file = pathToFileURL(join(directory, "built.ts"));
  assert.equal(await staleServer(server, file), true);
  await writeFile(file, serverModule(server));
  assert.equal(await staleServer(server, file), false);
  await writeFile(file, `${serverModule(server)}// changed by hand`);
  assert.equal(await staleServer(server, file), true);
});
