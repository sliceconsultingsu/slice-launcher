// What the workspace (docs/member-apps.md) shows of an app's files, kept apart from React so it
// can be tested directly: what each file is in plain words, the order they are listed in, which
// ones a person has changed, the message that asks their AI for a larger change, and how wide the
// code panel may be.

export interface WorkspaceFile {
  path: string;
  /** In bytes. Null for server code, whose size the launcher does not record. */
  size: number | null;
  /** Whether it is text a person can read and change here. */
  text: boolean;
}

/** What /api/member-apps/<id>/files answers (src/member-apps/service.ts). */
export interface WorkspaceFiles {
  id: string;
  /** The version the app's owners and editors are looking at. Null before the first publish. */
  version: number | null;
  at?: string;
  by?: string;
  /** Whether a person saved this version by hand. */
  byHand: boolean;
  changedByHand: string[];
  files: WorkspaceFile[];
  contents: { path: string; text: string }[];
}

/** The text of an open file: as it was published, and as the person has it now. */
export type Texts = Record<string, { saved: string; now: string }>;

const extension = (path: string) => /\.([A-Za-z0-9]+)$/.exec(path)?.[1].toLowerCase() ?? "";

const KINDS: Record<string, string> = {
  html: "A screen",
  css: "Colors, sizes and spacing",
  js: "What happens when you click or type",
  mjs: "What happens when you click or type",
  json: "Information the app reads",
  csv: "A table the app reads",
  txt: "Plain text",
  md: "Plain text",
  svg: "A drawing",
  png: "A picture",
  jpg: "A picture",
  jpeg: "A picture",
  gif: "A picture",
  webp: "A picture",
  ico: "The small icon in the browser tab",
  woff2: "A typeface",
};

/** What a file is, for someone who has never read code. */
export function describeFile(path: string): string {
  if (path === "index.html") return "The first screen";
  if (path === "worker.js") return "Saves and shares what people enter";
  return KINDS[extension(path)] ?? "A file";
}

// The order a person would read an app in: its screens, how they look, what they do, the rest.
const RANK = ["html", "css", "js", "mjs"];
const rank = (path: string) => {
  if (path === "index.html") return -1;
  const at = RANK.indexOf(extension(path));
  return at === -1 ? RANK.length : at;
};

/** Files in reading order: text before pictures, the first screen first. */
export function orderFiles(files: readonly WorkspaceFile[]): WorkspaceFile[] {
  return [...files].sort(
    (a, b) =>
      Number(b.text) - Number(a.text) ||
      rank(a.path) - rank(b.path) ||
      a.path.localeCompare(b.path),
  );
}

/** The files a person has changed and not saved, by path. */
export const changedPaths = (texts: Texts) =>
  Object.keys(texts)
    .filter((path) => texts[path].saved !== texts[path].now)
    .sort();

/**
 * A file a person added in the workspace and has not saved yet: one they started new, or one
 * they brought from their computer. Text is kept as text so it can be changed before saving;
 * anything else is kept as base64, as the save sends it.
 */
export interface AddedFile {
  text?: string;
  base64?: string;
  size: number;
}
/** What a person added and removed and has not saved, beside the text they changed. */
export interface Pending {
  added: Record<string, AddedFile>;
  removed: string[];
}
export const NOTHING_PENDING: Pending = { added: {}, removed: [] };

/** The file types an app can hold (src/member-apps/publish.ts), text first. */
const TEXT = ["html", "css", "js", "mjs", "json", "txt", "md", "csv", "svg"];
const OTHER = ["png", "jpg", "jpeg", "gif", "webp", "ico", "woff2"];
export const isTextPath = (path: string) => TEXT.includes(extension(path));
/** The largest file an app holds, unless it was published through an upload address. */
export const MAX_ADDED_BYTES = 512 * 1024;

/**
 * Why a file cannot be added at this path, in a sentence, or null when it can. The server checks
 * again when it is saved; this says it sooner. `taken` is every path the app has now.
 */
export function pathProblem(path: string, taken: readonly string[] = []): string | null {
  if (!path) return "Give the file a name, such as about.html.";
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/.test(path) ||
    path.length > 200
  )
    return "Use letters, digits, dots, hyphens and underscores, with / between folders.";
  if (/^api(\/|$)/i.test(path)) return "Addresses under api/ are kept for an app's server code.";
  if (path.toLowerCase() === "worker.js")
    return "Server code (worker.js) is added by your AI, not here.";
  if (![...TEXT, ...OTHER].includes(extension(path)))
    return `An app can hold these kinds of file: ${[...TEXT, ...OTHER].join(", ")}.`;
  const there = taken.find((other) => other.toLowerCase() === path.toLowerCase());
  if (there !== undefined && there !== path) return `It is already here as ${there}.`;
  return null;
}

/**
 * Where a file from a person's computer goes in the app: its own name, or, for one of a folder
 * they chose, its place inside that folder. Spaces become hyphens, since a path cannot have them.
 */
export function pathFor(name: string, insideFolder = ""): string {
  const inside = insideFolder.split("/").slice(1).join("/");
  return (inside || name).trim().replace(/\s+/g, "-");
}

/** The first screen a person starts from when they build an app by hand. */
export const starterPage = (name: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${name.replace(/[<>&]/g, "")}</title>
    <style>
      body {
        font-family: system-ui, sans-serif;
        margin: 40px auto;
        max-width: 640px;
        padding: 0 20px;
        line-height: 1.5;
      }
    </style>
  </head>
  <body>
    <h1>${name.replace(/[<>&]/g, "")}</h1>
    <p>Change this page, then choose Save as preview to see it.</p>
  </body>
</html>
`;

/** The files the panel lists: the version's, without those removed, then those added. */
export function shownFiles(
  files: readonly WorkspaceFile[],
  pending: Pending,
): (WorkspaceFile & { added: boolean })[] {
  const added = Object.entries(pending.added).map(([path, file]) => ({
    path,
    size: file.size,
    text: file.text !== undefined,
    added: true,
  }));
  return [
    ...files
      .filter((file) => !pending.removed.includes(file.path) && !(file.path in pending.added))
      .map((file) => ({ ...file, added: false })),
    ...added,
  ];
}

/** How many files have a change that is not saved: changed, added or removed. */
export const unsavedCount = (texts: Texts, pending: Pending) =>
  changedPaths(texts).filter((path) => !pending.removed.includes(path) && !(path in pending.added))
    .length +
  Object.keys(pending.added).length +
  pending.removed.length;

/** What a save sends: the text changed, the files added and the files removed. */
export function saveBody(texts: Texts, pending: Pending) {
  return {
    changes: changedPaths(texts)
      .filter((path) => !pending.removed.includes(path) && !(path in pending.added))
      .map((path) => ({ path, text: texts[path].now })),
    add: Object.entries(pending.added).map(([path, file]) =>
      file.text !== undefined ? { path, text: file.text } : { path, base64: file.base64 ?? "" },
    ),
    remove: [...pending.removed],
  };
}

/** A file's size in words: "840 bytes", "12 KB", "1.4 MB". */
export function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * The message that asks a member's AI for a change larger than a person would make by hand. The
 * builder's guide tells the AI to read the app first, because the person may have changed it
 * here, and to publish a preview.
 */
export function changeRequestFor(app: { id: string; name: string }): string {
  return `Change my Slice app "${app.name}" (app ID: ${app.id}). Read slice_app_guide first and follow it.

What I want changed:
`;
}

/** How wide the code panel starts, and the narrowest and widest it can be dragged, in pixels. */
export const CODE_WIDTH = 420;
export const CODE_MIN = 320;
export const CODE_MAX = 960;
/** How far one press of an arrow key moves the panel's edge. */
export const CODE_STEP = 24;

/**
 * A width for the code panel that leaves the app at least as much room as the narrowest panel,
 * however far the edge was dragged. `room` is the width of the window.
 */
export function clampCodeWidth(width: number, room: number): number {
  const most = Math.max(CODE_MIN, Math.min(CODE_MAX, room - CODE_MIN));
  return Math.round(Math.min(most, Math.max(CODE_MIN, width)));
}
