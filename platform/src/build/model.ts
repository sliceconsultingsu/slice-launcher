// What an app's workspace (docs/member-apps.md) says about the app, kept apart from React so it
// can be tested directly: where the app stands, and the message that hands it to its maker's AI.
// What anyone may do is decided by the server; this only words it.
import type { AppBrief, AppView, View } from "../membership/contracts";
import { memberAppUrl } from "../lib/member-app-model";
import type { NeedsProfile } from "../membership/membership-client";
import { skillBrief, skillChangeRequest, useMessage } from "../skills/page-model";
import { isUntitled } from "./new-app";
import { changeRequestFor } from "./workspace-model";

/** What a page that shows one person's membership has to go on. */
export type BuildLoad =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "failed"; message: string }
  | { kind: "loaded"; view: View | NeedsProfile };

/** Where an app stands, in the order a person meets the stages. */
export type Stage = "draft" | "preview" | "live" | "offline";

export interface BuildApp {
  id: string;
  name: string;
  /** What it is for, as its maker or its live version put it. */
  purpose: string;
  stage: Stage;
  /** One sentence on where it stands. */
  line: string;
  /** Its own address, or null while member apps are off. */
  address: string | null;
  /** The version only its owners and editors are shown, if there is one. */
  preview: number | null;
  /**
   * The version its owners and editors are looking at: its preview, else what is live, else the
   * latest one while it is offline. Null before the first publish.
   */
  shown: number | null;
  brief: AppBrief | null;
  /** Whether this person may share it, which only an owner may. */
  canShare: boolean;
  /**
   * Whether this person may put a version live now. An editor may once something is live; only an
   * owner puts an app live while nothing is.
   */
  canGoLive: boolean;
}

export const STAGE_LABEL: Record<Stage, string> = {
  draft: "Draft",
  preview: "Preview",
  live: "Live",
  offline: "Offline",
};

/** The profile's status badges: a preview is waiting on its maker, a live app is active. */
export const STAGE_BADGE: Record<Stage, string> = {
  draft: "",
  preview: "status-pending",
  live: "status-active",
  offline: "",
};

/** An editor may choose which version is live, but only an owner puts one live when none is. */
const canGoLive = (view: AppView) => view.canManage || view.member!.manage!.liveVersion !== null;

function standing(view: AppView): { stage: Stage; line: string } {
  const manage = view.member!.manage!;
  if (manage.latest === 0)
    return { stage: "draft", line: "Empty. Waiting for your AI to publish a first preview." };
  if (manage.preview !== null)
    return {
      stage: "preview",
      line:
        manage.liveVersion === null
          ? `Version ${manage.preview} is a preview only its owners and editors can see.${canGoLive(view) ? "" : " An owner makes it live."}`
          : manage.preview < manage.liveVersion
            ? // Chosen from the app's History: an earlier version, looked at without bringing it back.
              `You are looking at version ${manage.preview}, an earlier one. Everyone else still gets version ${manage.liveVersion}.`
            : `Version ${manage.preview} is a preview. Everyone else still gets version ${manage.liveVersion}.`,
    };
  if (manage.liveVersion === null)
    return { stage: "offline", line: "Offline. Nobody can open it." };
  const live = `Version ${manage.liveVersion} is live`;
  if (view.visibility === "public") return { stage: "live", line: `${live} for every member.` };
  // Who a private app is shared with is told only to its owners.
  if (!view.settings) return { stage: "live", line: `${live}.` };
  const viewers = view.settings.people.length;
  return {
    stage: "live",
    line:
      viewers === 0
        ? `${live}, and private to its owners and editors.`
        : `${live}, shared with ${viewers} ${viewers === 1 ? "person" : "people"}.`,
  };
}

function buildApp(view: View, app: AppView): BuildApp {
  const manage = app.member!.manage!;
  return {
    id: app.id,
    name: app.member!.name,
    purpose: app.member!.description,
    ...standing(app),
    address: memberAppUrl(app.id, view.appHost),
    preview: manage.preview,
    shown: manage.preview ?? manage.liveVersion ?? (manage.latest > 0 ? manage.latest : null),
    brief: manage.brief,
    canShare: app.canManage,
    canGoLive: canGoLive(app),
  };
}

/**
 * One app for its workspace, for anyone who may edit it: its owners and editors, and Slice's
 * admins. Null for any other app, which is answered like one that does not exist.
 */
export function workspaceApp(view: View, id: string): BuildApp | null {
  // A skill has a page of its own (docs/skills.md) and nothing to run in a workspace.
  const app = view.apps.find(
    (item) => item.id === id && item.member?.manage && item.member.kind !== "skill",
  );
  return app ? buildApp(view, app) : null;
}

/** An app as the bar shows it to someone who can open it and does not run it. */
export interface OpenedApp {
  id: string;
  name: string;
  /** Its own address, which the page shows under the bar; null while member apps are off. */
  address: string | null;
  isPrivate: boolean;
  /** Whether a version is live. An offline app shows nobody anything. */
  live: boolean;
}

/**
 * One app for someone who can open it but does not run it: the same page and the same bar, with
 * none of what only its owners and editors may do. Null for an app they cannot open, a skill, and
 * an app they run (which workspaceApp answers).
 */
export function openedApp(view: View, id: string): OpenedApp | null {
  const app = view.apps.find(
    (item) =>
      item.id === id &&
      item.member &&
      !item.member.manage &&
      item.member.kind !== "skill" &&
      item.canOpen,
  );
  return app
    ? {
        id: app.id,
        name: app.member!.name,
        address: memberAppUrl(app.id, view.appHost),
        isPrivate: app.visibility === "private",
        live: app.member!.live,
      }
    : null;
}

const AUDIENCE_SAID: Record<AppBrief["audience"], string> = {
  me: "just me",
  team: "my project team",
  everyone: "every member of Slice, which needs a Slice admin's OK",
};

/**
 * The message that hands an app to a member's AI: one line naming the app that already exists
 * and the builder's guide, which holds everything else (how to work with the member, that the app
 * is not to be created again, that a preview comes first). What the member said about the app
 * when they started it, if anything, follows as plain facts.
 */
export function briefFor(
  app: Pick<BuildApp, "id" | "name" | "purpose" | "brief">,
  options: { saves: boolean },
): string {
  const told: string[] = [];
  if (!isUntitled(app.name))
    told.push(`Name: ${app.name}`, `What it should help with: ${app.purpose}`);
  if (app.brief) {
    told.push(`Who it is for: ${AUDIENCE_SAID[app.brief.audience]}`);
    told.push(
      !app.brief.saves
        ? "Saved data: it does not need to remember anything between visits."
        : options.saves
          ? "Saved data: it needs to remember what people enter, or show people each other's entries."
          : "Saved data: I would like it to remember what people enter, or show people each other's entries. Slice apps cannot do that yet, so tell me what can work without it before you build.",
    );
  }
  const ask = `Build my Slice app. App ID: ${app.id}. Read slice_app_guide first and follow it.`;
  return told.length > 0 ? `${ask}\n\n${told.join("\n")}` : ask;
}

/**
 * The one message a person gives their AI about one app, shown on an app nobody has built yet and
 * in every app's Details. What it asks for follows what the person may do: build an app that is
 * still empty, change one they own or edit, or use one they can only open.
 */
export function messageFor(view: View, told: AppView, app: { id: string; name: string }): string {
  // A skill (docs/skills.md) is built and changed by its owners' and editors' AI, and used by
  // everyone else's once they have added it.
  if (told.member?.kind === "skill") {
    if (!told.canEdit) return useMessage(app);
    return told.member.manage?.latest === 0 ? skillBrief(app) : skillChangeRequest(app);
  }
  const made = told.member?.manage ? workspaceApp(view, told.id) : null;
  if (made)
    return made.shown === null
      ? briefFor(made, { saves: view.making?.saves ?? false })
      : changeRequestFor(made);
  return `Help me use the Slice app "${app.name}" (app ID: ${app.id}). If you have no Slice tools for it, tell me.

What I want to do:
`;
}
