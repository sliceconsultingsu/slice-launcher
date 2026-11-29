// What an app's workspace (docs/member-apps.md) says about the app, kept apart from React so it
// can be tested directly: where the app stands, and the message that hands it to its maker's AI.
// What anyone may do is decided by the server; this only words it.
import type { AppBrief, AppView, View } from "../membership/contracts";
import { memberAppUrl } from "../lib/member-app-model";
import type { NeedsProfile } from "../membership/membership-client";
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
  const app = view.apps.find((item) => item.id === id && item.member?.manage);
  return app ? buildApp(view, app) : null;
}

const AUDIENCE_SAID: Record<AppBrief["audience"], string> = {
  me: "just me",
  team: "my project team",
  everyone: "every member of Slice, which needs a Slice admin's OK",
};

/**
 * The message that hands an app to a member's AI. It names the app that already exists, so the
 * AI publishes to it instead of creating another, and it asks for a preview first. An app that
 * was started with the plus button has nothing to say about itself yet, so the AI asks.
 */
export function briefFor(
  app: Pick<BuildApp, "id" | "name" | "purpose" | "brief">,
  options: { saves: boolean },
): string {
  const untitled = isUntitled(app.name);
  const told = [`App ID: ${app.id}`];
  if (!untitled) told.push(`Name: ${app.name}`, `What it should help with: ${app.purpose}`);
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
  return `Help me build an app for Slice Consulting. I have already started it on Slice, so it exists there${untitled ? `, empty, as "${app.name}"` : " as a draft"}.

${told.join("\n")}

Call the slice_app_guide tool first and follow it. Do not call slice_app_create: the app exists, so publish to the app ID above.

Before you build anything, ask me what I need, one question at a time${untitled ? ": what the app should help with, who will use it and what to call it" : ""}. Tell me plainly if my idea needs something a Slice app cannot do. Start with the smallest thing that would help. Publish it as a preview first (slice_app_publish with "preview": true)${untitled ? ", under the name we agree" : ""}, then tell me to open the app on Slice, where the preview appears and I can try it and make it live.`;
}

/**
 * The one message a person gives their AI about one app, shown on an app nobody has built yet and
 * in every app's Details. What it asks for follows what the person may do: build an app that is
 * still empty, change one they own or edit, or use one they can only open.
 */
export function messageFor(view: View, told: AppView, app: { id: string; name: string }): string {
  const made = told.member?.manage ? workspaceApp(view, told.id) : null;
  if (made)
    return made.shown === null
      ? briefFor(made, { saves: view.making?.saves ?? false })
      : changeRequestFor(made);
  return `Help me use the Slice app "${app.name}" (app ID: ${app.id}) through my Slice connection.

You have the access I have and no more. Check which Slice tools you have for this app. If there are none, tell me so: I can still open the app myself.

What I want to do:
`;
}
