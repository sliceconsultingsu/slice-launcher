// How apps members made (docs/member-apps.md) appear in the launcher, kept apart from React so it
// can be tested directly. What anyone may do is decided by the server; this only words it.
import type { AppView } from "../membership/contracts";
import { ownersOf } from "../people/owners";
import { memberSections, type VisibleApp } from "./app-sections";
import type { LauncherApp } from "./apps";

/** Member apps share one icon: they have no icon file in this repository. */
export const MEMBER_APP_ICON = "/brand/member-app.svg";

/** A member app described like a built-in one, or null for a built-in app. */
export function memberLauncherApp(view: AppView): LauncherApp | null {
  if (!view.member) return null;
  return {
    id: view.id,
    name: view.member.name,
    description: view.member.description,
    icon: MEMBER_APP_ICON,
    // Its extra powers are its only permissions; only its owners and editors are told them.
    permissions: (view.member.manage?.powers ?? []).map(({ id, label }) => ({ id, label })),
  };
}

/** The mark every skill a member made is shown with. */
export const MEMBER_SKILL_ICON = "/brand/member-skill.svg";

/**
 * Tiles for the skills this person was told about (docs/skills.md), by name. A skill opens at its
 * page on Slice OS, for everyone who can open it, and is on the Skills tab alone. Each says whose
 * it is, since the one tab holds the person's own, the ones shared with them and the firm's.
 */
export function skillTiles(told: readonly AppView[]): VisibleApp[] {
  const tiles: VisibleApp[] = [];
  for (const view of told) {
    const skill = view.member;
    if (skill?.kind !== "skill" || !(view.canOpen || view.canEdit)) continue;
    const manage = skill.manage;
    // A skill's owners and editors can open its page whatever is live.
    const openable = skill.live || Boolean(manage);
    tiles.push({
      app: {
        id: view.id,
        name: skill.name,
        description: skill.description,
        icon: MEMBER_SKILL_ICON,
        permissions: [],
      },
      isPrivate: view.visibility === "private",
      canManage: view.canManage,
      sections: ["skills"],
      href: openable ? skillUrl(view.id) : null,
      ...(openable
        ? manage
          ? {
              standing:
                manage.latest === 0
                  ? "Not built yet"
                  : view.role === "owner"
                    ? "Yours"
                    : view.visibility === "public"
                      ? "Open to everyone"
                      : "Shared with you",
            }
          : view.role === "owner"
            ? {}
            : { standing: view.visibility === "public" ? "Open to everyone" : "Shared with you" }
        : { unavailable: "Offline" }),
    });
  }
  return tiles.sort((a, b) => a.app.name.localeCompare(b.app.name, "en", { sensitivity: "base" }));
}

/** A member app's own address, or null while member apps are off. */
export const memberAppUrl = (id: string, appHost: string | null) =>
  appHost ? `https://${id}.${appHost}` : null;

/** Where an app opens for its owners and editors: its workspace, the app under one slim bar. */
export const workspaceUrl = (id: string) => `/build/${id}`;

/** A skill's page on Slice OS (docs/skills.md). A skill has no address of its own. */
export const skillUrl = (id: string) => `/skills/${id}`;

/** Where something a member made opens: a skill at its page, an app at its own address. */
export const openAddress = (view: AppView, appHost: string | null) =>
  view.member?.kind === "skill" ? skillUrl(view.id) : memberAppUrl(view.id, appHost);

/**
 * Tiles for the member apps this person was told about, by name, each on its lists. An app this
 * person is named as an owner or editor of opens in its workspace, built or not; every other app
 * opens at its own address, which is also what a Slice admin gets for an app they are not on.
 */
export function memberTiles(told: readonly AppView[], appHost: string | null): VisibleApp[] {
  if (!appHost) return [];
  const tiles: VisibleApp[] = [];
  for (const view of told) {
    const app = memberLauncherApp(view);
    // A skill is not an app: it has no address and its own tab (docs/skills.md).
    if (!app || !view.member || view.member.kind === "skill") continue;
    if (!(view.canOpen || view.canEdit)) continue;
    const manage = view.member.manage;
    // An app's owners and editors can open its preview even while nothing is live.
    const openable = view.member.live || (manage?.preview ?? null) !== null;
    const sections = memberSections(view);
    const shared = {
      app,
      isPrivate: view.visibility === "private",
      canManage: view.canManage,
      owners: ownersOf(view),
    };
    if ((view.role === "owner" || view.role === "editor") && manage)
      tiles.push({
        ...shared,
        sections,
        href: workspaceUrl(view.id),
        ...(openable ? {} : { standing: manage.latest === 0 ? "Not built yet" : "Offline" }),
      });
    else
      tiles.push({
        ...shared,
        sections,
        href: openable ? memberAppUrl(view.id, appHost) : null,
        ...(openable ? {} : { unavailable: "Offline" }),
      });
  }
  return tiles.sort((a, b) => a.app.name.localeCompare(b.app.name, "en", { sensitivity: "base" }));
}

/** One version in an app's History, with what can be done to it now. */
export type HistoryRow = {
  version: number;
  /** When, by whom and how it was made, in one line. */
  line: string;
  /** What everyone the app is shared with gets. */
  live: boolean;
  /** What the app's owners and editors are being shown in place of the live version. */
  viewed: boolean;
  /** Whether this person can be offered View, Stop viewing and Make it live. */
  can: { view: boolean; stop: boolean; live: boolean };
};

const day = (at: string) =>
  new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/**
 * The rows of an app's History, newest first, for someone who may edit it. Looking at a version
 * shows it to the app's owners and editors only; making it live is what brings it back for
 * everyone, and only an owner does that while nothing is live. The server decides; this words it.
 */
export function historyRows(
  told: AppView,
  versions: readonly { version: number; at: string; by: string; byHand?: boolean }[],
): HistoryRow[] {
  const manage = told.member?.manage;
  if (!manage) return [];
  const mayGoLive = told.canManage || manage.liveVersion !== null;
  return versions.map((item) => {
    const live = item.version === manage.liveVersion;
    const viewed = item.version === manage.preview;
    return {
      version: item.version,
      line: `${day(item.at)} · ${item.by}${item.byHand ? " · changed by hand" : ""}`,
      live,
      viewed,
      can: { view: !viewed && !live, stop: viewed, live: viewed && !live && mayGoLive },
    };
  });
}

/** For a Slice admin: the member apps whose owners asked to make them Public. */
export function waitingForAdmin(told: readonly AppView[], admin: boolean) {
  if (!admin) return [];
  return told.flatMap((view) =>
    view.member?.manage?.publicRequestedBy
      ? [{ id: view.id, name: view.member.name, by: view.member.manage.publicRequestedBy }]
      : [],
  );
}

/** For a Slice admin: the member apps whose live tools nobody has agreed to yet. */
export function toolsWaitingForAdmin(told: readonly AppView[], admin: boolean) {
  if (!admin) return [];
  return told.flatMap((view) =>
    view.member?.manage?.tools && !view.member.manage.tools.approved
      ? [{ id: view.id, name: view.member.name, count: view.member.manage.tools.count }]
      : [],
  );
}

/**
 * What saving an app as Public does. "free": it becomes Public. "ask": it stays Private and a
 * Slice admin is asked. "approve": a Slice admin's save is the one-time OK.
 */
export type PublicRule = "free" | "ask" | "approve";
export function publicRule(view: AppView, admin: boolean): PublicRule {
  const manage = view.member?.manage;
  if (!manage || manage.publicApproved) return "free";
  return admin ? "approve" : "ask";
}

/** The line under the Public choice. */
export function publicNote(rule: PublicRule, requestedBy: string | null): string {
  const everyone = "Every active member of Slice";
  if (rule === "ask")
    return requestedBy
      ? `${everyone}. Waiting for a Slice admin's OK.`
      : `${everyone}. This needs a Slice admin's OK: saving asks them, and the app stays Private until they agree.`;
  if (rule === "approve" && requestedBy)
    return `${everyone}. ${requestedBy} asked for this; saving it as Public agrees, once and for later versions too.`;
  if (rule === "approve")
    return `${everyone}. Saving it as Public is your OK, once and for later versions too.`;
  return everyone;
}
