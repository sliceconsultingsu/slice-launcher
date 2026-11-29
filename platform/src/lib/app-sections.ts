// Which shelf of the launcher each of a person's apps sits on, and how search narrows them. Kept
// apart from React so it can be tested directly. What anyone may open is decided by the server.
import type { AppView } from "../membership/contracts";
import type { LauncherApp } from "./apps";

export type SectionId = "yours" | "firmwide" | "shared";

export type VisibleApp = {
  app: LauncherApp;
  isPrivate: boolean;
  /** Whether this person runs the app, so is offered its settings. */
  canManage: boolean;
  section: SectionId;
  /** Where a click goes when it is not the built-in route; null when the app cannot be opened. */
  href?: string | null;
  /** Shown when the app cannot be opened, e.g. "Offline". */
  unavailable?: string;
  /** Where one of a person's own apps stands when others cannot open it, e.g. "Not built yet". */
  standing?: string;
};

/** The shelves, in the order they are shown. An app sits on exactly one. */
export const SECTIONS: readonly { id: SectionId; title: string }[] = [
  { id: "yours", title: "Your apps" },
  { id: "firmwide", title: "Apps" },
  { id: "shared", title: "Shared with you" },
];

/**
 * Where an app a member made belongs for one person: with their own apps when they are one of the
 * people who run it, otherwise with the firm's apps when it is open to everyone, otherwise with
 * the apps someone shared with them.
 */
export function memberSection(view: AppView, memberId: string): SectionId {
  if (view.settings?.managers.includes(memberId)) return "yours";
  return view.visibility === "public" ? "firmwide" : "shared";
}

const byName = (a: VisibleApp, b: VisibleApp) =>
  a.app.name.localeCompare(b.app.name, "en", { sensitivity: "base" });

/**
 * The shelves that have something on them, each in alphabetical order. A search keeps the apps
 * whose name or description contains every word typed, in any order and any case.
 */
export function shelve(tiles: readonly VisibleApp[], query = "") {
  const words = query.toLocaleLowerCase("en").split(/\s+/).filter(Boolean);
  const matches = ({ app }: VisibleApp) => {
    const text = `${app.name} ${app.description}`.toLocaleLowerCase("en");
    return words.every((word) => text.includes(word));
  };
  return SECTIONS.map((section) => ({
    ...section,
    tiles: tiles.filter((tile) => tile.section === section.id && matches(tile)).sort(byName),
  })).filter((section) => section.tiles.length > 0);
}
