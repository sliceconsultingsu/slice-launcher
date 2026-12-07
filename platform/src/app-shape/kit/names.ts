// What an app says about its bar, in words the build (src/app-shape/build.ts) and the kit both
// read. Kept apart from both so the kit's built file carries none of the build's code.

/** The pictures a section of the bar can have, by name. */
export const ICONS = [
  "home",
  "people",
  "person",
  "list",
  "chart",
  "calendar",
  "search",
  "settings",
  "star",
  "folder",
  "chat",
  "check",
  "clock",
  "document",
  "grid",
  "map",
  "book",
  "briefcase",
] as const;
export type IconName = (typeof ICONS)[number];

/** The most things an app counts for itself, and how each is named. */
export const MOST_EVENTS = 12;
export const EVENT_NAME = /^[a-z][a-z0-9_]{0,39}$/;

/** The most sections a bar holds: what fits along the bottom of a phone. */
export const MOST_SECTIONS = 5;

/** One place in the app's bar: the screen it opens, what it is called, and its picture. */
export type BarSection = {
  screen: string;
  label: string;
  icon?: IconName;
  /**
   * True for a section only the app's owners and editors are shown in the bar. It hides the
   * link and nothing more: the screen, and any server code behind it, must check for itself.
   */
  managers?: boolean;
};

/** What Slice OS's entry tells the kit about the app, from its app.json and its files. */
export type AppAbout = {
  name: string;
  /** The address of the app's icon among its own files, when it has one. */
  icon?: string;
  sections: readonly BarSection[];
};
