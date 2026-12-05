// One person's page as a viewer sees it. Kept apart from React so it can be tested directly. It
// only arranges what the server already told this viewer in their membership view; nothing here
// decides who may see what.
import { tilesFor } from "../lib/app-popup-state";
import type { VisibleApp } from "../lib/app-sections";
import { skillTiles } from "../lib/member-app-model";
import { getAppUrl } from "../lib/apps";
import type { MemberRecord, Position, ProjectRole, View } from "../membership/contracts";
import { aboutRows } from "../membership/overview";
import { projectsOf } from "../membership/roster";
import { assignedRole } from "../membership/semester";
import { ownersOf } from "./owners";

/** One of a person's apps or skills, as their profile lists it for this viewer. */
export interface ProfileApp {
  id: string;
  name: string;
  /** Where it opens for the viewer, or null while it cannot be opened. */
  href: string | null;
  /** "Public", "Private", or where it stands, such as "Offline". */
  note: string;
  /** Whether the person started it. */
  made: boolean;
}

export interface Profile {
  id: string;
  name: string;
  /** Their role: the position Slice assigned for this semester, or what they wrote, or "". */
  title: string;
  /** Their picture's address, when the viewer was told one. */
  photo?: string;
  /** Whether the viewer is looking at their own profile. */
  isMe: boolean;
  /** Set when the viewer manages members or it is their own, and the person is not active. */
  status?: MemberRecord["status"];
  /**
   * Label and value rows beyond the name and role. Empty for most viewers: the email address is
   * told to the person and to whoever manages members, and what a person said about themselves
   * (phone, studies, skills) to the person and to Slice admins.
   */
  rows: { label: string; value: string }[];
  /** Whether `rows` holds what only the person and Slice admins are shown. */
  hasPrivate: boolean;
  /** The apps they own that the viewer can also see, by name. */
  apps: ProfileApp[];
  /** The skills they own that the viewer can also see, by name (docs/skills.md). */
  skills: ProfileApp[];
  /**
   * The positions Slice assigned them, newest semester first, as far as the viewer was told:
   * everyone's with the member directory, and only the viewer's own without it.
   */
  positions: Position[];
  /** The client project teams they have been on, newest first, under the same rule. */
  projects: { id: string; client: string; semester: string; role: ProjectRole }[];
}

const since = (at: string) =>
  new Date(at).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/**
 * One person's profile for this viewer, or null when the viewer was told nothing about them. A
 * person is known to the viewer when it is the viewer, when the viewer can see the member
 * directory, when the person owns an app the viewer is on, or when the viewer was told their name
 * beside a position or on a project team.
 */
export function profileFor(view: View, id: string): Profile | null {
  const isMe = view.me.id === id;
  const listed = isMe ? view.me : view.members.find((member) => member.id === id);
  const owner = view.apps.flatMap((app) => ownersOf(app)).find((item) => item.id === id);
  // Someone named beside a position or on a project team the viewer was told about. Without the
  // member directory that is the viewer's own teammates.
  const positions = view.firm.positions.filter((held) => held.memberId === id);
  const named =
    positions[0] ??
    view.firm.projects.flatMap((project) => project.team).find((item) => item.memberId === id);
  const known = listed ?? owner ?? (named ? { name: named.name, title: "" } : undefined);
  if (!known) return null;
  // The same picture wherever the person is named, so the first place that has one will do.
  const photo = listed?.photo ?? owner?.photo ?? named?.photo;
  // A full record is the person's own, or what someone who manages members is sent.
  const record = listed && "email" in listed ? listed : null;
  // What a person said about themselves reaches only them and Slice admins (memberRecordFor).
  const hasPrivate = Boolean(record) && (isMe || view.me.owner);
  const rows = !record
    ? []
    : [
        { label: "Email", value: record.email },
        { label: "Member since", value: since(record.joinedAt) },
        ...(hasPrivate
          ? aboutRows(record).filter((row) => row.label !== "Role" && row.label !== "Email")
          : []),
      ];
  // What of theirs this viewer was told about: only what the viewer can open or works on.
  const owned = (tiles: readonly VisibleApp[]) =>
    tiles
      .flatMap((tile): ProfileApp[] => {
        const told = view.apps.find((app) => app.id === tile.app.id);
        const theirs = told && ownersOf(told).find((item) => item.id === id);
        if (!theirs) return [];
        return [
          {
            id: tile.app.id,
            name: tile.app.name,
            href: tile.href === undefined ? getAppUrl(tile.app) : tile.href,
            note: tile.unavailable ?? tile.standing ?? (tile.isPrivate ? "Private" : "Public"),
            made: Boolean(theirs.made),
          },
        ];
      })
      .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  return {
    id,
    name: known.name || "Member",
    // A full record holds what the person wrote; the directory and an app's owners are already
    // told with the position Slice assigned for this semester in its place.
    title:
      (record && assignedRole(record.positions, view.firm.semester)) ||
      known.title ||
      assignedRole(positions, view.firm.semester),
    ...(photo ? { photo } : {}),
    isMe,
    ...(record && record.status !== "active" ? { status: record.status } : {}),
    rows,
    hasPrivate,
    apps: owned(tilesFor(view)),
    skills: owned(skillTiles(view.apps)),
    positions: positions.map(({ semester, position, office }) => ({ semester, position, office })),
    projects: projectsOf(view.firm, id).map(({ id: project, client, semester, role }) => ({
      id: project,
      client,
      semester,
      role,
    })),
  };
}
