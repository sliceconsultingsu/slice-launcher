// Which of the launcher's lists each of a person's apps is on, and how search narrows them. Kept
// apart from React so it can be tested directly. What anyone may open is decided by the server.
import type { AppOwner, AppView } from "../membership/contracts";
import { inCardOrder, ownersOf } from "../people/owners";
import type { LauncherApp } from "./apps";

/**
 * A list an app can be on. An app is on at least one, and can be on more. A skill
 * (docs/skills.md) is on the same lists by the same rules, and is shown in a section of its own
 * within each: it is not an app, and it has no tab of its own.
 */
export type SectionId = "yours" | "firmwide" | "shared" | "others";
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
  /** The app's owners, as far as this person was told them. Shown on its card. */
  owners?: readonly AppOwner[];
  /** Where a click goes when it is not the built-in route; null when the app cannot be opened. */
  href?: string | null;
  /** Shown when the app cannot be opened, e.g. "Offline". */
  unavailable?: string;
  /** Where one of a person's own apps stands when others cannot open it, e.g. "Not built yet". */
  standing?: string;
};

/**
 * The tabs beside the apps, in the order they are shown. The first holds every app that is this
 * person's to use. The last is only for a Slice admin, and only its apps are grouped by person.
 */
export const TABS: readonly { id: TabId; title: string }[] = [
  { id: "all", title: "All apps" },
  { id: "yours", title: "Your apps" },
  { id: "firmwide", title: "Slice apps" },
  { id: "shared", title: "Shared with you" },
  { id: "others", title: "Other people's apps" },
];

/**
 * Whether this person can run the app only because they are a Slice admin. An admin can open and
 * change every app without being named on it. That does not make an app theirs: it is listed as
 * its owners' app, and when it is private it is kept off the admin's own lists altogether.
 */
const asAdmin = (view: AppView) => view.canManage && view.role !== "owner";

/**
 * Where a built-in app belongs for one person. It is the firm's, so it is with the Slice apps,
 * and it is with their own apps as well when they are named as one of its owners. A Slice admin
 * who was not given a private app sees it only with the other people's apps, under its owners;
 * with no owner named, it is nobody else's, so it stays with the Slice apps.
 */
export function builtInSections(view: AppView): SectionId[] {
  if (view.role === "owner") return ["yours", "firmwide"];
  if (!asAdmin(view) || ownersOf(view).length === 0) return ["firmwide"];
  return view.visibility === "private" && view.role === null ? ["others"] : ["firmwide", "others"];
}

/**
 * Where an app a member made belongs for one person: with their own apps when they are one of its
 * owners, with the Slice apps when it is open to everyone, and with the apps shared with them
 * when it is private and someone else owns it, whether they edit it or only open it. A Slice
 * admin also has it with the other people's apps, and has a private app they were not given
 * nowhere else.
 */
export function memberSections(view: AppView): SectionId[] {
  const open = view.visibility === "public";
  if (view.role === "owner") return open ? ["yours", "firmwide"] : ["yours"];
  if (!asAdmin(view)) return [open ? "firmwide" : "shared"];
  if (open) return ["firmwide", "others"];
  return view.role === null ? ["others"] : ["shared", "others"];
}

/** Whether an app is on one of this person's own lists, not only with the other people's apps. */
const onOwnLists = (tile: VisibleApp) => tile.sections.some((section) => section !== "others");

/** The apps and skills of one person, for the tab that lists other people's. */
export type PersonGroup = {
  /** Who they belong to; null for the ones with no owner named. */
  person: { id: string; name: string } | null;
  tiles: VisibleApp[];
  skills: VisibleApp[];
};

/**
 * Apps grouped by the person they belong to, people in alphabetical order and the apps with no
 * owner last. An app is listed once: under whoever started it while they still own it, and
 * otherwise under the first of its owners by name.
 */
export function byPerson(tiles: readonly VisibleApp[]): PersonGroup[] {
  const groups = new Map<string, PersonGroup>();
  for (const tile of tiles) {
    const owner = inCardOrder(tile.owners ?? [])[0] ?? null;
    const key = owner?.id ?? "";
    const group = groups.get(key) ?? {
      person: owner && { id: owner.id, name: owner.name },
      tiles: [],
      skills: [],
    };
    (tile.kind === "skill" ? group.skills : group.tiles).push(tile);
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (a, b) =>
      Number(a.person === null) - Number(b.person === null) ||
      (a.person?.name ?? "").localeCompare(b.person?.name ?? "", "en", { sensitivity: "base" }),
  );
}

const byName = (a: VisibleApp, b: VisibleApp) =>
  a.app.name.localeCompare(b.app.name, "en", { sensitivity: "base" });

/**
 * Every tab with its apps, and its skills apart from them, each in alphabetical order, including
 * a tab with none. The tab of other people's apps is there only for someone who has any, which
 * is a Slice admin, and the first tab leaves out what is only on that one. A search keeps the
 * apps whose name or description contains every word typed, in any order and any case.
 */
export function browse(tiles: readonly VisibleApp[], query = "") {
  const words = query.toLocaleLowerCase("en").split(/\s+/).filter(Boolean);
  const matches = ({ app }: VisibleApp) => {
    const text = `${app.name} ${app.description}`.toLocaleLowerCase("en");
    return words.every((word) => text.includes(word));
  };
  const found = tiles.filter(matches).sort(byName);
  const hasOthers = tiles.some((tile) => tile.sections.includes("others"));
  return TABS.filter(({ id }) => id !== "others" || hasOthers).map(({ id, title }) => {
    const here =
      id === "all" ? found.filter(onOwnLists) : found.filter((tile) => tile.sections.includes(id));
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
