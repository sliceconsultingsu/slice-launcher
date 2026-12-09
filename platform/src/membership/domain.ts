import { apps } from "../lib/apps";
import {
  appsOnly,
  catalogFor,
  isSkill,
  memberApps,
  memberSkills,
  toolsApproved,
} from "../member-apps/registry";
import { SKILL_LIMIT } from "../skills/rules";
import { APP_LIMIT, appIdProblem } from "../member-apps/rules";
import type { AppDescriptor } from "../platform/contracts";
import { appPermissions, editsApp, managesApp, roleOn, settingsFor } from "./app-access";
import {
  commandSchema,
  emailSchema,
  MembershipError,
  OFFICE_POSITIONS,
  organizationPermissions,
  POSITIONS,
  PROJECT_ROLES,
} from "./contracts";
import { photoPath, storedPhoto } from "./photo";
import { detailsAfter, listedDetails, sharedDetails } from "./profile-facts";
import { assignedRole, semesterOf, semesterOrder, sortPositions } from "./semester";
import { SLICE_FOLDER } from "./skill-folders";
import type {
  AppOwner,
  AppSettings,
  AppView,
  Audit,
  FirmView,
  Identity,
  Member,
  MemberApp,
  MemberRecord,
  Meta,
  Mutation,
  OrganizationView,
  PersonAbout,
  Project,
  SignedInIdentity,
  State,
  View,
} from "./contracts";
export { MembershipError } from "./contracts";

function fail(status: number, message: string): never {
  throw new MembershipError(status, message);
}
export function emptyState(ownerEmail: string | null): State {
  return {
    revision: 0,
    ownerEmail,
    ownerClaimed: false,
    members: [],
    levels: [{ id: "member", name: "Member", permissions: ["members.read"] }],
    apps: [],
    memberApps: [],
    projects: [],
  };
}
/**
 * Everything this member may do. Organization permissions come from their level and individual
 * grants; app permissions come only from each app's own settings. Pages, app APIs and AI tools
 * all ask here, so this is the one place the rules live.
 */
export function effectivePermissions(
  state: State,
  member: Member,
  catalog: readonly AppDescriptor[] = catalogFor(state),
): string[] {
  if (member.status !== "active") return [];
  const organization = organizationPermissions.map((p) => p.id);
  const base = state.levels.find((level) => level.id === member.levelId)?.permissions ?? [];
  const held = member.owner
    ? organization
    : [...new Set([...base, ...member.allow])].filter(
        (p) => organization.includes(p) && !member.deny.includes(p),
      );
  return [...held, ...catalog.flatMap((app) => appPermissions(state, member, app))].sort();
}
/** Where a person's picture is, for wherever their name is told. Nothing for someone without one. */
function pictured(member: Pick<Member, "photo"> | undefined): { photo?: string } {
  const key = storedPhoto(member?.photo);
  return key ? { photo: photoPath(key) } : {};
}
function subjectMember(state: State, subject: string): Member {
  return state.members.find((m) => m.subject === subject) ?? fail(403, "Membership not found.");
}
function finish(
  state: State,
  meta: Meta,
  actorId: string,
  action: string,
  targetId: string,
  before: unknown,
  after: unknown,
): Mutation {
  state.revision += 1;
  return { state, audit: { id: meta.id, at: meta.now, actorId, action, targetId, before, after } };
}
export function enroll(
  original: State,
  identity: SignedInIdentity,
  meta: Meta,
  /** The stored copy of the picture on the Google account they signed in with, if there is one. */
  photo: string | null = null,
): Mutation | { state: State; audit: null } {
  const state = structuredClone(original);
  const parsed = emailSchema.safeParse(identity.email);
  if (!parsed.success || !identity.subject) fail(401, "Verified identity is required.");
  const email = parsed.data;
  const bound = state.members.find((m) => m.subject === identity.subject);
  if (bound) {
    if (bound.email !== email) fail(403, "Your sign-in email changed. Contact an administrator.");
    return { state: original, audit: null };
  }
  // Checked here, where the claim happens, not only at sign-in: an invitation or owner email can
  // be set up after this person signed in.
  if (!identity.emailManaged && claimsByEmail(state, identity))
    fail(
      403,
      "This Google account can't claim the invitation for this email. Sign in with the invited Google account, or ask an administrator.",
    );
  const invited = state.members.find((m) => m.email === email);
  if (invited?.subject)
    fail(403, "This email is already linked to a different identity. Contact an administrator.");
  const before = invited ? structuredClone(invited) : null;
  const member: Member = invited ?? {
    id: meta.id,
    subject: null,
    email,
    name: "",
    title: "",
    status: "pending",
    levelId: null,
    allow: [],
    deny: [],
    owner: false,
    joinedAt: meta.now,
  };
  member.subject = identity.subject;
  if (photo) member.photo = photo;
  if (member.status === "invited") member.status = "active";
  // Owner email is configured by an operator and consumed once, never derived from first visit.
  if (!state.ownerClaimed && state.ownerEmail && email === state.ownerEmail.toLowerCase()) {
    member.owner = true;
    member.status = "active";
    member.levelId = "member";
    state.ownerClaimed = true;
  }
  if (!invited) state.members.push(member);
  return finish(state, meta, member.id, "member.signin", member.id, before, member);
}
/**
 * Whether signing in as this identity would claim something by email alone: another member's
 * record (an invitation, or an existing member being moved off Cloudflare Access) or the
 * unclaimed owner seat. Callers allow that only when Google manages the address.
 */
export function claimsByEmail(state: State, identity: Identity): boolean {
  const email = identity.email.toLowerCase();
  if (!state.ownerClaimed && state.ownerEmail?.toLowerCase() === email) return true;
  return state.members.some(
    (m) => m.email.toLowerCase() === email && m.subject !== identity.subject,
  );
}
/**
 * Whether sign-in may still give this member the picture on their Google account: they have no
 * picture and have never chosen one or taken one off. After that their picture is theirs.
 */
export const photoUndecided = (member: Pick<Member, "photo">) =>
  member.photo !== null && !storedPhoto(member.photo);
/**
 * Gives a member the stored copy of their Google account's picture, the first time only. Returns
 * null when nobody holds this identity yet, or when they already have a picture or have decided
 * to have none, so a later sign-in changes nothing.
 */
export function setPhoto(
  original: State,
  subject: string,
  photo: string,
  meta: Meta,
): Mutation | null {
  const index = original.members.findIndex((m) => m.subject === subject);
  if (index < 0 || !photoUndecided(original.members[index])) return null;
  const state = structuredClone(original);
  const member = state.members[index];
  member.photo = photo;
  return finish(state, meta, member.id, "member.photo", member.id, { photo: null }, { photo });
}
/**
 * A person's own choice of picture: a stored one, or null for none. It is theirs to change
 * whatever their status, except while suspended, as their profile is.
 */
export function choosePhoto(
  original: State,
  subject: string,
  photo: string | null,
  meta: Meta,
): Mutation {
  const state = structuredClone(original);
  const member = subjectMember(state, subject);
  if (member.status === "suspended") fail(403, "Your membership is suspended.");
  const before = { photo: storedPhoto(member.photo) };
  member.photo = photo;
  return finish(state, meta, member.id, "profile.photo", member.id, before, { photo });
}
/**
 * Moves a member from their old Cloudflare Access identity to their Google identity on first
 * Google sign-in. Only a member whose subject still carries the legacy Access issuer is moved, and
 * only to a Google identity nobody else holds, so an account already on Google is never re-linked
 * by email. Returns null when there is nothing to migrate.
 */
export function migrateLegacyIdentity(
  original: State,
  identity: Identity,
  legacyIssuer: string,
  meta: Meta,
): Mutation | null {
  if (!legacyIssuer || original.members.some((m) => m.subject === identity.subject)) return null;
  const email = identity.email.toLowerCase();
  const prefix = `${legacyIssuer}|`;
  const index = original.members.findIndex(
    (m) => m.email.toLowerCase() === email && m.subject?.startsWith(prefix),
  );
  if (index < 0) return null;
  const state = structuredClone(original);
  const member = state.members[index];
  const before = { subject: member.subject };
  member.subject = identity.subject;
  return finish(state, meta, member.id, "member.identity_migrated", member.id, before, {
    subject: member.subject,
  });
}
export function applyCommand(
  original: State,
  subject: string,
  input: unknown,
  meta: Meta,
): Mutation {
  const parsed = commandSchema.safeParse(input);
  if (!parsed.success) fail(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const command = parsed.data;
  const state = structuredClone(original);
  // Making an app Public once needed a Slice admin's OK, and an owner who asked waited for it.
  // It no longer does: an app still waiting is Public from the next change anyone saves.
  for (const waiting of state.memberApps) {
    if (!waiting.publicRequestedBy || waiting.deletedAt) continue;
    waiting.publicRequestedBy = null;
    waiting.publicApproved = true;
    state.apps = state.apps.map((settings) =>
      settings.id === waiting.id ? { ...settings, visibility: "public" as const } : settings,
    );
  }
  const actor = subjectMember(state, subject);
  const access = effectivePermissions(state, actor);
  const requirePermission = (p: string) => {
    if (!access.includes(p)) fail(403, "You do not have permission for this action.");
  };
  // Compares organization permissions only. App access never outranks a membership administrator,
  // or they could not suspend someone merely because that person runs an app they are not in.
  const canDelegate = (permissions: string[]) => {
    if (
      !actor.owner &&
      permissions.some(
        (p) => organizationPermissions.some((item) => item.id === p) && !access.includes(p),
      )
    )
      fail(403, "You cannot assign permissions beyond your own access.");
  };
  const levelById = (id: string) =>
    state.levels.find((level) => level.id === id) ?? fail(400, "Access level does not exist.");
  if (command.type === "profile.update") {
    if (actor.status === "suspended") fail(403, "Your membership is suspended.");
    const before = structuredClone(actor);
    actor.name = command.name;
    actor.title = command.title;
    if (command.details) {
      // Nothing said is not kept as a record of blanks.
      const details = detailsAfter(actor.details, command.details);
      if (details) actor.details = details;
      else delete actor.details;
    }
    return finish(state, meta, actor.id, command.type, actor.id, before, actor);
  }
  if (command.type === "level.save") {
    requirePermission("levels.manage");
    canDelegate(command.permissions);
    const existing = command.id ? levelById(command.id) : undefined;
    if (
      state.levels.some(
        (l) => l.name.toLowerCase() === command.name.toLowerCase() && l.id !== command.id,
      )
    )
      fail(409, "An access level with this name already exists.");
    if (existing) {
      if (!actor.owner && actor.levelId === existing.id)
        fail(403, "You cannot edit your own access level.");
      canDelegate(existing.permissions);
      for (const member of state.members.filter((m) => m.levelId === existing.id)) {
        if (member.owner && !actor.owner)
          fail(403, "Only a Slice admin can change a Slice admin's access level.");
        canDelegate(effectivePermissions(state, { ...member, status: "active" }));
      }
    }
    const before = existing ? structuredClone(existing) : null;
    const level = {
      id: existing?.id ?? meta.id,
      name: command.name,
      permissions: command.permissions,
    };
    if (existing) state.levels = state.levels.map((l) => (l.id === level.id ? level : l));
    else state.levels.push(level);
    return finish(state, meta, actor.id, command.type, level.id, before, level);
  }
  if (command.type === "app.update") {
    const app =
      catalogFor(state).find((item) => item.id === command.id) ??
      fail(400, "Application does not exist.");
    if (!managesApp(state, actor, app.id))
      fail(403, "Only an owner of this app can change its settings.");
    const known = (memberId: string) =>
      state.members.some((m) => m.id === memberId) || fail(400, "Member does not exist.");
    const made = state.memberApps.find((item) => item.id === app.id);
    const saved = state.apps.find((item) => item.id === app.id);
    // A page loaded before editors existed sends none; the app keeps the ones it has.
    const editors = command.editors ?? saved?.editors ?? [];
    // An editor changes an app's code, and only an app a member made has code to change here.
    if (editors.length && !made) fail(400, "Only an app a member made can have editors.");
    command.managers.forEach(known);
    editors.forEach(known);
    const extra = app.permissions.filter((p) => !p.withAccess).map((p) => p.id);
    for (const person of command.people) {
      known(person.memberId);
      if (person.powers.some((power) => !extra.includes(power)))
        fail(400, "This app has no such extra power.");
    }
    if (new Set(command.people.map((p) => p.memberId)).size !== command.people.length)
      fail(400, "A person is listed twice.");
    const before = structuredClone(saved ?? null);
    // Who sees a member app is its owners' decision, every member included: saving it as Public
    // takes effect at once. No Slice admin has to agree first. `publicApproved` records that it
    // has been Public at some point; nothing waits on it.
    const visibility = command.visibility;
    if (made) {
      if (command.visibility === "public") made.publicApproved = true;
      made.publicRequestedBy = null;
    }
    // What the app is for. A save that says nothing about it keeps what was chosen before.
    const uses = command.uses ?? saved?.uses ?? [];
    // Where a skill is filed. Null takes it out; a save that says nothing keeps the one it has.
    const folder = command.folder === undefined ? saved?.folder : (command.folder ?? undefined);
    if (folder && made?.kind !== "skill") fail(400, "Only a skill can be put in a folder.");
    // The Slice folder says "this is how Slice does it", so only a Slice admin files a skill
    // there or takes one out. Saving a skill's other settings leaves it where it is.
    if ((folder === SLICE_FOLDER) !== (saved?.folder === SLICE_FOLDER) && !actor.owner)
      fail(403, "Only a Slice admin can put a skill in the Slice folder or take one out of it.");
    // A person has one role on an app: the highest they were named with.
    const higher = new Set(command.managers);
    const settings: AppSettings = {
      id: app.id,
      visibility,
      managers: command.managers,
      editors: editors.filter((memberId) => !higher.has(memberId)),
      people: command.people
        .filter((person) => !higher.has(person.memberId) && !editors.includes(person.memberId))
        .sort((a, b) => a.memberId.localeCompare(b.memberId)),
      ...(uses.length ? { uses } : {}),
      ...(folder ? { folder } : {}),
    };
    state.apps = [...state.apps.filter((item) => item.id !== app.id), settings];
    return finish(
      state,
      meta,
      actor.id,
      command.type,
      app.id,
      before,
      made
        ? {
            ...settings,
            publicApproved: made.publicApproved,
            publicRequested: made.publicRequestedBy !== null,
          }
        : settings,
    );
  }
  if (command.type === "memberapp.create") {
    if (actor.status !== "active") fail(403, "An active Slice membership is required.");
    const invalid = appIdProblem(command.id, []);
    if (invalid) fail(400, invalid);
    const taken = appIdProblem(command.id, [
      ...apps.map((item) => item.id),
      ...state.memberApps.map((item) => item.id),
    ]);
    if (taken) fail(409, taken);
    // Apps and skills are counted apart: five of each.
    const skill = command.kind === "skill";
    if (command.folder && !skill) fail(400, "Only a skill can be put in a folder.");
    if (command.folder === SLICE_FOLDER && !actor.owner)
      fail(403, "Only a Slice admin can put a skill in the Slice folder.");
    const most = skill ? SKILL_LIMIT : APP_LIMIT;
    if (
      !actor.owner &&
      state.memberApps.filter(
        (item) => item.createdBy === actor.id && !item.deletedAt && isSkill(item) === skill,
      ).length >= most
    )
      fail(
        403,
        `You already have ${most} ${skill ? "skills" : "apps"}. Delete one first, or ask a Slice admin.`,
      );
    const created: MemberApp = {
      id: command.id,
      ...(skill ? { kind: "skill" as const } : {}),
      name: command.name,
      description: command.description,
      powers: [],
      createdBy: actor.id,
      createdAt: meta.now,
      live: null,
      latest: 0,
      publicApproved: false,
      publicRequestedBy: null,
      deletedAt: null,
      database: null,
      preview: null,
      ...(command.brief ? { brief: command.brief } : {}),
    };
    state.memberApps.push(created);
    // Private, owned by the person who created it.
    state.apps.push({
      id: created.id,
      visibility: "private",
      managers: [actor.id],
      editors: [],
      people: [],
      ...(command.folder ? { folder: command.folder } : {}),
    });
    return finish(state, meta, actor.id, command.type, created.id, null, created);
  }
  if (command.type === "skill.add") {
    // A skill is words another member wrote for an AI to follow, so it reaches a person's AI only
    // when that person chooses it. Someone who cannot open it is told what they would be told
    // about a skill that does not exist.
    const skill = state.memberApps.find(
      (item) => item.id === command.id && !item.deletedAt && isSkill(item),
    );
    if (!skill || !access.includes(`app.${command.id}.open`))
      fail(404, "There is no skill with that ID.");
    if (command.add && skill.live === null && !editsApp(state, actor, skill.id))
      fail(409, "This skill is offline, so there is nothing for your AI to read yet.");
    const before = [...(actor.skills ?? [])];
    const after = command.add
      ? [...new Set([...before, skill.id])].sort()
      : before.filter((item) => item !== skill.id);
    actor.skills = after;
    return finish(state, meta, actor.id, command.type, skill.id, before, after);
  }
  if (
    command.type === "memberapp.publish" ||
    command.type === "memberapp.live" ||
    command.type === "memberapp.preview" ||
    command.type === "memberapp.delete" ||
    command.type === "memberapp.tools" ||
    command.type === "memberapp.history" ||
    command.type === "memberapp.model" ||
    command.type === "memberapp.open" ||
    command.type === "memberapp.files"
  ) {
    const made =
      state.memberApps.find((item) => item.id === command.id && !item.deletedAt) ??
      fail(404, "There is no app with that ID.");
    if (!editsApp(state, actor, made.id))
      fail(403, "Only this app's owners and editors can change it.");
    // An editor decides which version is live. Whether the app is open to people at all, and
    // whether it exists, is its owners' decision: only they put it live when nothing is, take it
    // offline, or delete it.
    const owns = managesApp(state, actor, made.id);
    const before = structuredClone(made);
    if (command.type === "memberapp.publish") {
      if (!owns && !command.preview && made.live === null)
        fail(
          403,
          "Nothing is live, and only an owner of this app can put it live. Publish this as a preview, then ask an owner to make it live.",
        );
      // Once an app has a database it keeps it, whatever later versions contain.
      if (command.database) made.database = command.database;
      made.latest += 1;
      if (command.preview) {
        // Only the app's owners and editors are shown it. The app is still described by what is
        // live, so its name and powers wait until the preview is made live.
        made.preview = made.latest;
        // An app's first version is the first time it is anything at all: until then it has only
        // the name it was started with, so that version names it even as a preview.
        if (made.latest === 1) {
          made.name = command.name;
          made.description = command.description;
          made.icon = command.icon ? { version: made.latest, kind: command.icon } : null;
        }
      } else {
        made.name = command.name;
        made.description = command.description;
        made.powers = command.powers;
        made.tools = command.tools;
        made.opens = command.opens;
        made.icon = command.icon ? { version: made.latest, kind: command.icon } : null;
        made.live = made.latest;
        made.preview = null;
        made.updatedAt = meta.now;
      }
    } else if (command.type === "memberapp.live") {
      if (!owns && command.version === null)
        fail(403, "Only an owner of this app can take it offline.");
      if (!owns && made.live === null)
        fail(403, "Nothing is live, and only an owner of this app can put it live.");
      if (command.version !== null && command.version > made.latest)
        fail(400, "That version was never published.");
      made.live = command.version;
      // Going offline changes nothing a person gets, so it is not an update.
      if (command.version !== null) made.updatedAt = meta.now;
      if (command.version !== null && command.version === made.preview) made.preview = null;
      if (command.version !== null && command.as) {
        made.name = command.as.name;
        made.description = command.as.description;
        made.powers = command.as.powers;
        made.tools = command.as.tools;
        made.opens = command.as.opens;
        made.icon = command.as.icon ? { version: command.version, kind: command.as.icon } : null;
      }
    } else if (command.type === "memberapp.preview") {
      if (command.version !== null && command.version > made.latest)
        fail(400, "That version was never published.");
      made.preview = command.version;
    } else if (command.type === "memberapp.tools") {
      // An app's tools reach the people it is shared with as soon as they are live: nobody has
      // to agree to them first (see toolsApproved). This records that a Slice admin read them,
      // which a page loaded before that change may still send. It decides nothing.
      if (!actor.owner) fail(403, "Only a Slice admin can record having read an app's tools.");
      if (command.approve === null) made.toolsApproved = null;
      else {
        if (made.live === null || !made.tools || made.tools.digest !== command.approve)
          fail(409, "This app's tools changed. Reload and read them again.");
        made.toolsApproved = { digest: command.approve, by: actor.id, at: meta.now };
      }
    } else if (command.type === "memberapp.history") {
      // What the history says about people beyond their place in Slice is told to Slice's
      // admins. An app's code is written by the people who run it, so whatever it is told they
      // could keep: a Slice admin decides, app by app, and nobody else can.
      if (!actor.owner) fail(403, "Only a Slice admin can say what an app is told about people.");
      if (made.kind === "skill") fail(400, "A skill runs nothing, so it is told nothing.");
      made.historyDetails =
        command.details === null ? null : { level: command.details, by: actor.id, at: meta.now };
    } else if (command.type === "memberapp.model") {
      // What an app's code sends to a model leaves Slice, and the people who run the app decide
      // what that is. A Slice admin says which apps may, and nobody else can.
      if (!actor.owner) fail(403, "Only a Slice admin can let an app ask an outside model.");
      if (made.kind === "skill") fail(400, "A skill runs nothing, so it asks nothing.");
      made.modelAccess = command.allow ? { by: actor.id, at: meta.now } : null;
    } else if (command.type === "memberapp.open") {
      // An open page is on Slice's address, in front of anyone, and is written by the people who
      // run the app with nobody reading it first. A Slice admin says which apps may have them.
      if (!actor.owner)
        fail(403, "Only a Slice admin can open an app's pages to people outside Slice.");
      if (made.kind === "skill") fail(400, "A skill has no pages to open.");
      made.openPages = command.allow ? { by: actor.id, at: meta.now } : null;
    } else if (command.type === "memberapp.files") {
      // An app that opens a file is handed a member's work, and its code is written by the people
      // who run it with nobody reading it first. A Slice admin says which apps the rest of Slice
      // is offered in Files, for the kinds of file they were shown, and nobody else can.
      if (!actor.owner) fail(403, "Only a Slice admin can say which apps open members' files.");
      if (made.kind === "skill") fail(400, "A skill runs nothing, so it opens nothing.");
      if (command.opens === null) made.filesAllowed = null;
      else {
        const opens = made.live === null ? [] : (made.opens ?? []);
        if (!opens.length) fail(409, "This app opens no files.");
        // The say is for the list the admin read. One that changed since is read again first.
        if (
          opens.length !== command.opens.length ||
          opens.some((e, at) => e !== command.opens![at])
        )
          fail(409, "This app's list of files changed. Reload and read it again.");
        made.filesAllowed = { opens: [...opens], by: actor.id, at: meta.now };
      }
    } else {
      if (!owns) fail(403, "Only an owner of this app can delete it.");
      made.deletedAt = meta.now;
      made.live = null;
      made.preview = null;
      made.publicRequestedBy = null;
      state.apps = state.apps.filter((item) => item.id !== made.id);
    }
    return finish(state, meta, actor.id, command.type, made.id, before, made);
  }
  if (command.type === "position.assign" || command.type === "position.remove") {
    requirePermission("projects.manage");
    const target =
      state.members.find((m) => m.id === command.memberId) ?? fail(404, "Member not found.");
    const before = structuredClone(target);
    const semesters = command.type === "position.assign" ? command.semesters : [command.semester];
    // One of each position a semester: assigning it again replaces its office.
    const kept = (target.positions ?? []).filter(
      (held) => held.position !== command.position || !semesters.includes(held.semester),
    );
    if (command.type === "position.remove" && kept.length === (target.positions ?? []).length)
      fail(404, "This person does not hold that position in that semester.");
    const office =
      command.type === "position.assign" && OFFICE_POSITIONS.includes(command.position)
        ? command.office
        : "";
    const positions = sortPositions([
      ...kept,
      ...(command.type === "position.assign"
        ? semesters.map((semester) => ({ semester, position: command.position, office }))
        : []),
    ]);
    if (positions.length > 60) fail(400, "This person already has many positions on record.");
    if (positions.length) target.positions = positions;
    else delete target.positions;
    return finish(state, meta, actor.id, command.type, target.id, before, target);
  }
  if (command.type === "project.save") {
    requirePermission("projects.manage");
    const existing = command.id
      ? (state.projects.find((item) => item.id === command.id) ?? fail(404, "Project not found."))
      : undefined;
    if (
      state.projects.some(
        (item) =>
          item.id !== existing?.id &&
          item.semester === command.semester &&
          item.client.toLowerCase() === command.client.toLowerCase(),
      )
    )
      fail(409, `${command.client} already has a project in ${command.semester}.`);
    for (const person of command.team)
      if (!state.members.some((m) => m.id === person.memberId)) fail(400, "Member does not exist.");
    if (new Set(command.team.map((person) => person.memberId)).size !== command.team.length)
      fail(400, "A person is listed twice.");
    if (!existing && state.projects.length >= 2000) fail(400, "There are too many projects.");
    const rank = (role: string) => PROJECT_ROLES.findIndex((item) => item.id === role);
    const project: Project = {
      id: existing?.id ?? meta.id,
      client: command.client,
      semester: command.semester,
      // Listed as a team is read: its managers first.
      team: [...command.team].sort(
        (a, b) => rank(a.role) - rank(b.role) || a.memberId.localeCompare(b.memberId),
      ),
    };
    state.projects = [...state.projects.filter((item) => item.id !== project.id), project];
    return finish(
      state,
      meta,
      actor.id,
      command.type,
      project.id,
      structuredClone(existing ?? null),
      project,
    );
  }
  if (command.type === "project.remove") {
    requirePermission("projects.manage");
    const project =
      state.projects.find((item) => item.id === command.id) ?? fail(404, "Project not found.");
    state.projects = state.projects.filter((item) => item.id !== project.id);
    return finish(state, meta, actor.id, command.type, project.id, project, null);
  }
  requirePermission("members.manage");
  if (command.type === "member.add") {
    if (state.members.some((m) => m.email === command.email))
      fail(409, "A member with this email already exists.");
    canDelegate(levelById(command.levelId).permissions);
    const member: Member = {
      id: meta.id,
      subject: null,
      email: command.email,
      name: command.name,
      title: "",
      status: "invited",
      levelId: command.levelId,
      allow: [],
      deny: [],
      owner: false,
      joinedAt: meta.now,
    };
    state.members.push(member);
    return finish(state, meta, actor.id, command.type, member.id, null, member);
  }
  const target = state.members.find((m) => m.id === command.id) ?? fail(404, "Member not found.");
  if (command.type === "member.remove") {
    // Nobody removes themselves, so the acting manager always remains and an owner who removes
    // another owner is still an active owner afterwards.
    if (target.id === actor.id) fail(400, "You cannot remove yourself.");
    if (target.owner && !actor.owner) fail(403, "Only a Slice admin can make this change.");
    canDelegate(effectivePermissions(state, { ...target, status: "active" }));
    state.members = state.members.filter((m) => m.id !== target.id);
    // A removed person owns nothing, edits nothing and is on no app.
    state.apps = state.apps.map((item) => ({
      ...item,
      managers: item.managers.filter((id) => id !== target.id),
      ...(item.editors ? { editors: item.editors.filter((id) => id !== target.id) } : {}),
      people: item.people.filter((p) => p.memberId !== target.id),
    }));
    state.projects = state.projects.map((item) =>
      item.team.some((person) => person.memberId === target.id)
        ? { ...item, team: item.team.filter((person) => person.memberId !== target.id) }
        : item,
    );
    // Their apps stay: an app belongs to Slice, and a Slice admin names a new owner.
    for (const made of state.memberApps)
      if (made.publicRequestedBy === target.id) made.publicRequestedBy = null;
    return finish(state, meta, actor.id, command.type, target.id, target, null);
  }
  if (!actor.owner && (target.id === actor.id || target.owner || command.owner))
    fail(403, "Only a Slice admin can make this change.");
  if (command.levelId) levelById(command.levelId);
  if ((command.status === "active" || command.status === "invited") && !command.levelId)
    fail(400, "Assign an access level before approving a member.");
  if (command.status === "active" && !target.subject)
    fail(400, "Use Invited until this person signs in.");
  if (command.status === "invited" && target.subject)
    fail(400, "This member has already signed in.");
  if (command.owner && command.status !== "active") fail(400, "A Slice admin must be active.");
  if (command.name !== undefined && command.name !== target.name && target.subject)
    fail(400, "This person has signed in, so their name is theirs to change.");
  const before = structuredClone(target);
  const next = {
    ...target,
    ...(command.name !== undefined ? { name: command.name } : {}),
    status: command.status,
    levelId: command.levelId,
    allow: command.allow,
    deny: command.deny,
    owner: command.owner,
  };
  canDelegate(effectivePermissions(state, { ...target, status: "active" }));
  canDelegate([
    ...(next.levelId ? levelById(next.levelId).permissions : []),
    ...next.allow,
    ...next.deny,
  ]);
  Object.assign(target, next);
  if (!state.members.some((m) => m.owner && m.status === "active"))
    fail(400, "Keep at least one active Slice admin.");
  return finish(state, meta, actor.id, command.type, target.id, before, target);
}
/**
 * A member without their sign-in account ID, for anything sent to a browser, and with where their
 * picture is answered from in place of its name in the store.
 */
export function memberRecord({ subject, photo, ...member }: Member): MemberRecord {
  return { ...member, ...pictured({ photo }), signedIn: subject !== null };
}
/**
 * The same, for a list of members. What a member said about themselves is on it for the member
 * and Slice's admins only, and without the long parts (about, experience) even for them: a
 * person's page asks for those (`personAbout`).
 */
export function memberRecordFor(member: Member, viewer: Member): MemberRecord {
  const record = memberRecord(member);
  if (!viewer.owner && viewer.id !== member.id) delete record.details;
  else if (record.details) record.details = listedDetails(record.details);
  return record;
}
/**
 * What one person said about themselves, for a viewer who is told who they are (their own view
 * names the person; `toldAbout` in src/people/known.ts decides that). The person and Slice's
 * admins are sent all of it. Any other active member is sent it without the phone number.
 */
export function personAbout(person: Member, viewer: Member): PersonAbout {
  const whole = viewer.owner || viewer.id === person.id;
  return {
    id: person.id,
    whole,
    details: !person.details ? null : whole ? person.details : sharedDetails(person.details),
  };
}
/**
 * A history entry for display. Entries store whole member records, so the account IDs inside
 * them are replaced the same way before they leave the server.
 */
export function auditView(audit: Audit, viewer?: Pick<Member, "owner">): Audit {
  const hide = (value: unknown) => {
    if (!value || typeof value !== "object" || !("subject" in value)) return value;
    const { subject, ...rest } = value as { subject: unknown; details?: unknown };
    // What a member said about themselves is shown in the history to Slice's admins only.
    if (!viewer?.owner) delete rest.details;
    return { ...rest, signedIn: subject !== null };
  };
  return { ...audit, before: hide(audit.before), after: hide(audit.after) };
}
/**
 * Positions and project teams as one person is told them. With the member directory they are
 * told everyone's; without it, their own positions and the teams they are on. Nobody who is
 * suspended is listed, and someone who is not an active member is told only their own positions.
 */
function firmView(state: State, me: Member, directory: boolean, semester: string): FirmView {
  const listed = state.members.filter((m) => m.status !== "suspended");
  const person = (memberId: string) => {
    const found = state.members.find((m) => m.id === memberId);
    return { name: found?.name || "Member", ...pictured(found) };
  };
  const active = me.status === "active";
  return {
    semester,
    positions: sortPositions(
      (active && directory ? listed : [me]).flatMap((m) =>
        (m.positions ?? []).map((held) => ({
          ...held,
          memberId: m.id,
          name: m.name || "Member",
          ...pictured(m),
        })),
      ),
    ),
    projects: !active
      ? []
      : state.projects
          .filter((item) => directory || item.team.some((person) => person.memberId === me.id))
          .map((item) => ({
            ...item,
            team: item.team
              .filter((member) => listed.some((m) => m.id === member.memberId))
              .map((member) => ({ ...member, ...person(member.memberId) })),
          }))
          .sort(
            (a, b) =>
              semesterOrder(b.semester) - semesterOrder(a.semester) ||
              a.client.localeCompare(b.client),
          ),
  };
}
/**
 * Whether someone with these permissions is told who the firm's people are. Someone who assigns
 * positions and teams has to see who there is to assign.
 */
const seesDirectory = (permissions: readonly string[]) =>
  permissions.includes("members.read") ||
  permissions.includes("members.manage") ||
  permissions.includes("projects.manage");
/**
 * Whether one app's page may be told about the whole firm for the person using it: only when
 * that person is shown the member directory, and so is everyone who runs the app. The app's code
 * is written by the people who run it, so anything its page is told, they could keep.
 */
export function appSeesFirm(state: State, me: Member, appId: string): boolean {
  // Someone who is not active is shown nothing, so an owner or editor who has been suspended or
  // has left counts as not shown the directory until they are taken off the app.
  const sees = (member: Member) =>
    member.status === "active" && seesDirectory(effectivePermissions(state, member));
  const settings = settingsFor(state, appId);
  const runners = state.members.filter(
    (member) => settings.managers.includes(member.id) || settings.editors.includes(member.id),
  );
  return sees(me) && runners.every(sees);
}
/** Whether a person is shown the member directory, and so may read Slice's history. */
export const readsHistory = (state: State, member: Member): boolean =>
  member.status === "active" && seesDirectory(effectivePermissions(state, member));
/**
 * Positions and project teams as one app's page is told them for the person using it: what
 * their own account shows them (firmView), without anyone's picture. An app cannot load a
 * picture from another site, and a person's picture address is not an app's to keep.
 *
 * The app's code is written by the people who run it, so the page is told the whole firm only
 * when each of them is shown it too. Otherwise the person using it is told their own positions
 * and teams, and an owner or editor learns nothing through someone else's visit.
 */
export function organizationView(
  state: State,
  me: Member,
  appId: string,
  today: Date = new Date(),
): OrganizationView {
  const firm = firmView(state, me, appSeesFirm(state, me, appId), semesterOf(today));
  return {
    semester: firm.semester,
    positionNames: Object.fromEntries(POSITIONS.map((item) => [item.id, item.name])),
    roleNames: Object.fromEntries(PROJECT_ROLES.map((item) => [item.id, item.name])),
    positions: firm.positions.map(({ memberId, name, semester, position, office }) => ({
      memberId,
      name,
      semester,
      position,
      office,
    })),
    projects: firm.projects.map(({ id, client, semester, team }) => ({
      id,
      client,
      semester,
      team: team.map(({ memberId, name, role }) => ({ memberId, name, role })),
    })),
  };
}
export function memberView(
  state: State,
  subject: string,
  options: {
    appHost?: string | null;
    appServer?: boolean;
    /** Whether Files is switched on (docs/files.md). */
    files?: boolean;
    today?: Date;
    /** Built-in apps that are not served here (src/platform/moved.ts): told to nobody. */
    unserved?: ReadonlySet<string>;
  } = {},
): View {
  const me = subjectMember(state, subject);
  const permissions = effectivePermissions(state, me);
  const manage = permissions.includes("members.manage");
  const directory = seesDirectory(permissions);
  const semester = semesterOf(options.today ?? new Date());
  // A person's role: what Slice assigned them this semester, where it has; what they wrote
  // otherwise.
  const roleNow = (m: Member) => assignedRole(m.positions, semester) || m.title;
  const describe = (id: string): AppView => {
    const settings = settingsFor(state, id);
    const canManage = managesApp(state, me, id);
    const canEdit = editsApp(state, me, id);
    const canOpen = permissions.includes(`app.${id}.open`);
    // Who owns it, and only to someone who can already see the member directory or is on this
    // app. Anyone else is told to ask a Slice admin.
    const owners: AppOwner[] =
      directory || canOpen || canManage
        ? state.members
            .filter((m) => m.status === "active" && settings.managers.includes(m.id))
            .map((m) => ({
              id: m.id,
              name: m.name || "Member",
              title: roleNow(m),
              ...pictured(m),
            }))
        : [];
    return {
      id,
      canOpen,
      canManage,
      canEdit,
      role: roleOn(state, me, id),
      visibility: settings.visibility,
      managers: owners.map((owner) => owner.name),
      owners,
      ...(settings.uses ? { uses: settings.uses } : {}),
      ...(settings.folder ? { folder: settings.folder } : {}),
      ...(canManage ? { settings } : {}),
    };
  };
  const appViews: AppView[] = apps
    .filter((app) => !options.unserved?.has(app.id))
    .map((app) => describe(app.id));
  // A member app is mentioned only to the people who can open it or who work on it.
  for (const made of memberApps(state)) {
    const view = describe(made.id);
    if (!view.canOpen && !view.canEdit) continue;
    appViews.push({
      ...view,
      // The owner who started it is marked, so its card can say who built it.
      owners: view.owners.map((owner) =>
        owner.id === made.createdBy ? { ...owner, made: true as const } : owner,
      ),
      member: {
        ...(isSkill(made)
          ? { kind: "skill" as const, added: (me.skills ?? []).includes(made.id) }
          : {}),
        name: made.name,
        description: made.description,
        // The version is in the address, so a browser never shows an icon that was replaced.
        icon: made.icon ? `/api/member-apps/${made.id}/icon?v=${made.icon.version}` : null,
        live: made.live !== null,
        updatedAt: made.updatedAt ?? made.createdAt,
        ...(view.canEdit
          ? {
              manage: {
                powers: made.powers,
                liveVersion: made.live,
                preview: made.preview ?? null,
                latest: made.latest,
                publicApproved: made.publicApproved,
                // Who asked is part of sharing, which is its owners' business.
                publicRequestedBy:
                  view.canManage && made.publicRequestedBy
                    ? state.members.find((m) => m.id === made.publicRequestedBy)?.name || "A member"
                    : null,
                brief: made.brief ?? null,
                tools:
                  made.live !== null && made.tools
                    ? { ...made.tools, approved: toolsApproved(made) }
                    : null,
              },
            }
          : {}),
      },
    });
  }
  return {
    revision: state.revision,
    organization: "Slice Consulting",
    me: memberRecord(me),
    permissions,
    members: !directory
      ? []
      : manage
        ? state.members.map((member) => memberRecordFor(member, me))
        : state.members
            .filter((m) => m.status === "active")
            .map((m) => ({
              id: m.id,
              name: m.name || "Member",
              title: roleNow(m),
              levelName: state.levels.find((l) => l.id === m.levelId)?.name ?? "",
              ...pictured(m),
            })),
    levels: manage || permissions.includes("levels.manage") ? state.levels : [],
    catalog: manage || permissions.includes("levels.manage") ? organizationPermissions : [],
    apps: appViews,
    appHost: options.appHost ?? null,
    files: options.files === true,
    firm: firmView(state, me, directory, semester),
    ...(options.appHost && me.status === "active"
      ? {
          making: {
            used: appsOnly(state).filter((made) => made.createdBy === me.id).length,
            most: me.owner ? null : APP_LIMIT,
            saves: options.appServer === true,
            skills: {
              used: memberSkills(state).filter((made) => made.createdBy === me.id).length,
              most: me.owner ? null : SKILL_LIMIT,
            },
          },
        }
      : {}),
    ...(appViews.some((app) => app.canManage)
      ? {
          counts: {
            active: state.members.filter((m) => m.status === "active").length,
            invited: state.members.filter((m) => m.status === "invited").length,
          },
        }
      : {}),
  };
}
