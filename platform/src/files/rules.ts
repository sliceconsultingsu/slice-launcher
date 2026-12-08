// What Files decides from a file's name alone (docs/files.md): its kind, what it is served as,
// and whether its name is one Slice OS will keep. Nothing here is taken from what the browser
// that uploaded a file claimed about it. Every limit is in FILE_LIMITS, so it is easy to change.
import { FILE_ENDING, MembershipError, MOST_FILE_ENDINGS } from "../membership/contracts";

export type FileKind =
  "document" | "sheet" | "slides" | "picture" | "vector" | "video" | "sound" | "pdf" | "other";

/** The kinds, in the order the page shows them. */
export const KINDS: { id: FileKind; one: string; many: string }[] = [
  { id: "document", one: "Document", many: "Documents" },
  { id: "sheet", one: "Sheet", many: "Sheets" },
  { id: "slides", one: "Slides", many: "Slides" },
  { id: "picture", one: "Picture", many: "Pictures" },
  { id: "vector", one: "Vector", many: "Vector" },
  { id: "video", one: "Video", many: "Video" },
  { id: "sound", one: "Sound", many: "Sound" },
  { id: "pdf", one: "PDF", many: "PDF" },
  { id: "other", one: "Other", many: "Other" },
];

export const FILE_LIMITS = {
  /** The largest one file may be. */
  fileBytes: 1024 ** 3,
  /** Everything one person owns: every kept version and every deleted file included. */
  personBytes: 5 * 1024 ** 3,
  /** The size of each piece of an upload but the last. */
  pieceBytes: 8 * 1024 ** 2,
  /** How many versions of a file are kept, */
  versions: 10,
  /** or of one whose newest version is larger than largeBytes. */
  versionsLarge: 2,
  largeBytes: 100 * 1024 ** 2,
  /** How long a deleted file waits before it is removed for good. */
  binDays: 30,
  /** How long an unfinished upload is kept. */
  uploadHours: 24,
  /** How many uploads one person may have under way at once. */
  openUploads: 20,
  nameChars: 200,
  /** How many files one request for the list answers. */
  page: 200,
  /** How many deleted files, and how many old uploads, one clearing-up removes. */
  sweep: 20,
  /** The largest a picture's small copy may be. */
  thumbBytes: 200 * 1024,
  /** How much of a table or a text the page draws. */
  previewRows: 200,
  previewBytes: 512 * 1024,
  /** How long an app keeps a file a person handed it, from the last day it used it. */
  openDays: 30,
  /** How many endings one app may say it opens. */
  openEndings: MOST_FILE_ENDINGS,
} as const;

/** What an app names a kind of file by: what follows the last full stop of a name. */
export const ENDING = FILE_ENDING;

const ENDINGS: Record<Exclude<FileKind, "other">, string> = {
  document: "docx doc odt rtf md markdown txt tex",
  sheet: "xlsx xls ods csv tsv",
  slides: "pptx ppt pps odp",
  picture: "png jpg jpeg webp gif avif tif tiff bmp heic psd",
  vector: "svg ai eps",
  video: "mp4 m4v mov webm mkv",
  sound: "mp3 wav m4a ogg flac aac",
  pdf: "pdf",
};
const KIND_OF = new Map<string, FileKind>(
  Object.entries(ENDINGS).flatMap(([kind, endings]) =>
    endings.split(" ").map((ending) => [ending, kind as FileKind] as const),
  ),
);

type Served = {
  type: string;
  inline: boolean;
  draw: "picture" | "video" | "sound" | "text" | "table" | null;
};
const text = "text/plain; charset=utf-8";
/** The only endings a browser is asked to draw, each with the one type it is served as. */
const DRAWN: Record<string, [type: string, draw: NonNullable<Served["draw"]>]> = {
  md: [text, "text"],
  markdown: [text, "text"],
  txt: [text, "text"],
  tex: [text, "text"],
  csv: [text, "table"],
  tsv: [text, "table"],
  png: ["image/png", "picture"],
  jpg: ["image/jpeg", "picture"],
  jpeg: ["image/jpeg", "picture"],
  webp: ["image/webp", "picture"],
  gif: ["image/gif", "picture"],
  avif: ["image/avif", "picture"],
  svg: ["image/svg+xml", "picture"],
  mp4: ["video/mp4", "video"],
  m4v: ["video/mp4", "video"],
  mov: ["video/quicktime", "video"],
  webm: ["video/webm", "video"],
  mp3: ["audio/mpeg", "sound"],
  wav: ["audio/wav", "sound"],
  m4a: ["audio/mp4", "sound"],
  ogg: ["audio/ogg", "sound"],
  flac: ["audio/flac", "sound"],
  aac: ["audio/aac", "sound"],
};

/** What follows the last full stop of a name, in small letters; empty when there is none. */
export function endingOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

export function kindOf(name: string): FileKind {
  return KIND_OF.get(endingOf(name)) ?? "other";
}

/**
 * The type a file is sent as, whether the browser may show it in place, and how the page draws
 * it. Anything not in the short list above is sent as a download of no particular type, so a
 * web page someone uploaded is never shown as a page.
 */
export function served(name: string): Served {
  const drawn = Object.hasOwn(DRAWN, endingOf(name)) ? DRAWN[endingOf(name)] : undefined;
  if (!drawn) return { type: "application/octet-stream", inline: false, draw: null };
  return { type: drawn[0], inline: true, draw: drawn[1] };
}

const BAD_NAME = "Give the file a name of up to 200 characters, without slashes or line breaks.";
/**
 * Whether a character is a slash, a control character, a line or paragraph separator, or one
 * that reorders or hides the characters around it, which can make one name read as another.
 */
function notInAName(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  return (
    character === "/" ||
    character === "\\" ||
    code < 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0x2028 ||
    code === 0x2029 ||
    code === 0x061c ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x2069) ||
    code === 0xfeff
  );
}

/** A file's name as it is kept: trimmed, and refused if it could be a path or break a line. */
export function cleanName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  const characters = [...name];
  if (!name || characters.length > FILE_LIMITS.nameChars || characters.some(notInAName))
    throw new MembershipError(400, BAD_NAME);
  return name;
}

const HALF_PAIR = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/**
 * The Content-Disposition for a file: a plain name any browser reads, in which every character
 * that is not a letter, a digit, a space or one of . - ( ) is an underscore, then the real name
 * with every other character written as percent codes. No character of a name reaches the
 * header as itself unless it is one of those.
 */
export function disposition(name: string, inline: boolean): string {
  const plain = name.replace(HALF_PAIR, "_").replace(/[^A-Za-z0-9 .()-]/gu, "_");
  const full = encodeURIComponent(name.replace(HALF_PAIR, "\ufffd")).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${inline ? "inline" : "attachment"}; filename="${plain}"; filename*=UTF-8''${full}`;
}

/** Where an app's own page asks about a file it was handed, at the app's address (./for-apps.ts). */
export const FILES_PATH = "/__slice/files";

/**
 * The headers of every answer that carries a file's bytes. They are made here, beside the type,
 * so that no answer can carry one without the others: the type comes from the name and never
 * from the upload, the browser is told not to guess another, and the content is locked down so
 * that whatever is in it cannot run script or reach anything, even opened on its own. Styles
 * written inside a drawing are allowed, since a drawing needs them and they can load nothing.
 */
export function byteHeaders(name: string, etag: string, download = false): Record<string, string> {
  const { type, inline } = served(name);
  return {
    "Content-Type": type,
    "Content-Disposition": disposition(name, inline && !download),
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": "private, no-cache",
    Vary: "Cookie",
    ETag: `"${etag}"`,
  };
}

/**
 * Which part of a file of `bytes` a Range header asks for: "all" when there is no header or it
 * is not one plain range of bytes, "none" when the range starts past the end.
 */
export function parseRange(
  header: string | null,
  bytes: number,
): { offset: number; length: number } | "all" | "none" {
  const asked = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
  if (!asked || (asked[1] === "" && asked[2] === "")) return "all";
  if (asked[1] === "") {
    const last = Math.min(Number(asked[2]), bytes);
    return last > 0 ? { offset: bytes - last, length: last } : "none";
  }
  const first = Number(asked[1]);
  const end = asked[2] === "" ? bytes - 1 : Math.min(Number(asked[2]), bytes - 1);
  if (asked[2] !== "" && Number(asked[2]) < first) return "all";
  if (first >= bytes) return "none";
  return { offset: first, length: end - first + 1 };
}

/** A size as the page shows it: 812 KB, 4.2 MB, 1.0 GB. */
export function showBytes(bytes: number): string {
  const kb = Math.ceil(bytes / 1024);
  if (kb < 1024) return `${kb} KB`;
  const mb = (bytes / 1024 ** 2).toFixed(1);
  if (Number(mb) < 1024) return `${mb} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}
