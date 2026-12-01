// Builds one file of an app's source: its type annotations are removed and its screen markup
// becomes plain JavaScript the browser runs as it is. Then the built file's imports are read, so
// an import the browser could not follow is refused here, with the file and the line, and never
// left to fail in front of the person using the app.
import { parse, type Node } from "acorn";
import { transform } from "sucrase";
import { LIBRARIES, ShapeError, WRITTEN, ending, isCode, resolve } from "./rules";

/** One file of source built to JavaScript. Types are removed, not checked. */
export function compileSource(path: string, text: string): string {
  const kind = ending(path);
  try {
    return transform(text, {
      transforms: [
        ...(kind === "ts" || kind === "tsx" ? (["typescript"] as const) : []),
        ...(kind === "tsx" || kind === "jsx" ? (["jsx"] as const) : []),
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

/** Every import a built file makes: what it names, or null when that is not a plain string. */
export function importsOf(path: string, built: string): Imported[] {
  let tree: Node;
  try {
    tree = parse(built, { ecmaVersion: "latest", sourceType: "module", locations: true });
  } catch (error) {
    const at = (error as { loc?: { line?: number } }).loc?.line;
    throw new ShapeError(
      `${path}${at ? `, line ${at}` : ""}: this is not JavaScript the browser can run.`,
    );
  }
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
