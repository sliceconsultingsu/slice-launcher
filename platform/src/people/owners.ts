// An app's owners as people: where one person's page is, the letters in their icon, and the order
// a card shows them in. Kept apart from React, and from everything else here, so any part of the
// launcher can use it. Nothing here decides who may see what; the server does.
import type { AppOwner } from "../membership/contracts";

/** The page for one person. */
export const profileUrl = (id: string) => `/people/${encodeURIComponent(id)}`;

/** The letters in a person's icon: the first letter of their first name and of their last. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "M";
  const first = [...words[0]][0];
  const last = words.length > 1 ? [...words[words.length - 1]][0] : "";
  return (first + last).toUpperCase();
}

/** How many tints a person's icon can have: `.tint-0` and up in app/globals.css. */
export const TINTS = 6;

/** Which tint a person's icon has. It comes from their name, so it is the same wherever they are. */
export function tintOf(name: string): number {
  let hash = 0;
  for (const character of name.trim().toLowerCase())
    hash = (hash * 31 + character.codePointAt(0)!) % 65521;
  return hash % TINTS;
}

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
