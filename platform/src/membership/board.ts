// The rules of the board on the Positions and projects screen: what happens when a person is put
// on a position or a client's team, moved from one to another, or taken off. Each rule works out
// the changes to send and the changes that would put things back, from the membership view alone.
// The server still decides whether a change is allowed; nothing here grants anything. Kept apart
// from React so every rule can be tested without a browser.
import { OFFICE_POSITIONS, POSITIONS, PROJECT_ROLES } from "./contracts";
import type { Command, PositionId, ProjectRole, ProjectView, View } from "./contracts";
import { nextSemester, semesterOrder } from "./semester";

type Firm = View["firm"];

/** Somewhere a person can be put for a semester: one of the positions, or one client's team. */
export type Place = { kind: "position"; id: PositionId } | { kind: "project"; id: string };

export const placeKey = (place: Place) => `${place.kind}:${place.id}`;
export const samePlace = (a: Place | null, b: Place | null) =>
  !!a && !!b && placeKey(a) === placeKey(b);

/** The place a key names, if it is a position or one of this semester's projects. */
export function placeForKey(firm: Firm, semester: string, key: string): Place | null {
  const position = POSITIONS.find((item) => `position:${item.id}` === key);
  if (position) return { kind: "position", id: position.id };
  const project = firm.projects.find(
    (item) => item.semester === semester && `project:${item.id}` === key,
  );
  return project ? { kind: "project", id: project.id } : null;
}

/** What a place is called: the position's name, or the client's. */
export function placeName(firm: Firm, place: Place): string {
  if (place.kind === "position")
    return POSITIONS.find((item) => item.id === place.id)?.name ?? place.id;
  return firm.projects.find((item) => item.id === place.id)?.client ?? "that project";
}

/** A board or council position carries an office, such as "VP of Finance". */
export const needsOffice = (place: Place) =>
  place.kind === "position" && OFFICE_POSITIONS.includes(place.id);

/** What someone joining a team is offered as: its manager when it has none, else a consultant. */
export const roleOffered = (project: Pick<ProjectView, "team">): ProjectRole =>
  project.team.some((person) => person.role === "pm") ? "consultant" : "pm";

const roleName = (role: ProjectRole) =>
  (PROJECT_ROLES.find((item) => item.id === role)?.name ?? role).toLowerCase();

/** An earlier semester is on record; the board opens it locked so it is not changed by accident. */
export const isEarlier = (semester: string, now: string) =>
  semesterOrder(semester) < semesterOrder(now);

/** Everywhere one person is for a semester: positions in the firm's order, then teams. */
export function placesOf(firm: Firm, semester: string, memberId: string): Place[] {
  return [
    ...POSITIONS.filter((position) =>
      firm.positions.some(
        (held) =>
          held.memberId === memberId && held.semester === semester && held.position === position.id,
      ),
    ).map((position): Place => ({ kind: "position", id: position.id })),
    ...firm.projects
      .filter(
        (project) =>
          project.semester === semester &&
          project.team.some((person) => person.memberId === memberId),
      )
      .map((project): Place => ({ kind: "project", id: project.id })),
  ];
}

/** The same, as one line beside a person's name; "" for someone not placed yet. */
export const placementLine = (firm: Firm, semester: string, memberId: string) =>
  placesOf(firm, semester, memberId)
    .map((place) => placeName(firm, place))
    .join(" · ");

/** The people to place, split into those with nothing yet this semester and those with something. */
export function peopleFor<T extends { id: string }>(
  firm: Firm,
  semester: string,
  members: readonly T[],
): { unplaced: T[]; placed: T[] } {
  const placed: T[] = [];
  const unplaced: T[] = [];
  for (const member of members)
    (placesOf(firm, semester, member.id).length ? placed : unplaced).push(member);
  return { unplaced, placed };
}

/**
 * A change to make, the changes that would undo it, and what to tell the person who made it.
 * Where a change is two commands, the one that adds comes first: if the second is refused, the
 * person is in both places, which is easier to see and put right than being in neither.
 */
export type Change = { commands: Command[]; undo: Command[]; said: string };
/** A change, or why there is none to make. An empty reason means there is nothing to say. */
export type Outcome = ({ ok: true } & Change) | { ok: false; why: string };

const no = (why: string): Outcome => ({ ok: false, why });

const holds = (firm: Firm, semester: string, memberId: string, position: PositionId) =>
  firm.positions.find(
    (held) =>
      held.memberId === memberId && held.semester === semester && held.position === position,
  );

const saveTeam = (project: ProjectView, team: ProjectView["team"]): Command => ({
  type: "project.save",
  id: project.id,
  client: project.client,
  semester: project.semester,
  team: team.map(({ memberId, role }) => ({ memberId, role })),
});

export type Placement = {
  memberId: string;
  /** The person as the board lists them, for what is said afterwards. */
  name: string;
  /** Where they were picked up from; null from the list of people. */
  from: Place | null;
  to: Place;
  /** The office, for the board or council. Left blank when they have none. */
  office?: string;
  /** What they are on the team; when left out, what they were on the team they came from. */
  role?: ProjectRole;
  /** Also give the position for the semester after this one. */
  alsoNext?: boolean;
  /** Stay where they were as well, instead of moving. */
  keep?: boolean;
};

/**
 * Puts a person somewhere. Picked up from the list of people, they are added and keep whatever
 * else they hold. Picked up from a position and put on another, or from a team and put on
 * another, they move. Between a position and a team nothing is taken away: they are different
 * things, and a person has both.
 */
export function place(firm: Firm, semester: string, drop: Placement): Outcome {
  const { memberId, name, to } = drop;
  if (samePlace(drop.from, to)) return no("");
  const toName = placeName(firm, to);
  const moving = drop.from && !drop.keep && drop.from.kind === to.kind ? drop.from : null;

  if (to.kind === "position") {
    if (holds(firm, semester, memberId, to.id))
      return no(`${name} is already under ${toName} for ${semester}.`);
    const next = nextSemester(semester);
    const office = needsOffice(to) ? (drop.office ?? "").trim() : "";
    const commands: Command[] = [
      {
        type: "position.assign",
        memberId,
        position: to.id,
        office,
        semesters: drop.alsoNext ? [semester, next] : [semester],
      },
    ];
    const undo: Command[] = [];
    if (drop.alsoNext) {
      // Assigning a position someone already holds replaces its office, so undoing gives the
      // office back; where they did not hold it, undoing takes it away again.
      const before = holds(firm, next, memberId, to.id);
      undo.push(
        before
          ? {
              type: "position.assign",
              memberId,
              position: to.id,
              office: before.office,
              semesters: [next],
            }
          : { type: "position.remove", memberId, position: to.id, semester: next },
      );
    }
    undo.push({ type: "position.remove", memberId, position: to.id, semester });
    const left =
      moving?.kind === "position" ? holds(firm, semester, memberId, moving.id) : undefined;
    if (left) {
      commands.push({ type: "position.remove", memberId, position: left.position, semester });
      undo.unshift({
        type: "position.assign",
        memberId,
        position: left.position,
        office: left.office,
        semesters: [semester],
      });
    }
    const where = left
      ? `moved from ${placeName(firm, { kind: "position", id: left.position })} to ${toName}`
      : `added to ${toName}`;
    return {
      ok: true,
      commands,
      undo,
      said: `${name} ${where}${office ? ` as ${office}` : ""}${
        drop.alsoNext ? `, for ${semester} and ${next}` : ""
      }.`,
    };
  }

  const project = firm.projects.find((item) => item.id === to.id);
  if (!project) return no("That project is no longer listed.");
  if (project.team.some((person) => person.memberId === memberId))
    return no(`${name} is already on the ${project.client} team.`);
  const source =
    moving?.kind === "project" ? firm.projects.find((item) => item.id === moving.id) : undefined;
  const was = source?.team.find((person) => person.memberId === memberId);
  const role = drop.role ?? was?.role ?? roleOffered(project);
  const commands = [saveTeam(project, [...project.team, { memberId, name, role }])];
  const undo = [saveTeam(project, project.team)];
  if (source && was) {
    commands.push(
      saveTeam(
        source,
        source.team.filter((person) => person.memberId !== memberId),
      ),
    );
    undo.unshift(saveTeam(source, source.team));
  }
  return {
    ok: true,
    commands,
    undo,
    said:
      source && was
        ? `${name} moved from ${source.client} to ${project.client} as ${roleName(role)}.`
        : `${name} added to ${project.client} as ${roleName(role)}.`,
  };
}

/** Takes a person off one position or one team. */
export function takeOff(
  firm: Firm,
  semester: string,
  { memberId, name, from }: { memberId: string; name: string; from: Place },
): Outcome {
  const said = `${name} removed from ${placeName(firm, from)}.`;
  if (from.kind === "position") {
    const held = holds(firm, semester, memberId, from.id);
    if (!held) return no(`${name} is no longer under ${placeName(firm, from)}.`);
    return {
      ok: true,
      commands: [{ type: "position.remove", memberId, position: from.id, semester }],
      undo: [
        {
          type: "position.assign",
          memberId,
          position: from.id,
          office: held.office,
          semesters: [semester],
        },
      ],
      said,
    };
  }
  const project = firm.projects.find((item) => item.id === from.id);
  if (!project?.team.some((person) => person.memberId === memberId))
    return no(`${name} is no longer on that team.`);
  return {
    ok: true,
    commands: [
      saveTeam(
        project,
        project.team.filter((person) => person.memberId !== memberId),
      ),
    ],
    undo: [saveTeam(project, project.team)],
    said,
  };
}

/** Changes what a person is on a team they are already on. */
export function changeRole(
  firm: Firm,
  {
    memberId,
    name,
    projectId,
    role,
  }: { memberId: string; name: string; projectId: string; role: ProjectRole },
): Outcome {
  const project = firm.projects.find((item) => item.id === projectId);
  const was = project?.team.find((person) => person.memberId === memberId);
  if (!project || !was) return no(`${name} is no longer on that team.`);
  if (was.role === role) return no("");
  return {
    ok: true,
    commands: [
      saveTeam(
        project,
        project.team.map((person) => (person.memberId === memberId ? { ...person, role } : person)),
      ),
    ],
    undo: [saveTeam(project, project.team)],
    said: `${name} is now ${roleName(role)} on ${project.client}.`,
  };
}
