// The app shape (docs/superpowers/specs/2026-12-01-app-shape-design.md): what every app is made
// of. An app is source in fixed places; Slice OS builds it and supplies everything else. These
// are the shape's own rules, used by the build, the launcher and the guide a member's AI reads.
import { MembershipError } from "../membership/contracts";

/** The shape's number, as an app's app.json states it. A change that could break apps is a new one. */
export const SHAPE = 1;
/** Where React and the kit are answered, at every app's own address. */
export const KIT = "/__slice/kit/1";
/** The files of the kit, by name, as scripts/build-kit.mjs writes them. */
export const KIT_FILES = ["react.js", "kit.js", "kit.css"] as const;
/**
 * The typeface the kit's look is set in, answered beside it so an app loads nothing from
 * anywhere else. They are Slice OS's own font files (public/fonts/dm-sans), not copies.
 */
export const KIT_FONTS = [
  "dm-sans-latin-wght-normal.woff2",
  "dm-sans-latin-ext-wght-normal.woff2",
] as const;
/** What an app's code may import besides its own files, and the kit file each one is. */
export const LIBRARIES: Readonly<Record<string, string>> = {
  // One file holds all of React, so an app and the kit can only ever share one copy of it.
  react: "react.js",
  "react/jsx-runtime": "react.js",
  "react-dom/client": "react.js",
  "@slice/kit": "kit.js",
};
/** The app's server code, by name: what it keeps and who may change it. One file. */
export const SERVER_FILE = "server.ts";
/** What server code imports: the server side of the kit. It imports nothing else. */
export const SERVER_LIBRARY = "@slice/server";
/** The libraries a person writes imports of. The others are Slice OS's own plumbing. */
export const WRITTEN = ["react", "@slice/kit"];
/** The endings of a file of code: it is built, and served as JavaScript at its own path. */
export const CODE = ["ts", "tsx", "js", "jsx"];
export const JAVASCRIPT = "text/javascript; charset=utf-8";

/** A refusal to build, in a sentence a person or their AI can act on. */
export class ShapeError extends MembershipError {
  constructor(message: string) {
    super(400, message);
  }
}

export const ending = (path: string) => /\.([A-Za-z0-9]+)$/.exec(path)?.[1].toLowerCase() ?? "";
export const isCode = (path: string) => CODE.includes(ending(path));

/**
 * The file a relative import means, from the file it is written in: "./parts/list.tsx" in
 * "screens/home.tsx" is "screens/parts/list.tsx". Null when it climbs out of the app.
 */
export function resolve(from: string, specifier: string): string | null {
  const parts = from.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join("/");
}

const SCREEN = /^screens\/([a-z][a-z0-9-]*)\.(?:tsx|jsx)$/;
/** A screen's name from its file: "screens/tasks.tsx" is "tasks". Null for any other file. */
export const screenName = (path: string) => SCREEN.exec(path)?.[1] ?? null;
/** The address a screen is at: the first screen at "/", every other at its name. */
export const screenAddress = (name: string) => (name === "home" ? "/" : `/${name}`);

/**
 * The folder whose files are served to people outside Slice, at an app a Slice admin has opened
 * (docs/member-apps.md, "Pages open to people outside Slice").
 */
export const OPEN = "open/";
const OPEN_SCREEN = /^open\/([a-z][a-z0-9-]*)\.(?:tsx|jsx)$/;
/**
 * An open screen's name from its file: "open/form.tsx" is "form". Null for any other file,
 * including the parts open screens share, which are kept in a folder under open/.
 */
export const openScreenName = (path: string) => OPEN_SCREEN.exec(path)?.[1] ?? null;
/** The address an open screen is at: "home" at "/open", every other under it by name. */
export const openScreenAddress = (name: string) => (name === "home" ? "/open" : `/open/${name}`);
