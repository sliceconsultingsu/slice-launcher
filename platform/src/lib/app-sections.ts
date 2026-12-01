// Which of the launcher's lists each of a person's apps is on, and how search narrows them. Kept
// apart from React so it can be tested directly. What anyone may open is decided by the server.
import type { AppOwner, AppView } from "../membership/contracts";
import type { LauncherApp } from "./apps";

/**
 * A list an app can be on. An app is on at least one, and can be on more. A skill
 * (docs/skills.md) is on "skills" and nothing else: it is not an app.
 */
export type SectionId = "yours" | "firmwide" | "shared" | "skills";
/** What the launcher can be narrowed to: everything, or one list. */
export type TabId = "all" | SectionId;

export type VisibleApp = {
  app: LauncherApp;
  isPrivate: boolean;
  /** Whether this person may do what an owner of the app does, so is offered its settings. */
  canManage: boolean;
  /** Every list the app is on for this person. */
  sections: readonly SectionId[];
  /** The app's owners, as far as this person was told them. Shown on its card. */
  owners?: readonly AppOwner[];
  /** Where a click goes when it is not the built-in route; null when the app cannot be opened. */
  href?: string | null;
  /** Shown when the app cannot be opened, e.g. "Offline". */
  unavailable?: string;
  /** Where one of a person's own apps stands when others cannot open it, e.g. "Not built yet". */
  standing?: string;
};

/** The tabs beside the apps, in the order they are shown. The first holds every app once. */
export const TABS: readonly { id: TabId; title: string }[] = [
  { id: "all", title: "All apps" },
  { id: "yours", title: "Your apps" },
  { id: "firmwide", title: "Slice apps" },
  { id: "shared", title: "Shared with you" },
  { id: "skills", title: "Skills" },
];

/**
 * Where a built-in app belongs for one person. It is the firm's, so it is always with the Slice
 * apps, and it is with their own apps as well when they are named as one of its owners. A Slice
 * admin can run every app without being named, so running one does not make it theirs.
 */
export function builtInSections(view: AppView): SectionId[] {
  return view.role === "owner" ? ["yours", "firmwide"] : ["firmwide"];
}

/**
 * Where an app a member made belongs for one person: with their own apps when they are one of its
 * owners, with the Slice apps when it is open to everyone, and with the apps shared with them
 * when it is private and someone else owns it, whether they edit it or only open it.
 */
export function memberSections(view: AppView): SectionId[] {
  const open = view.visibility === "public";
  if (view.role === "owner") return open ? ["yours", "firmwide"] : ["yours"];
  return [open ? "firmwide" : "shared"];
}

const byName = (a: VisibleApp, b: VisibleApp) =>
  a.app.name.localeCompare(b.app.name, "en", { sensitivity: "base" });

/**
 * Every tab with its apps in alphabetical order, including a tab with none. A search keeps the
 * apps whose name or description contains every word typed, in any order and any case.
 */
export function browse(tiles: readonly VisibleApp[], query = "") {
  const words = query.toLocaleLowerCase("en").split(/\s+/).filter(Boolean);
  const matches = ({ app }: VisibleApp) => {
    const text = `${app.name} ${app.description}`.toLocaleLowerCase("en");
    return words.every((word) => text.includes(word));
  };
  const found = tiles.filter(matches).sort(byName);
  return TABS.map(({ id, title }) => ({
    id,
    title,
    // All apps holds apps only. A skill is found on its own tab.
    tiles:
      id === "all"
        ? found.filter((tile) => !tile.sections.includes("skills"))
        : found.filter((tile) => tile.sections.includes(id)),
  }));
}
