// Which of the launcher's lists each of a person's apps is on, and how search narrows them. Kept
// apart from React so it can be tested directly. What anyone may open is decided by the server.
import type { AppOwner, AppView } from "../membership/contracts";
import type { SkillFolderId } from "../membership/skill-folders";
import type { UseCaseId } from "../membership/use-cases";
import type { LauncherApp } from "./apps";

/**
 * A list an app can be on. An app is on at least one, and can be on more. A skill
 * (docs/skills.md) is on the same lists by the same rules, and is shown in a section of its own
 * within each: it is not an app, and it has no tab of its own.
 */
export type SectionId = "yours" | "firmwide" | "shared";
/** What the launcher can be narrowed to: everything, or one list. */
export type TabId = "all" | SectionId;

export type VisibleApp = {
  /** Set for a skill, which is listed under Skills within a tab. Missing: an app. */
  kind?: "skill";
  app: LauncherApp;
  isPrivate: boolean;
  /** Whether this person may do what an owner of the app does, so is offered its settings. */
  canManage: boolean;
  /** Every list the app is on for this person. */
  sections: readonly SectionId[];
  /**
   * Set for a private app or skill nobody put this person on, which they are told about only
   * because they are a Slice admin. It is on no list, All apps included, until they ask to be
   * shown these.
   */
  unlisted?: boolean;
  /** The app's owners, as far as this person was told them. Shown on its card. */
  owners?: readonly AppOwner[];
  /** What the app is for, as its owners tagged it. Shown on its card; missing when untagged. */
  uses?: readonly UseCaseId[];
  /** For a skill: the folder the launcher files it under. Missing when it is in none. */
  folder?: SkillFolderId;
  /** When what people get last changed. Only an app or skill a member made says. */
  updatedAt?: string;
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

/**
 * Whether something a member made is private and this person is not on it. Only a Slice admin is
 * told about one of those: they can open and run every app, but nobody shared this one with them,
 * so it is kept off their lists until they ask for it.
 */
export const isUnlisted = (view: AppView) => view.visibility === "private" && view.role === null;

/** What narrows the launcher besides a search and a tab. */
export type Narrowing = {
  /** Whether the private apps a Slice admin is not on are shown. */
  unlisted?: boolean;
  /** The use cases picked: an app is kept when it has any of them. None picked keeps every app. */
  uses?: readonly UseCaseId[];
};

const byName = (a: VisibleApp, b: VisibleApp) =>
  a.app.name.localeCompare(b.app.name, "en", { sensitivity: "base" });

/**
 * Every tab with its apps, and its skills apart from them, each in alphabetical order, including
 * a tab with none. A search keeps the
 * apps whose name or description contains every word typed, in any order and any case. The
 * private apps a Slice admin is not on are left out unless `unlisted` is set, and are then
 * under All apps only. With `uses`, only the apps tagged with at least one of those use cases
 * are kept.
 */
export function browse(
  tiles: readonly VisibleApp[],
  query = "",
  { unlisted = false, uses = [] }: Narrowing = {},
) {
  const words = query.toLocaleLowerCase("en").split(/\s+/).filter(Boolean);
  const matches = ({ app }: VisibleApp) => {
    const text = `${app.name} ${app.description}`.toLocaleLowerCase("en");
    return words.every((word) => text.includes(word));
  };
  const found = tiles
    .filter(
      (tile) =>
        (unlisted || !tile.unlisted) &&
        (uses.length === 0 || uses.some((id) => tile.uses?.includes(id))) &&
        matches(tile),
    )
    .sort(byName);
  return TABS.map(({ id, title }) => {
    const here = id === "all" ? found : found.filter((tile) => tile.sections.includes(id));
    return {
      id,
      title,
      /** The tab's apps. */
      tiles: here.filter((tile) => tile.kind !== "skill"),
      /** The tab's skills, shown under the apps in a section of their own. */
      skills: here.filter((tile) => tile.kind === "skill"),
    };
  });
}
