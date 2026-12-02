// Who can open an app, who can change it and who owns it. Pure rules over membership state, so
// pages, app APIs, AI tools and the membership screens all get the same answer.
import type { AppDescriptor } from "../platform/contracts";
import type { AppRole, AppSettings, Member, State } from "./contracts";

/** An app's saved settings, or private with nobody added when none were ever saved. */
export function settingsFor(state: State, appId: string): AppSettings & { editors: string[] } {
  const saved = state.apps.find((item) => item.id === appId);
  return {
    id: appId,
    visibility: saved?.visibility ?? "private",
    managers: saved?.managers ?? [],
    // Settings saved before editors existed have none.
    editors: saved?.editors ?? [],
    people: saved?.people ?? [],
  };
}

/**
 * What this member is named as on the app, or null when they are not named or not active. Someone
 * listed more than once, which settings saved before editors existed allowed, has the highest of
 * their roles.
 */
export function roleOn(state: State, member: Member, appId: string): AppRole | null {
  if (member.status !== "active") return null;
  const settings = settingsFor(state, appId);
  if (settings.managers.includes(member.id)) return "owner";
  if (settings.editors.includes(member.id)) return "editor";
  return settings.people.some((person) => person.memberId === member.id) ? "viewer" : null;
}

/**
 * Whether this member may do what an owner of the app does: share it, take it offline, delete
 * it. Slice's admins may on every app; otherwise only the owners listed on it. Never while not
 * active.
 */
export function managesApp(state: State, member: Member, appId: string): boolean {
  if (member.status !== "active") return false;
  return member.owner || roleOn(state, member, appId) === "owner";
}

/**
 * Whether this member may do what an editor of the app does: see its preview and its code,
 * publish versions and choose which one is live. Its editors, and anyone who manages it.
 */
export function editsApp(state: State, member: Member, appId: string): boolean {
  return managesApp(state, member, appId) || roleOn(state, member, appId) === "editor";
}

/**
 * What someone who works on an app is on it, as they and their AI are told: an owner or an
 * editor when they were named as one, and otherwise a Slice admin, who can do what an owner does
 * on every app without any of them being theirs. Only for someone `editsApp` is true of.
 */
export function workingRole(state: State, member: Member, appId: string) {
  const role = roleOn(state, member, appId);
  return role === "owner" || role === "editor" ? role : ("admin" as const);
}

/** The permissions of one app this member holds, as full IDs such as "app.example.open". */
export function appPermissions(state: State, member: Member, app: AppDescriptor): string[] {
  if (member.status !== "active") return [];
  const full = (action: string) => `app.${app.id}.${action}`;
  // Someone who can change an app's code could give themselves any of its powers, so an editor
  // holds them all, as an owner does.
  if (editsApp(state, member, app.id))
    return [full("open"), ...app.permissions.map((permission) => full(permission.id))];
  const settings = settingsFor(state, app.id);
  const listed = settings.people.find((person) => person.memberId === member.id);
  if (settings.visibility !== "public" && !listed) return [];
  // A listed power the app no longer declares grants nothing.
  return [
    full("open"),
    ...app.permissions
      .filter((permission) => permission.withAccess || listed?.powers.includes(permission.id))
      .map((permission) => full(permission.id)),
  ];
}
