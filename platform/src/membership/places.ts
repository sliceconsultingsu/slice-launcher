// Where the screens about the firm and about running Slice OS live. They were tabs of a person's
// account until December 2026; now the account page is about the person only (an overview and
// their profile, each a screen of its own), Organization holds the firm's people, positions and
// teams, and Platform holds access levels and the activity log.
// Nothing here decides who may see what: the server does, and these rules only choose what to
// draw from the permissions it reports. Kept apart from React so each rule can be tested.
import { CONNECTIONS_HREF } from "../ai-connections/status";

/** A page made of the membership screens. */
export type Area = "account" | "organization" | "platform";
/** One screen of Organization or Platform. */
export type Section = "roster" | "members" | "levels" | "history";

type SectionPlace = {
  area: Exclude<Area, "account">;
  label: string;
  /** The screen's place in its page's address, so a link can open it and a reload stays on it. */
  hash: string;
  /** Whether someone with these permissions is shown the screen. */
  shown: (permissions: readonly string[]) => boolean;
};

const has = (permissions: readonly string[], ...any: string[]) =>
  any.some((permission) => permissions.includes(permission));

export const SECTIONS: Record<Section, SectionPlace> = {
  roster: {
    area: "organization",
    label: "Positions and projects",
    hash: "#positions-and-projects",
    shown: (permissions) => has(permissions, "members.read", "members.manage", "projects.manage"),
  },
  members: {
    area: "organization",
    label: "Members",
    hash: "#members",
    shown: (permissions) => has(permissions, "members.read", "members.manage"),
  },
  levels: {
    area: "platform",
    label: "Access levels",
    hash: "#access-levels",
    shown: (permissions) => has(permissions, "levels.manage"),
  },
  history: {
    area: "platform",
    label: "Activity",
    hash: "#activity",
    shown: (permissions) => has(permissions, "audit.read"),
  },
};

export const AREAS: Record<Exclude<Area, "account">, { title: string; href: string }> = {
  organization: { title: "Organization", href: "/organization" },
  platform: { title: "Platform", href: "/platform" },
};

/** The screens of one page that someone with these permissions is shown, in the order drawn. */
export function sectionsFor(area: Area, permissions: readonly string[]): Section[] {
  return (Object.keys(SECTIONS) as Section[]).filter(
    (section) => SECTIONS[section].area === area && SECTIONS[section].shown(permissions),
  );
}

/** The screen an address names on one page, if it has one there. */
export function sectionForHash(area: Area, hash: string): Section | null {
  return (
    (Object.keys(SECTIONS) as Section[]).find(
      (section) => SECTIONS[section].area === area && SECTIONS[section].hash === hash,
    ) ?? null
  );
}

/** Which of the two pages the side bar links to for someone with these permissions. */
export function placesFor(permissions: readonly string[]): Exclude<Area, "account">[] {
  return (Object.keys(AREAS) as Exclude<Area, "account">[]).filter(
    (area) => sectionsFor(area, permissions).length > 0,
  );
}

/** A screen of a person's own account. */
export type AccountScreen = "overview" | "profile";

export const ACCOUNT_SCREENS: Record<AccountScreen, { label: string; hash: string }> = {
  overview: { label: "Overview", hash: "" },
  profile: { label: "Profile", hash: "#profile" },
};

/** The account screen an address names: the profile when it asks for it, the overview otherwise. */
export const accountScreenForHash = (hash: string): AccountScreen =>
  hash === ACCOUNT_SCREENS.profile.hash ? "profile" : "overview";

/**
 * Where an address of the old account page leads now, or null when it is still on the account
 * page. Links saved before the move, and other apps' links, keep working through this.
 */
export function movedFromAccount(hash: string): string | null {
  if (hash === "#connected-apps") return CONNECTIONS_HREF;
  const section = (Object.keys(SECTIONS) as Section[]).find((id) => SECTIONS[id].hash === hash);
  return section ? `${AREAS[SECTIONS[section].area].href}${hash}` : null;
}
