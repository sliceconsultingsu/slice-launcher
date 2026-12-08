// The app page's logic, kept apart from React so it can be tested directly: how an owner's
// edits build the settings to save, who they can see and pick, and what the page shows.
import type { AppRole, AppSettings, AppView, Command, View } from "../membership/contracts";
import type { NeedsProfile } from "../membership/membership-client";
import { knownUseCases, MOST_USE_CASES, type UseCaseId } from "../membership/use-cases";
import type { LauncherApp } from "./apps";

/** The settings as the form edits them: every list present. */
export type Draft = AppSettings & { editors: string[] };

/** One named person on the app, with their role and, for a viewer, their extra powers. */
export type Named = { memberId: string; role: AppRole; powers: string[] };

/** What each role is called, in the order they are offered: each includes the ones before. */
export const ROLES: readonly { id: AppRole; label: string }[] = [
  { id: "viewer", label: "Viewer" },
  { id: "editor", label: "Editor" },
  { id: "owner", label: "Owner" },
];

/** Everyone named on the app, each once. Sorted by the caller, so a row keeps its place. */
export function named(draft: Draft): Named[] {
  return [
    ...draft.managers.map((memberId) => ({ memberId, role: "owner" as const, powers: [] })),
    ...draft.editors.map((memberId) => ({ memberId, role: "editor" as const, powers: [] })),
    ...draft.people.map((person) => ({ ...person, role: "viewer" as const })),
  ];
}

const without = (draft: Draft, memberId: string): Draft => ({
  ...draft,
  managers: draft.managers.filter((id) => id !== memberId),
  editors: draft.editors.filter((id) => id !== memberId),
  people: draft.people.filter((person) => person.memberId !== memberId),
});

/** Adds someone as a viewer; their role is changed from their row. */
export function addPerson(draft: Draft, memberId: string): Draft {
  if (named(draft).some((person) => person.memberId === memberId)) return draft;
  return { ...draft, people: [...draft.people, { memberId, powers: [] }] };
}
export function removePerson(draft: Draft, memberId: string): Draft {
  return without(draft, memberId);
}
/**
 * Gives someone already named a different role. An owner or editor holds every power, so the
 * extra powers a viewer was given are not kept when they stop being a viewer.
 */
export function setRole(draft: Draft, memberId: string, role: AppRole): Draft {
  const person = named(draft).find((item) => item.memberId === memberId);
  if (!person || person.role === role) return draft;
  const rest = without(draft, memberId);
  if (role === "owner") return { ...rest, managers: [...rest.managers, memberId] };
  if (role === "editor") return { ...rest, editors: [...rest.editors, memberId] };
  return { ...rest, people: [...rest.people, { memberId, powers: [] }] };
}
export function setPower(draft: Draft, memberId: string, power: string, on: boolean): Draft {
  return {
    ...draft,
    people: draft.people.map((person) =>
      person.memberId !== memberId
        ? person
        : {
            ...person,
            powers: on
              ? [...new Set([...person.powers, power])]
              : person.powers.filter((item) => item !== power),
          },
    ),
  };
}

/**
 * Tags the app with a use case, or takes the tag off. An app can have only so many
 * (MOST_USE_CASES): past that, adding another changes nothing.
 */
export function setUse(draft: Draft, id: UseCaseId, on: boolean): Draft {
  const chosen = draft.uses ?? [];
  if (!on) return { ...draft, uses: chosen.filter((item) => item !== id) };
  if (chosen.includes(id) || chosen.length >= MOST_USE_CASES) return draft;
  return { ...draft, uses: knownUseCases([...chosen, id]) };
}

/**
 * The whole settings as one save; the server tidies and checks them. A skill's save always says
 * which folder it is in, none included, so taking it out of its folder is saved too.
 */
export function toCommand(draft: Draft, skill = false): Command {
  const { folder, ...rest } = draft;
  return { type: "app.update", ...rest, ...(skill ? { folder: folder ?? null } : {}) };
}

/** Opening a private app to everyone is the one change that asks first. */
export function needsPublicConfirmation(saved: AppSettings, draft: AppSettings): boolean {
  return saved.visibility === "private" && draft.visibility === "public";
}
/** Whether to ask first. A save that only asks a Slice admin opens nothing, so it does not. */
export function confirmsPublic(
  saved: AppSettings,
  draft: AppSettings,
  rule: "free" | "ask" | "approve",
): boolean {
  return rule !== "ask" && needsPublicConfirmation(saved, draft);
}
export function publicConfirmation(
  appName: string,
  counts: { active: number; invited: number } | null,
): string {
  // An app's owner who is not shown how many members there are is told it plainly.
  if (!counts) return `This opens ${appName} to every active member of Slice.`;
  const active = counts.active === 1 ? "1 active member" : `all ${counts.active} active members`;
  const invited =
    counts.invited === 0
      ? ""
      : `, and to ${counts.invited} invited ${counts.invited === 1 ? "person" : "people"} as they sign in`;
  return `This opens ${appName} to ${active}${invited}.`;
}

/** A name from the member list this person can already see; never an ID or an address. */
export function displayName(view: View, memberId: string): string {
  const member = view.members.find((item) => item.id === memberId);
  return member ? member.name || "Member" : "Invited member";
}

/** Members who can still be added. An address is shown only if this person could already see it. */
export function candidates(view: View, taken: readonly string[]): { id: string; label: string }[] {
  return view.members
    .filter((member) => !taken.includes(member.id))
    .map((member) => ({
      id: member.id,
      label: `${member.name || "Member"}${"email" in member ? ` (${member.email})` : ""}`,
    }));
}

/** The powers an owner gives to named viewers; what comes with access is not a choice. */
export function extraPowers(app: LauncherApp): { id: string; label: string }[] {
  return app.permissions
    .filter((permission) => !permission.withAccess)
    .map(({ id, label }) => ({ id, label }));
}

/**
 * The settings an owner starts editing from. A power the app no longer declares is dropped here,
 * because the server refuses a save that names one and the form has no box to untick. Someone
 * listed more than once, which settings saved before editors existed allowed, is kept once, with
 * the highest of their roles, which is the role the server already gives them.
 */
export function startingDraft(
  settings: AppSettings,
  app: LauncherApp,
  /** A request to make a member app Public is waiting: start on Public, so a save asks again. */
  publicRequested = false,
): Draft {
  const declared = extraPowers(app).map((power) => power.id);
  const managers = [...new Set(settings.managers)];
  const editors = [...new Set(settings.editors ?? [])].filter((id) => !managers.includes(id));
  return {
    ...settings,
    visibility: publicRequested ? "public" : settings.visibility,
    managers,
    editors,
    people: settings.people
      .filter((person) => !managers.includes(person.memberId) && !editors.includes(person.memberId))
      .map((person) => ({
        ...person,
        powers: person.powers.filter((power) => declared.includes(power)),
      })),
  };
}

/** One sentence on what this person is on an app, for its Details. */
export function yourAccess(app: AppView): string {
  if (app.role === "owner") return "You are an owner.";
  if (app.role === "editor") return "You are an editor.";
  // A Slice admin manages every app, named on it or not.
  if (app.canManage) return "You manage it as a Slice admin.";
  if (app.role === "viewer") return "You are a viewer.";
  return app.canOpen ? "Open to every member." : "";
}

export type AboutState =
  /** No member profile yet, or membership is not active. */
  | { kind: "inactive" }
  /** An active member who is not on this app. */
  | { kind: "private"; managers: string[] }
  | { kind: "open"; app: AppView };

export function aboutState(view: View | NeedsProfile, appId: string): AboutState {
  if ("needsEnrollment" in view || view.me.status !== "active") return { kind: "inactive" };
  const app = view.apps.find((item) => item.id === appId);
  if (!app || !(app.canOpen || app.canEdit))
    return { kind: "private", managers: app?.managers ?? [] };
  return { kind: "open", app };
}
