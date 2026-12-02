// Member apps beside the built-in catalog. Both kinds are described the same way, so who can
// open an app, who edits it and who owns it are worked out by the same rules (membership/app-access.ts).
import { apps } from "../lib/apps";
import type { MemberApp, State } from "../membership/contracts";
import type { AppDescriptor } from "../platform/contracts";

/** A member app as the permission rules see it. Its extra powers are its only permissions. */
export function memberAppDescriptor(app: MemberApp): AppDescriptor {
  return {
    id: app.id,
    name: app.name,
    description: app.description,
    permissions: app.powers.map(({ id, label }) => ({ id, label })),
  };
}

/**
 * Everything members have made that exists: apps and skills, created and not deleted. Who can
 * open, edit and own each is worked out the same way for both, so the permission rules use this.
 */
export const memberApps = (state: State) => state.memberApps.filter((app) => !app.deletedAt);
/** Whether this is a skill (docs/skills.md): files for an AI to read, with no address. */
export const isSkill = (app: MemberApp) => app.kind === "skill";
/** The apps members have made, without the skills: what has an address and can be opened as an app. */
export const appsOnly = (state: State) => memberApps(state).filter((app) => !isSkill(app));
/** The skills members have made. */
export const memberSkills = (state: State) => memberApps(state).filter(isSkill);

/**
 * The version of an app this person is shown. Its owners and editors get its preview when there
 * is one; everyone else gets what is live. Null: nothing for them to open.
 */
export function shownVersion(app: MemberApp, runs: boolean): number | null {
  const preview = app.preview ?? null;
  return runs && preview !== null ? preview : app.live;
}

/**
 * Whether the tools the live version offers reach the people the app is shared with. They do
 * as soon as they are live. A Slice admin once had to agree to them first; nobody does now, so
 * this is true for every app that offers tools.
 */
export function toolsApproved(app: MemberApp): boolean {
  return Boolean(app.tools);
}

/** Every app there is: the built-in ones, then member apps. */
export function catalogFor(state: State): AppDescriptor[] {
  return [...apps, ...memberApps(state).map(memberAppDescriptor)];
}
