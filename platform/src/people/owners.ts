// An app's owners as people: where one person's page is, the letter in their icon, and the order
// a card shows them in. Kept apart from React, and from everything else here, so any part of the
// launcher can use it. Nothing here decides who may see what; the server does.
import type { AppOwner } from "../membership/contracts";

/** The page for one person. */
export const profileUrl = (id: string) => `/people/${encodeURIComponent(id)}`;

/** The letter in a person's icon. */
export const initial = (name: string) => (name.trim() || "Member").charAt(0).toUpperCase();

/**
 * An app's owners as people. A page loaded in the moment a release switches over can be answered
 * by the release before this was told, so a missing list is an empty one.
 */
export const ownersOf = (told: { owners?: readonly AppOwner[] }): readonly AppOwner[] =>
  told.owners ?? [];

/** Owners in the order a card shows them: whoever started the app first, then by name. */
export function inCardOrder(owners: readonly AppOwner[]): AppOwner[] {
  return [...owners].sort(
    (a, b) =>
      Number(Boolean(b.made)) - Number(Boolean(a.made)) ||
      a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
  );
}

/**
 * What an owner's icon says about them when it is hovered or focused, under their name. `kind`
 * is what they own: an app, or a skill (docs/skills.md).
 */
export const ownerLine = (owner: AppOwner, kind: "app" | "skill" = "app") =>
  owner.made ? `Owner, started this ${kind}` : "Owner";
