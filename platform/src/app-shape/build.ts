// Builds a whole app from its source in the shape: checks that everything is in its place,
// builds every file of code, and writes the page and the entry. What comes out is what the
// launcher already stores and serves, with the source kept beside it. A build either works or
// throws a ShapeError; it never hands back part of an app.
import { z } from "zod";
import { decode, megabytes, pathPattern, type Bundle, type SentFile } from "../member-apps/publish";
import type { StoredFile } from "../member-apps/files";
import { checkImports, compileSource } from "./compile";
import { ICONS, MOST_SECTIONS, type BarSection } from "./kit/names";
import { ENTRY, entryFor, pageFor } from "./page";
import { JAVASCRIPT, SHAPE, ShapeError, ending, isCode, screenName } from "./rules";

/** What a file of an app's source that is not code is served as, by its ending. */
const KEPT: Readonly<Record<string, string>> = {
  json: "application/json; charset=utf-8",
  css: "text/css; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  ico: "image/x-icon",
  woff2: "font/woff2",
};
const BINARY = ["png", "jpg", "jpeg", "gif", "webp", "ico", "woff2"];
const SOURCE_TYPE = "text/plain; charset=utf-8";

const about = z.strictObject({
  shape: z.literal(SHAPE),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(200),
  powers: z
    .array(z.strictObject({ id: z.string().max(80), label: z.string().max(200) }))
    .max(20)
    .default([]),
  // The app's bar: the screens a person moves between, in order. Slice OS draws it.
  sections: z
    .array(
      z.strictObject({
        screen: z.string().max(40),
        label: z.string().trim().min(1).max(24),
        icon: z.enum(ICONS).optional(),
        // Shown in the bar to the app's owners and editors only.
        managers: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(MOST_SECTIONS)
    .optional(),
});

export interface Built {
  name: string;
  description: string;
  powers: { id: string; label: string }[];
  guide: string;
  /** What people are served: every file built, the page and the entry. */
  built: StoredFile[];
  /** What the member wrote, byte for byte: what the code panel and their AI read and change. */
  source: StoredFile[];
  /** The app's screens by name, the first screen first. */
  screens: string[];
  /** The sections of the app's bar, as its app.json lists them or the first screen alone. */
  sections: BarSection[];
}

/** Whether these files are an app in the shape: they say so with an app.json. */
export const isShaped = (files: readonly { path: string }[]) =>
  files.some((file) => file.path === "app.json");

function refuse(message: string): never {
  throw new ShapeError(message);
}

export function buildApp(
  files: readonly SentFile[],
  most: { files: number; fileBytes: number; bundleBytes: number },
): Built {
  if (files.length > most.files) refuse(`An app can have up to ${most.files} files.`);
  const seen = new Set<string>();
  const source: StoredFile[] = [];
  let total = 0;
  for (const file of files) {
    const { path } = file;
    if (!pathPattern.test(path))
      refuse(
        `"${path.slice(0, 80)}" is not a usable file path. Use letters, digits, dots, hyphens and underscores, with / between folders.`,
      );
    if (seen.has(path.toLowerCase())) refuse(`"${path}" is listed twice.`);
    seen.add(path.toLowerCase());
    if (path.toLowerCase() === "index.html" || path.toLowerCase() === ENTRY)
      refuse(`"${path}" is written by Slice OS for every app. Leave it out.`);
    if (/^api(\/|$)/i.test(path))
      refuse(`"${path}": addresses under api/ are kept for an app's server code.`);
    if (/^(server\.(ts|js)|worker\.js)$/i.test(path))
      refuse(
        `"${path}": an app in the shape cannot save data on Slice OS yet. Leave it out, and keep what the app needs in the browser with useStored.`,
      );
    const kind = ending(path);
    const named = path === "app.json" || path === "guide.md";
    if (!named && !isCode(path) && !(kind in KEPT))
      refuse(
        `"${path}" is not a file an app in the shape can have. It can have app.json, guide.md, code (ts, tsx, js, jsx), app.css, json, and pictures and fonts (${BINARY.join(", ")}, svg).`,
      );
    if (kind === "css" && path !== "app.css")
      refuse(`"${path}": an app has one stylesheet of its own, named app.css.`);
    if ((file.text === undefined) === (file.base64 === undefined))
      refuse(`"${path}": give each file either text or base64, not both.`);
    if (file.base64 === undefined && BINARY.includes(kind))
      refuse(`"${path}" must be sent as base64.`);
    const body =
      file.base64 === undefined ? new TextEncoder().encode(file.text) : decode(path, file.base64);
    if (body.byteLength > most.fileBytes)
      refuse(`"${path}" is larger than ${megabytes(most.fileBytes)}.`);
    total += body.byteLength;
    source.push({ path, type: isCode(path) || named ? SOURCE_TYPE : KEPT[kind], body });
  }
  if (total > most.bundleBytes)
    refuse(`The files add up to more than ${megabytes(most.bundleBytes)}.`);

  const read = (path: string) => {
    const file = source.find((item) => item.path === path);
    return file ? new TextDecoder().decode(file.body) : null;
  };
  const said = read("app.json");
  if (said === null)
    refuse('An app in the shape has an app.json: { "shape": 1, "name", "description" }.');
  let parsed;
  try {
    parsed = about.safeParse(JSON.parse(said));
  } catch {
    refuse("app.json is not valid JSON.");
  }
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join(".");
    refuse(
      `app.json${where ? `, "${where}"` : ""}: ${issue?.message ?? "it is not right"}. It holds "shape": 1, "name", "description", "sections" (up to ${MOST_SECTIONS}, each { "screen", "label" } and, if it has one, "icon": ${ICONS.join(", ")}) and, if the app has them, "powers".`,
    );
  }
  const guide = read("guide.md")?.trim();
  if (!guide) refuse("An app in the shape has a guide.md that says how to use it.");

  const paths = new Set(source.map((file) => file.path));
  const screens = source
    .flatMap((file) => {
      const name = screenName(file.path);
      return name ? [{ name, path: file.path }] : [];
    })
    .sort(
      (a, b) =>
        Number(b.name === "home") - Number(a.name === "home") || a.name.localeCompare(b.name),
    );
  for (const file of source)
    if (file.path.startsWith("screens/") && isCode(file.path) && screenName(file.path) === null)
      refuse(
        `"${file.path}" is not a screen. A screen is one file directly in screens/, named in lower-case letters, digits and hyphens and ending in .tsx or .jsx, such as screens/team-tasks.tsx. Put pieces screens share in another folder, such as parts/.`,
      );
  const names = new Set<string>();
  for (const screen of screens) {
    if (names.has(screen.name)) refuse(`There are two screens named "${screen.name}".`);
    names.add(screen.name);
  }
  if (!names.has("home")) refuse("An app needs a first screen: screens/home.tsx.");
  // An app that lists no sections has one, its first screen, so it is still drawn in the frame.
  const sections: BarSection[] = parsed.data.sections ?? [
    { screen: "home", label: "Home", icon: "home" },
  ];
  const listed = new Set<string>();
  for (const section of sections) {
    if (!names.has(section.screen))
      refuse(
        `app.json, "sections": there is no screen named "${section.screen.slice(0, 40)}". A section opens one of the app's screens (${[...names].join(", ")}). Take it out of "sections", or add screens/${section.screen.slice(0, 40)}.tsx.`,
      );
    if (listed.has(section.screen))
      refuse(`app.json, "sections": "${section.screen}" is listed twice.`);
    listed.add(section.screen);
  }

  const built: StoredFile[] = [];
  for (const file of source) {
    if (file.path === "app.json" || file.path === "guide.md") continue;
    if (!isCode(file.path)) {
      built.push(file);
      continue;
    }
    const code = compileSource(file.path, new TextDecoder().decode(file.body));
    checkImports(file.path, code, paths);
    built.push({ path: file.path, type: JAVASCRIPT, body: new TextEncoder().encode(code) });
  }
  const encode = (value: string) => new TextEncoder().encode(value);
  built.push({
    path: "index.html",
    type: "text/html; charset=utf-8",
    body: encode(pageFor({ name: parsed.data.name, styled: paths.has("app.css") })),
  });
  const icon = ["icon.svg", "icon.png"].find((path) => paths.has(path));
  built.push({
    path: ENTRY,
    type: JAVASCRIPT,
    body: encode(
      entryFor(screens, {
        name: parsed.data.name,
        ...(icon ? { icon: `/${icon}` } : {}),
        sections,
      }),
    ),
  });
  return {
    name: parsed.data.name,
    description: parsed.data.description,
    powers: parsed.data.powers,
    guide,
    built,
    source,
    screens: screens.map((screen) => screen.name),
    sections,
  };
}

const sent = z.object({
  files: z
    .array(
      z.strictObject({
        path: z.string().max(200),
        text: z.string().optional(),
        base64: z.string().optional(),
      }),
    )
    .max(1000),
  tools: z.unknown().optional(),
});

/** The files of what was sent to publish, when they are an app in the shape; null when not. */
export function shapedFiles(value: unknown): SentFile[] | null {
  const parsed = sent.safeParse(value);
  return parsed.success && isShaped(parsed.data.files) ? parsed.data.files : null;
}

/**
 * What was sent to publish, as an app in the shape: built, with its name, description, powers
 * and guide read from its own files (anything sent beside the files is ignored).
 */
export function readShaped(
  value: unknown,
  most: { files: number; fileBytes: number; bundleBytes: number },
): Bundle & { source: StoredFile[] } {
  const parsed = sent.safeParse(value);
  if (!parsed.success)
    refuse("Send the app's files as a list of { path, text } or { path, base64 }.");
  if (Array.isArray(parsed.data.tools) && parsed.data.tools.length)
    refuse("An app in the shape cannot offer tools to an AI yet. Leave tools out.");
  const app = buildApp(parsed.data.files, most);
  return {
    name: app.name,
    description: app.description,
    guide: app.guide,
    powers: app.powers,
    files: app.built,
    server: null,
    tools: [],
    source: app.source,
  };
}
