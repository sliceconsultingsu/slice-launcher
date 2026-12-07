// Builds one file of an app's source: its type annotations are removed and its screen markup
// becomes plain JavaScript the browser runs as it is. Then the built file's imports are read, so
// an import the browser could not follow is refused here, with the file and the line, and never
// left to fail in front of the person using the app.
import { parse, type Node } from "acorn";
import { transform } from "sucrase";
import {
  LIBRARIES,
  OPEN,
  SERVER_LIBRARY,
  ShapeError,
  WRITTEN,
  ending,
  isCode,
  resolve,
} from "./rules";
import { SERVER_KIT } from "./server/built";

/**
 * One file of source built to JavaScript. Types are removed, not checked. With `required`, its
 * imports and exports become plain calls and assignments, for code that is put inside a
 * function (see compileServer).
 */
export function compileSource(path: string, text: string, required = false): string {
  const kind = ending(path);
  try {
    return transform(text, {
      transforms: [
        ...(kind === "ts" || kind === "tsx" ? (["typescript"] as const) : []),
        ...(kind === "tsx" || kind === "jsx" ? (["jsx"] as const) : []),
        ...(required ? (["imports"] as const) : []),
      ],
      jsxRuntime: "automatic",
      production: true,
      // Lines stay where they were, so a line in the built file is the line in the source.
      preserveDynamicImport: true,
      filePath: path,
    }).code;
  } catch (error) {
    const at = (error as { loc?: { line?: number } }).loc?.line;
    const said = error instanceof Error ? error.message : "it could not be read";
    // The library's own words name the file and the position; keep what went wrong.
    const what = said.replace(/^Error transforming [^:]*: /, "").replace(/ \(\d+:\d+\)$/, "");
    throw new ShapeError(`${path}${at ? `, line ${at}` : ""}: ${what}.`);
  }
}

export type Imported = { specifier: string | null; line: number };

/** A built file as its parts, or a refusal that names the line. `where` is what would run it. */
function read(path: string, built: string, where = "the browser"): Node {
  try {
    return parse(built, { ecmaVersion: "latest", sourceType: "module", locations: true });
  } catch (error) {
    const at = (error as { loc?: { line?: number } }).loc?.line;
    throw new ShapeError(
      `${path}${at ? `, line ${at}` : ""}: this is not JavaScript ${where} can run.`,
    );
  }
}

/** Every import a built file makes: what it names, or null when that is not a plain string. */
export function importsOf(path: string, built: string): Imported[] {
  const tree = read(path, built);
  const found: Imported[] = [];
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    const item = node as Node & { source?: unknown; loc?: { start: { line: number } } };
    const line = item.loc?.start.line ?? 0;
    const named = (source: unknown) => {
      const literal = source as { type?: string; value?: unknown } | null | undefined;
      return literal?.type === "Literal" && typeof literal.value === "string"
        ? literal.value
        : null;
    };
    if (
      item.type === "ImportDeclaration" ||
      ((item.type === "ExportNamedDeclaration" || item.type === "ExportAllDeclaration") &&
        item.source)
    )
      found.push({ specifier: named(item.source), line });
    if (item.type === "ImportExpression") found.push({ specifier: named(item.source), line });
    for (const [key, value] of Object.entries(item))
      if (key !== "loc" && value && typeof value === "object") visit(value);
  };
  visit(tree);
  return found;
}

/**
 * Refuses a built file that imports anything but the app's own files, React and the kit. `files`
 * is every path the app has. The browser's rules already stop an app loading from elsewhere;
 * this says so when the app is saved, in words that say what to write.
 */
export function checkImports(path: string, built: string, files: ReadonlySet<string>): void {
  for (const { specifier, line } of importsOf(path, built)) {
    const where = `${path}, line ${line}`;
    if (specifier === null)
      throw new ShapeError(
        `${where}: import() needs the file's name written out as plain text, such as import("./parts/chart.tsx").`,
      );
    if (specifier.startsWith("./") || specifier.startsWith("../")) {
      const target = resolve(path, specifier);
      if (target === null) throw new ShapeError(`${where}: "${specifier}" is outside the app.`);
      if (!files.has(target))
        throw new ShapeError(
          `${where}: the app has no file "${target}". Write the file's whole name, ending included, such as "./parts/list.tsx".`,
        );
      // What is under open/ is served to anyone, and so is everything it imports.
      if (path.startsWith(OPEN) && !target.startsWith(OPEN))
        throw new ShapeError(
          `${where}: "${target}" is not under ${OPEN}. A file under ${OPEN} is served to people outside Slice, so it can import ${WRITTEN.join(", ")} and other files under ${OPEN}, and nothing else.`,
        );
      if (!isCode(target))
        throw new ShapeError(
          `${where}: "${target}" is not code, so it cannot be imported. Read it when the app runs, with fetch("/${target}").`,
        );
      continue;
    }
    if (specifier in LIBRARIES) continue;
    throw new ShapeError(
      `${where}: "${specifier.slice(0, 80)}" cannot be imported. An app can use ${WRITTEN.join(" and ")}, and its own files, and nothing else.`,
    );
  }
}

/** What goes around an app's server code. The lines before the code are counted, for errors. */
const BEFORE = `const __app = (() => {
  const exports = {};
  const module = { exports };
  const require = (name) => {
    if (name === "${SERVER_LIBRARY}") return __slice;
    throw new Error("Server code can import only ${SERVER_LIBRARY}.");
  };
`;
const AFTER = `
  return module.exports;
})();
export default __app.default;
`;

/**
 * An app's server code, built: the server side of the kit, which is Slice OS's own, and then
 * the app's server.ts, as one module that imports nothing. It is uploaded to run as the app's
 * Worker, exactly as a worker.js is. server.ts is one file: it imports "@slice/server" and
 * nothing else, and what it exports by default is what answers.
 */
export function compileServer(path: string, text: string): string {
  // Built once as written, to read what it imports and exports.
  const written = compileSource(path, text);
  for (const { specifier, line } of importsOf(path, written))
    if (specifier !== SERVER_LIBRARY)
      throw new ShapeError(
        `${path}, line ${line}: ${specifier === null ? "import()" : `"${specifier.slice(0, 80)}"`} cannot be imported. An app's server code is one file, and it imports only "${SERVER_LIBRARY}".`,
      );
  const tree = read(path, written, "Slice OS") as Node & {
    body: { type: string; specifiers?: { exported?: { name?: string; value?: string } }[] }[];
  };
  const answers = tree.body.some(
    (item) =>
      item.type === "ExportDefaultDeclaration" ||
      (item.type === "ExportNamedDeclaration" &&
        item.specifiers?.some(
          (named) => (named.exported?.name ?? named.exported?.value) === "default",
        )),
  );
  if (!answers)
    throw new ShapeError(
      `${path}: export what the app keeps by default: export default serve({ data: { ... } }).`,
    );
  const built = `// Built by Slice OS from the app's ${path}. The first statement is Slice OS's own.\n${SERVER_KIT}${BEFORE}${compileSource(path, text, true)}${AFTER}`;
  // What is uploaded must run. The one thing that builds and does not is an "await" outside
  // any function, which cannot be put inside one.
  try {
    parse(built, { ecmaVersion: "latest", sourceType: "module", locations: true });
  } catch (error) {
    const before = (SERVER_KIT + BEFORE).split("\n").length;
    const at = ((error as { loc?: { line?: number } }).loc?.line ?? 0) - before;
    throw new ShapeError(
      `${path}${at > 0 ? `, line ${at}` : ""}: this cannot run as server code. "await" works only inside a function.`,
    );
  }
  return built;
}
