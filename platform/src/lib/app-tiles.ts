// Every tile one person is shown, worked out from their membership view. Kept apart from the
// launcher's screens so the side bar of every page can count them without loading those screens.
// What anyone may open is decided by the server; this only arranges what it reported.
import type { AppView } from "../membership/contracts";
import { ownersOf } from "../people/owners";
import {
  browse,
  builtInSections,
  type Narrowing,
  type TabId,
  type VisibleApp,
} from "./app-sections";
import { apps, type LauncherApp } from "./apps";
import { memberTiles, skillTiles } from "./member-app-model";

/**
 * Built-in apps this person can open or run. They are the firm's apps, and also the person's own
 * when they are named as an owner. Anything the membership view does not mention is hidden.
 */
export function visibleApps(catalog: readonly LauncherApp[], told: readonly AppView[]) {
  const shown: VisibleApp[] = [];
  for (const app of catalog) {
    const view = told.find((item) => item.id === app.id);
    if (view && (view.canOpen || view.canManage))
      shown.push({
        app,
        isPrivate: view.visibility === "private",
        canManage: view.canManage,
        sections: builtInSections(view),
        owners: ownersOf(view),
        ...(view.uses?.length ? { uses: view.uses } : {}),
      });
  }
  return shown;
}

/** What of a membership view the tiles are worked out from. */
type Told = { apps: readonly AppView[]; appHost: string | null };

/** Every app this person is shown, built in or made by a member. */
export const tilesFor = (view: Told) => [
  ...visibleApps(apps, view.apps),
  ...memberTiles(view.apps, view.appHost),
];

/** Every app and every skill this person is shown: what the launcher's tabs hold. */
export const everyTile = (view: Told) => [...tilesFor(view), ...skillTiles(view.apps)];

/** How many apps and skills each of the launcher's tabs holds for this person. */
export function tabCounts(
  tiles: readonly VisibleApp[],
  query = "",
  narrowing: Narrowing = {},
): Record<TabId, number> {
  const counts = {} as Record<TabId, number>;
  for (const tab of browse(tiles, query, narrowing))
    counts[tab.id] = tab.tiles.length + tab.skills.length;
  return counts;
}
