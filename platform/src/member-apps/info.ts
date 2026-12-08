// What a member app's page in the launcher shows beyond the membership view: its guide, the tools
// it offers to a member's AI and, for its owners and editors, what it takes to manage it: its
// published versions, who it is shared with and how it is used. An app someone is not on is
// answered exactly like one that does not exist.
import { editsApp, settingsFor } from "../membership/app-access";
import { MembershipError } from "../membership/contracts";
import type { Identity } from "../membership/contracts";
import { effectivePermissions } from "../membership/domain";
import type { Repository } from "../membership/repository";
import { authorizeMember } from "../platform/access";
import { offeredName } from "./app-tools";
import { memberAppDescriptor, memberApps, shownVersion, toolsApproved } from "./registry";
import type { AppUsage, Count } from "../usage/usage";

/**
 * A screen's name as a person reads it, for one that is not a section of the app's bar and so
 * has no label of its own: "team-tasks" is "Team tasks", "home" is "Home".
 */
export const screenLabel = (name: string) => {
  const words = name.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** One tool as the app's page lists it. */
export interface ToolInfo {
  /** The name a member's AI calls it by. */
  name: string;
  description: string;
  readOnly: boolean;
  /** The label of the extra power a person needs, or null: anyone who can open the app. */
  power: string | null;
  /** What it takes, as the AI is told. Only for the people who run the app. */
  input?: unknown;
}
export interface AppInfo {
  /** Markdown from the live version, or from the latest for the people who work on an offline app. */
  guide: string;
  /** The latest versions, newest first, for the app's owners and editors. */
  versions?: {
    version: number;
    at: string;
    by: string;
    /** Whether a person saved it by hand in the app's view; otherwise an AI published it. */
    byHand: boolean;
  }[];
  /**
   * The tools the live version offers to a member's AI. Someone who merely opens the app is told
   * of them only once an owner has agreed to them; the people who run it always are, with the
   * fingerprint an owner's OK is given for.
   */
  tools?: { list: ToolInfo[]; approved: boolean; digest?: string };
  /**
   * How much of people's details in Slice's history this app is told (docs/history.md), for the
   * app's owners and editors. Null: none. Left out for a skill.
   */
  history?: { details: "offered" | "all" | null };
  /**
   * Whether a Slice admin has let this app's server code ask the outside model (docs/models.md),
   * for the app's owners and editors. Left out for a skill.
   */
  model?: { allowed: boolean };
  /**
   * Whether people outside Slice can open this app's pages under /open/ without signing in
   * (docs/member-apps.md, "Pages open to people outside Slice"), for everyone who sees the app's
   * page: someone using an app should know whether it has a public side. `allowed` is a Slice
   * admin's say for this app; `on` is the switch for all of Slice OS, without which no app is
   * open whatever was said for it. Left out for a skill.
   */
  open?: { allowed: boolean; on: boolean };
  /**
   * The kinds of file a person can hand this app from Files (docs/files.md, "Opening a file with
   * an app"), by ending, and which of them a Slice admin agreed to, for everyone who sees the
   * app's page. Until an ending is agreed to, only the people who run the app are offered it.
   * Left out for a skill and for an app that opens nothing.
   */
  files?: { opens: string[]; allowed: string[] };
  /**
   * Who the app is shared with, for its owners and editors. An owner changes it in the app's
   * settings; an editor is shown it and cannot.
   */
  sharing?: {
    visibility: "private" | "public";
    people: { id: string; name: string; role: "owner" | "editor" | "viewer" }[];
  };
  /**
   * How the app has been used lately (src/usage/usage.ts), for its owners and editors. Left out
   * for a skill, which has no pages to count, and where use is not being read.
   */
  use?: Omit<AppUsage, "people" | "screens" | "events"> & {
    people: { id: string; name: string; opens: number; seconds: number; lastDay: string }[];
    /**
     * How often each screen was shown and each thing the app counts happened, with what to call
     * it. Totals and how many people: never who.
     */
    screens: (Count & { label: string })[];
    events: (Count & { label: string })[];
  };
  /**
   * Whether the version being shown keeps data on Slice OS, in a database of the app's own, for
   * the app's owners and editors. Left out for a skill.
   */
  server?: boolean;
}

export interface AppInfoDeps {
  /** Everyone's use of one app lately. Left out, the app's page shows none. */
  usage?: (appId: string) => Promise<AppUsage>;
  /** Whether open pages are switched on for all of Slice OS. Left out, they are off. */
  openPages?: boolean;
}

/** How many versions an app's History lists. Every version is kept; older ones are not listed. */
export const HISTORY_LENGTH = 30;

export async function appInfo(
  identity: Identity,
  repository: Repository,
  appId: string,
  deps: AppInfoDeps = {},
): Promise<AppInfo> {
  const state = await repository.load();
  const member = authorizeMember(state, identity);
  const app = memberApps(state).find((item) => item.id === appId);
  const runs = app ? editsApp(state, member, app.id) : false;
  if (
    !app ||
    !(
      runs ||
      effectivePermissions(state, member, [memberAppDescriptor(app)]).includes(`app.${appId}.open`)
    )
  )
    throw new MembershipError(404, "App not found.");
  // The guide of the version this person is shown; for the owners and editors of an offline app,
  // the latest one.
  const shown = shownVersion(app, runs) ?? (runs && app.latest ? app.latest : null);
  const version = shown === null ? null : await repository.version(appId, shown);
  const guide = version?.guide ?? "";
  // Tools are agreed to, and offered to other people, for the live version only.
  const approved = toolsApproved(app);
  const live =
    app.live !== null && app.tools && (runs || approved)
      ? await repository.version(appId, app.live)
      : null;
  const tools: Pick<AppInfo, "tools"> = live?.tools?.length
    ? {
        tools: {
          list: live.tools.map((tool) => ({
            name: offeredName(appId, tool.name),
            description: tool.description,
            readOnly: tool.readOnly,
            power:
              tool.power === null
                ? null
                : (live.powers.find((power) => power.id === tool.power)?.label ?? tool.power),
            ...(runs ? { input: tool.input } : {}),
          })),
          approved,
          ...(runs ? { digest: app.tools!.digest } : {}),
        },
      }
    : {};
  const open: Pick<AppInfo, "open"> =
    app.kind === "skill"
      ? {}
      : { open: { allowed: Boolean(app.openPages), on: deps.openPages === true } };
  const opens = app.kind === "skill" || app.live === null ? [] : (app.opens ?? []);
  const files: Pick<AppInfo, "files"> = opens.length
    ? {
        files: {
          opens,
          allowed: (app.filesAllowed?.opens ?? []).filter((ending) => opens.includes(ending)),
        },
      }
    : {};
  if (!runs) return { guide, ...tools, ...open, ...files };
  const name = (memberId: string) =>
    state.members.find((item) => item.id === memberId)?.name || "A former member";
  const settings = settingsFor(state, appId);
  // Someone who has not said their name yet is still a member, and is not called a former one.
  const called = (memberId: string) => {
    const found = state.members.find((item) => item.id === memberId);
    return found ? found.name || "A member with no name yet" : "A former member";
  };
  const listed = (ids: readonly string[], role: "owner" | "editor" | "viewer") =>
    ids.map((id) => ({ id, name: called(id), role }));
  // Someone named more than once is listed once, as the most they are.
  const people = [
    ...listed(settings.managers, "owner"),
    ...listed(settings.editors, "editor"),
    ...listed(
      settings.people.map((person) => person.memberId),
      "viewer",
    ),
  ].filter((person, at, all) => all.findIndex((other) => other.id === person.id) === at);
  const used = app.kind === "skill" || !deps.usage ? null : await deps.usage(appId);
  return {
    guide,
    ...tools,
    ...open,
    ...files,
    sharing: { visibility: settings.visibility, people },
    ...(used
      ? {
          use: {
            ...used,
            people: used.people.map(({ memberId, ...counted }) => ({
              id: memberId,
              name: called(memberId),
              ...counted,
            })),
            // A screen is called what the app's bar calls it, where it is a section of the bar.
            screens: used.screens.map((screen) => ({
              ...screen,
              label:
                version?.sections?.find((section) => section.screen === screen.name)?.label ??
                screenLabel(screen.name),
            })),
            // Called what the version being shown calls it; a name it no longer lists, by name.
            events: used.events.map((event) => ({
              ...event,
              label: version?.events?.find((item) => item.name === event.name)?.label ?? event.name,
            })),
          },
        }
      : {}),
    ...(app.kind === "skill" ? {} : { server: Boolean(version?.server) }),
    ...(app.kind === "skill" ? {} : { history: { details: app.historyDetails?.level ?? null } }),
    ...(app.kind === "skill" ? {} : { model: { allowed: Boolean(app.modelAccess) } }),
    versions: (await repository.versions(appId, HISTORY_LENGTH)).map((record) => ({
      version: record.version,
      at: record.at,
      by: name(record.publishedBy),
      byHand: Boolean(record.edit),
    })),
  };
}
