// An app's own icon (docs/member-apps.md): a file named icon.svg or icon.png among the files it
// publishes, which Slice OS shows on the app's card. It is checked here when a version is
// published, so the builder's AI is told at once what is wrong with it, in a sentence it can
// act on.
//
// These checks keep icons square, small and plain. They are not what makes showing one safe: an
// icon is only ever shown as a picture (an <img>), where nothing in it can run, and the address
// it is served from answers with a content policy that runs nothing and reaches nothing (see
// icon-route.ts). An app's other files are never served from the launcher's own address at all.
import { MembershipError } from "../membership/contracts";

export type IconKind = "svg" | "png";
export const ICON_KINDS = ["svg", "png"] as const;
export const SVG_ICON_BYTES = 32 * 1024;
export const PNG_ICON_BYTES = 150 * 1024;
/** The smallest and largest a PNG icon's sides can be, in pixels. */
const PNG_SIDES = { least: 64, most: 1024 };

export const iconPath = (kind: IconKind) => `icon.${kind}`;
export const iconType = (kind: IconKind) => (kind === "svg" ? "image/svg+xml" : "image/png");

/** Which icon a list of an app's files holds, going by name alone. */
export function iconAmong(files: readonly { path: string }[]): IconKind | null {
  return ICON_KINDS.find((kind) => files.some((file) => file.path === iconPath(kind))) ?? null;
}

function refuse(message: string): never {
  throw new MembershipError(400, message);
}

/** What an SVG icon may not contain, each with the words that say so. */
const SVG_REFUSED: [RegExp, string][] = [
  [/<!DOCTYPE|<!ENTITY/i, "a DOCTYPE or entity declarations"],
  [/<\?(?!xml\s)/i, "processing instructions"],
  [/<!\[CDATA\[/i, "CDATA sections"],
  [/<\s*script\b/i, "scripts"],
  [/<\s*style\b|\sstyle\s*=/i, "styles; set fill and stroke on each shape"],
  [/<\s*(?:image|foreignObject|iframe|object|embed|video|audio)\b/i, "embedded pictures or pages"],
  [/<\s*(?:text|tspan|textPath)\b/i, "text; draw letters as shapes, or leave them out"],
  [/<\s*(?:a|animate\w*|set|switch|filter|fe\w+)\b/i, "links, animation or filters"],
  [/\son[a-z]+\s*=/i, "event handlers"],
  [/(?:href|src)\s*=\s*["']\s*(?!#)/i, "references to anything outside the file"],
  [/url\(\s*["']?\s*(?!#)/i, "references to anything outside the file"],
  [/(?:javascript|data)\s*:/i, "references to anything outside the file"],
];

function checkSvg(body: Uint8Array) {
  if (body.byteLength > SVG_ICON_BYTES)
    refuse(`icon.svg must be ${SVG_ICON_BYTES / 1024} KB or smaller.`);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(body);
  } catch {
    refuse("icon.svg must be text in UTF-8.");
  }
  // A byte-order mark at the start is not part of the picture.
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  // What may come before the picture: an XML declaration and comments. They are stepped over one
  // at a time, never matched as a repeating pattern, so no file can make this slow.
  const notOne = "icon.svg must be one <svg> element, from <svg …> to </svg>.";
  let rest = text.trimStart();
  if (rest.startsWith("<?xml")) {
    const end = rest.indexOf("?>");
    if (end < 0) refuse(notOne);
    rest = rest.slice(end + 2).trimStart();
  }
  while (rest.startsWith("<!--")) {
    const end = rest.indexOf("-->", 4);
    if (end < 0) refuse(notOne);
    rest = rest.slice(end + 3).trimStart();
  }
  const root = /^<svg\b([^>]*)>/i.exec(rest);
  if (!root || !text.trimEnd().toLowerCase().endsWith("</svg>")) refuse(notOne);
  for (const [pattern, what] of SVG_REFUSED)
    if (pattern.test(text)) refuse(`icon.svg cannot contain ${what}. Use shapes only.`);
  const box = /\bviewBox\s*=\s*["']([^"']*)["']/i
    .exec(root[1])?.[1]
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (!box || box.length !== 4 || box.some((n) => !Number.isFinite(n)) || box[2] <= 0)
    refuse('icon.svg needs a viewBox, such as viewBox="0 0 64 64".');
  if (box[2] !== box[3]) refuse("icon.svg must be square: its viewBox as wide as it is tall.");
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function checkPng(body: Uint8Array) {
  if (body.byteLength > PNG_ICON_BYTES)
    refuse(`icon.png must be ${PNG_ICON_BYTES / 1024} KB or smaller.`);
  const header = new DataView(body.buffer, body.byteOffset, body.byteLength);
  if (
    body.byteLength < 33 ||
    PNG_SIGNATURE.some((byte, at) => body[at] !== byte) ||
    String.fromCharCode(...body.subarray(12, 16)) !== "IHDR"
  )
    refuse("icon.png is not a PNG picture.");
  const width = header.getUint32(16);
  const height = header.getUint32(20);
  if (width !== height) refuse("icon.png must be square.");
  if (width < PNG_SIDES.least || width > PNG_SIDES.most)
    refuse(`icon.png must be between ${PNG_SIDES.least} and ${PNG_SIDES.most} pixels a side.`);
}

/**
 * The icon among the files of a version being published, checked, or null when it has none.
 * Only a file at the top, named exactly icon.svg or icon.png, is the app's icon.
 */
export function readIcon(files: readonly { path: string; body: Uint8Array }[]): IconKind | null {
  const named = files.filter((file) => /^icon\.(svg|png)$/i.test(file.path));
  if (named.length === 0) return null;
  if (named.length > 1) refuse("Publish one icon: icon.svg or icon.png, not both.");
  const [file] = named;
  if (file.path === "icon.svg") checkSvg(file.body);
  else if (file.path === "icon.png") checkPng(file.body);
  else refuse(`Name the icon exactly "icon.svg" or "icon.png", in lower case.`);
  return file.path === "icon.svg" ? "svg" : "png";
}
