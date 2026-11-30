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

/** A file's size in words: "840 bytes", "12 KB", "1.4 MB". */
export function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * The message that asks a member's AI for a change larger than a person would make by hand. It
 * tells the AI to read the app first, because the person may have changed it here.
 */
export function changeRequestFor(app: { id: string; name: string }): string {
  return `Change my Slice app "${app.name}" (app ID: ${app.id}).

Call slice_app_files first: I may have changed some of its files by hand on Slice, and you should build on my version. Publish the result as a preview ("preview": true) so I can try it on Slice before it goes live.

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
