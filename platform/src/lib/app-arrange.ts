// How the launcher's tiles are put in order and gathered under headings, and which use cases
// they can be narrowed to. Kept apart from React so it can be tested directly. It arranges only
// what a person was already told about; what anyone may open is decided by the server.
import { NO_FOLDER, SKILL_FOLDERS } from "../membership/skill-folders";
import { USE_CASES, type UseCaseId } from "../membership/use-cases";
import type { VisibleApp } from "./app-sections";

/** What the tiles can be put in order by. */
export type SortBy = "name" | "updated" | "used";
/** What the tiles can be gathered under headings by. */
export type GroupBy = "kind" | "use" | "owner" | "none";

/** The orders, as they are offered. The first is the one the launcher starts with. */
export const SORTS: readonly { id: SortBy; label: string }[] = [
  { id: "name", label: "Name" },
  { id: "updated", label: "Last updated" },
  { id: "used", label: "Most used by you" },
];
/** The groupings, as they are offered. The first is the one the launcher starts with. */
export const GROUPS: readonly { id: GroupBy; label: string }[] = [
  { id: "kind", label: "App or skill" },
  { id: "use", label: "Use case" },
  { id: "owner", label: "Owner" },
  { id: "none", label: "Nothing" },
];

export const isSort = (value: unknown): value is SortBy => SORTS.some((item) => item.id === value);
export const isGroup = (value: unknown): value is GroupBy =>
  GROUPS.some((item) => item.id === value);

const byName = (a: VisibleApp, b: VisibleApp) =>
  a.app.name.localeCompare(b.app.name, "en", { sensitivity: "base" });

/**
 * The tiles in one order, as a new list. Name is A to Z. Last updated is newest first, and an
 * app that does not say when it changed, as the built-in ones do not, comes after those that do.
 * Most used is by the seconds a person spent in each app, as `used` gives them by app ID. Apps
 * level on the chosen measure are by name.
 */
export function sortTiles(
  tiles: readonly VisibleApp[],
  by: SortBy,
  used: Readonly<Record<string, number>> = {},
): VisibleApp[] {
  const named = [...tiles].sort(byName);
  if (by === "updated")
    return named.sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
  if (by === "used") return named.sort((a, b) => (used[b.app.id] ?? 0) - (used[a.app.id] ?? 0));
  return named;
}

/** The use cases at least one of these tiles has, in the list's order. */
export const usesAmong = (tiles: readonly VisibleApp[]) =>
  USE_CASES.filter((item) => tiles.some((tile) => tile.uses?.includes(item.id)));

/** The tiles that have at least one of the use cases picked; all of them when none is picked. */
export const withUses = (tiles: readonly VisibleApp[], picked: readonly UseCaseId[]) =>
  picked.length === 0
    ? [...tiles]
    : tiles.filter((tile) => picked.some((id) => tile.uses?.includes(id)));

/** Some tiles under one heading. `title` is empty where the tiles need no heading. */
export type TileGroup = { key: string; title: string; tiles: VisibleApp[] };

/**
 * The tiles gathered under headings, each group in the order the tiles came in. A group with
 * nothing in it is left out.
 *
 * - `kind`: the apps, then the skills under Skills (docs/skills.md).
 * - `use`: a group for each use case, in the list's order, then the apps with none. An app with
 *   two use cases is under both.
 * - `owner`: a group for each owner, the person looking first as "You", then by name, then the
 *   apps whose owners this person was not told. An app with two owners is under both.
 * - `none`: one group with no heading.
 */
export function groupTiles(
  tiles: readonly VisibleApp[],
  by: GroupBy,
  /** The ID of the person looking, so their own apps can be headed "You". */
  me?: string,
): TileGroup[] {
  let groups: TileGroup[];
  if (by === "kind")
    groups = [
      { key: "apps", title: "", tiles: tiles.filter((tile) => tile.kind !== "skill") },
      { key: "skills", title: "Skills", tiles: tiles.filter((tile) => tile.kind === "skill") },
    ];
  else if (by === "use")
    groups = [
      ...USE_CASES.map((item) => ({
        key: `use-${item.id}`,
        title: item.name,
        tiles: tiles.filter((tile) => tile.uses?.includes(item.id)),
      })),
      {
        key: "use-none",
        title: "No use case",
        tiles: tiles.filter((tile) => !tile.uses?.length),
      },
    ];
  else if (by === "owner") {
    const owners = new Map<string, string>();
    for (const tile of tiles)
      for (const owner of tile.owners ?? []) owners.set(owner.id, owner.name);
    groups = [
      ...[...owners]
        .sort(
          ([a, aName], [b, bName]) =>
            Number(b === me) - Number(a === me) ||
            aName.localeCompare(bName, "en", { sensitivity: "base" }) ||
            a.localeCompare(b),
        )
        .map(([id, name]) => ({
          key: `owner-${id}`,
          title: id === me ? "You" : name,
          tiles: tiles.filter((tile) => tile.owners?.some((owner) => owner.id === id)),
        })),
      {
        key: "owner-none",
        title: "No owner named",
        tiles: tiles.filter((tile) => !tile.owners?.length),
      },
    ];
  } else groups = [{ key: "all", title: "", tiles: [...tiles] }];
  return groups.filter((group) => group.tiles.length > 0);
}

/** One folder of skills on the launcher (docs/skills.md#folders), with the skills it holds. */
export type SkillFolderGroup = { id: string; name: string; about: string; tiles: VisibleApp[] };

/**
 * The skills gathered into their folders, in the list's order, then the ones in no folder under
 * Other. Each folder keeps the order the skills came in. A folder with none of them is left out.
 */
export function skillFolders(skills: readonly VisibleApp[]): SkillFolderGroup[] {
  return [
    ...SKILL_FOLDERS.map((folder): SkillFolderGroup => ({
      id: folder.id,
      name: folder.name,
      about: folder.about,
      tiles: skills.filter((tile) => tile.folder === folder.id),
    })),
    { ...NO_FOLDER, tiles: skills.filter((tile) => !tile.folder) },
  ].filter((folder) => folder.tiles.length > 0);
}
