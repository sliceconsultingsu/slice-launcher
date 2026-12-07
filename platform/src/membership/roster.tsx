"use client";
// Positions and project teams: who is on the board and council, which team works for which client,
// and who manages and who consults, one semester at a time. Everyone with the member directory
// reads it as a record: leadership first, then the client teams, then the larger positions folded
// to a line each. Someone who may assign positions and teams chooses Edit placements to get it
// as a board: the firm's people beside the positions and teams, to drag a person onto one or to
// place them from a pop-up. Nothing can be moved until they do, so a stray drag changes nothing.
// What a drop does is worked out in src/membership/board.ts; the parts here that only work
// things out are plain functions of the membership view, so they are tested without a browser.
import { useState } from "react";
import type { DragEvent, ReactNode } from "react";
import { AddProjectDialog } from "./add-project-dialog";
import {
  changeRole,
  isEarlier,
  needsOffice,
  peopleFor,
  place,
  placeKey,
  placementLine,
  samePlace,
  takeOff,
} from "./board";
import type { Outcome, Place } from "./board";
import { OFFICE_POSITIONS, POSITIONS, PROJECT_ROLES } from "./contracts";
import type {
  Command,
  PositionId,
  PositionView,
  ProjectRole,
  ProjectView,
  View,
} from "./contracts";
import type { SaveAll } from "./editors";
import { PlaceDialog } from "./place-dialog";
import { nextSemester, positionLine, semesterOrder } from "./semester";
import { Avatar } from "../people/avatar";
import { profileUrl } from "../people/owners";

export const projectRoleName = (role: ProjectRole) =>
  PROJECT_ROLES.find((item) => item.id === role)?.name ?? role;

/** The semesters the page offers, newest first: every one with something in it, this one, the next. */
export function rosterSemesters(firm: View["firm"]): string[] {
  const all = new Set([
    firm.semester,
    nextSemester(firm.semester),
    ...firm.positions.map((held) => held.semester),
    ...firm.projects.map((project) => project.semester),
  ]);
  return [...all].sort((a, b) => semesterOrder(b) - semesterOrder(a));
}
/** One semester's positions, as groups in the order the firm lists them; empty groups left out. */
export function positionGroups(
  firm: View["firm"],
  semester: string,
): { id: PositionId; name: string; people: PositionView[] }[] {
  return POSITIONS.map((position) => ({
    id: position.id,
    name: position.name,
    people: firm.positions
      .filter((held) => held.semester === semester && held.position === position.id)
      .sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((group) => group.people.length > 0);
}
/** The projects one person is on, newest semester first, each with what they are on it. */
export function projectsOf(
  firm: View["firm"],
  memberId: string,
): (ProjectView & { role: ProjectRole })[] {
  return firm.projects.flatMap((project) => {
    const mine = project.team.find((person) => person.memberId === memberId);
    return mine ? [{ ...project, role: mine.role }] : [];
  });
}
/** The clients of earlier projects that have none in this semester, to offer when adding one. */
export function earlierClients(firm: View["firm"], semester: string): string[] {
  const now = new Set(
    firm.projects.filter((p) => p.semester === semester).map((p) => p.client.toLowerCase()),
  );
  return [...new Set(firm.projects.map((project) => project.client))]
    .filter((client) => !now.has(client.toLowerCase()))
    .sort((a, b) => a.localeCompare(b));
}
/** The clients whose teams one person is on in a semester, by name. */
export function clientsOf(firm: View["firm"], semester: string, memberId: string): string[] {
  return firm.projects
    .filter(
      (project) =>
        project.semester === semester &&
        project.team.some((person) => person.memberId === memberId),
    )
    .map((project) => project.client)
    .sort((a, b) => a.localeCompare(b));
}
/** A team as it is read: its manager first, then any junior manager, then its consultants. */
export function teamInOrder(team: ProjectView["team"]): ProjectView["team"] {
  const rank = (role: ProjectRole) => PROJECT_ROLES.findIndex((item) => item.id === role);
  return [...team].sort((a, b) => rank(a.role) - rank(b.role));
}
/** A position with this many people or fewer opens with its people shown; a larger one is folded. */
export const SHOWN_OPEN = 8;

type Listed = View["members"][number];
/** Nobody has given this person a name yet: they are listed as "Member" until someone does. */
const unnamed = (member: Listed) => !member.name || member.name === "Member";
/** What a member is sorted and searched by: their name, and their email where it is shown. */
const sought = (member: Listed) =>
  `${member.name || "Member"} ${"email" in member ? member.email : ""}`.toLowerCase();
/** A member in a row: their name, or their email, where it is shown, until they have a name. */
const shown = (member: Listed) =>
  unnamed(member) && "email" in member ? member.email : member.name || "Member";

export function Team({ project, me }: { project: ProjectView; me: string }) {
  if (project.team.length === 0) return <p>No team yet.</p>;
  return (
    <ul className="overview-list">
      {project.team.map((person) => (
        <li key={person.memberId}>
          <span>
            <a href={profileUrl(person.memberId)}>{person.name}</a>
            {person.memberId === me ? " (you)" : ""}
          </span>
          <span className="field-note">{projectRoleName(person.role)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The six dots that say a row can be picked up and dragged. */
function Grip() {
  return (
    <svg className="board-grip" viewBox="0 0 10 16" width="10" height="16" aria-hidden="true">
      {[3, 8, 13].flatMap((y) =>
        [2, 8].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill="currentColor" />),
      )}
    </svg>
  );
}

/** A person being dragged or placed, and where they were picked up from: null from People. */
type Held = { memberId: string; from: Place | null };
/** What the board last said, and how to put it back, for as long as nothing else has changed. */
type Last = { said: string; undo: Command[]; revision: number };

export function Roster({
  view,
  saveAll,
  busy,
  starting,
  startEditing,
}: {
  view: View;
  saveAll: SaveAll;
  busy: boolean;
  /** The semester to open on; the one it is now when left out. */
  starting?: string;
  /** Opens ready to change, for someone who may. The page itself always opens as a record. */
  startEditing?: boolean;
}) {
  const [semester, setSemester] = useState(starting ?? view.firm.semester);
  const [unlocked, setUnlocked] = useState(startEditing ? semester : "");
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [held, setHeld] = useState<Held | null>(null);
  const [over, setOver] = useState("");
  const [placing, setPlacing] = useState<(Held & { to: Place | null }) | null>(null);
  const [removing, setRemoving] = useState("");
  const [last, setLast] = useState<Last | null>(null);
  const { firm } = view;
  const manage = view.permissions.includes("projects.manage");
  // Every semester opens as a record, the way everyone reads it, until someone who may change it
  // asks to. Choosing another semester goes back to reading.
  const earlier = isEarlier(semester, firm.semester);
  const editing = manage && unlocked === semester;
  const groups = positionGroups(firm, semester);
  // Someone placing people needs every position to drop on; a reader is shown the ones in use.
  const lanes = editing
    ? POSITIONS.map(
        (position) =>
          groups.find((group) => group.id === position.id) ?? { ...position, people: [] },
      )
    : groups;
  const leadership = lanes.filter((group) => OFFICE_POSITIONS.includes(group.id));
  const others = lanes.filter((group) => !OFFICE_POSITIONS.includes(group.id));
  const projects = firm.projects.filter((project) => project.semester === semester);
  const offered = earlierClients(firm, semester);
  const wanted = query.trim().toLowerCase();
  const people = peopleFor(
    firm,
    semester,
    [...view.members]
      .filter((member) => sought(member).includes(wanted))
      .sort((a, b) => sought(a).localeCompare(sought(b))),
  );
  // Someone with no name yet is listed by their email for a person who is shown emails, and as
  // "Member" for anyone else.
  const named = (memberId: string, name: string) => {
    const member = view.members.find((item) => item.id === memberId);
    return member ? shown(member) : name;
  };
  // Shown until anything else changes the membership, so an Undo never undoes over a later change.
  const said = last && last.revision === view.revision ? last : null;

  const apply = async (outcome: Outcome) => {
    if (!outcome.ok) {
      setLast(outcome.why ? { said: outcome.why, undo: [], revision: view.revision } : null);
      return;
    }
    const revision = await saveAll(outcome.commands, "");
    setLast(revision === null ? null : { said: outcome.said, undo: outcome.undo, revision });
  };
  const put = (who: Held, to: Place) => {
    const outcome = place(firm, semester, { ...who, name: named(who.memberId, "This person"), to });
    // The board and the council come with an office, so the pop-up asks for it before saving.
    if (outcome.ok && needsOffice(to)) setPlacing({ ...who, to });
    else void apply(outcome);
  };
  /** What makes a row something to pick up. */
  const carry = (memberId: string, from: Place | null) =>
    editing
      ? {
          draggable: !busy,
          onDragStart: (event: DragEvent<HTMLElement>) => {
            event.dataTransfer.setData("text/plain", named(memberId, ""));
            event.dataTransfer.effectAllowed = "move";
            setHeld({ memberId, from });
          },
          onDragEnd: () => {
            setHeld(null);
            setOver("");
          },
        }
      : {};
  /** What makes a position or a team somewhere to drop a person. */
  const target = (to: Place) => {
    if (!editing) return {};
    const key = placeKey(to);
    return {
      "data-over": over === key ? "" : undefined,
      onDragOver: (event: DragEvent<HTMLElement>) => {
        // Where the person already is takes no drop.
        if (!held || samePlace(held.from, to)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        if (over !== key) setOver(key);
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver("");
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        const dropped = held;
        setHeld(null);
        setOver("");
        if (dropped && !samePlace(dropped.from, to)) put(dropped, to);
      },
    };
  };

  /** One person under a position or on a team. */
  const row = (
    who: { memberId: string; name: string; photo?: string },
    from: Place,
    fromName: string,
    /** Written small under the name, such as an office. */
    under: ReactNode,
    /** At the end of the row, before its buttons. */
    note: ReactNode,
  ) => {
    const name = named(who.memberId, who.name);
    return (
      <li key={who.memberId} className="board-person" {...carry(who.memberId, from)}>
        {editing && <Grip />}
        <Avatar className="member-avatar board-avatar" name={name} photo={who.photo} size={26} />
        <span className="board-who">
          <a href={profileUrl(who.memberId)} draggable={false}>
            {name}
          </a>
          {who.memberId === view.me.id ? " (you)" : ""}
          {under && <small>{under}</small>}
        </span>
        <span className="roster-row-end">
          {note}
          {editing && (
            <>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                aria-label={`Move ${name} from ${fromName}`}
                onClick={() => setPlacing({ memberId: who.memberId, from, to: null })}
              >
                Move
              </button>
              <button
                type="button"
                className="board-remove"
                disabled={busy}
                aria-label={`Remove ${name} from ${fromName}`}
                title="Remove"
                onClick={() =>
                  void apply(takeOff(firm, semester, { memberId: who.memberId, name, from }))
                }
              >
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                  <path
                    d="M4 4l8 8M12 4l-8 8"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </>
          )}
        </span>
      </li>
    );
  };
  /** One person as they are read: their picture, their name, and a line under it. */
  const chip = (who: { memberId: string; name: string; photo?: string }, under: ReactNode) => {
    const name = named(who.memberId, who.name);
    return (
      <li key={who.memberId} className="board-chip">
        <Avatar className="member-avatar board-avatar" name={name} photo={who.photo} size={26} />
        <span className="board-who">
          <a href={profileUrl(who.memberId)} draggable={false}>
            {name}
          </a>
          {who.memberId === view.me.id ? " (you)" : ""}
          {under && <small>{under}</small>}
        </span>
      </li>
    );
  };
  /**
   * One position or one team: a card that lists its people and, while editing, takes a drop.
   * `fold` is for a position that can hold many people: it is one line, with how many, until
   * it is opened. A folded card still takes a drop.
   */
  const lane = (
    to: Place,
    title: string,
    rows: ReactNode[],
    { foot, fold }: { foot?: ReactNode; fold?: ReactNode } = {},
  ) => {
    const heading = `roster-${to.kind === "position" ? to.id : `project-${to.id}`}`;
    const list =
      rows.length > 0 ? (
        <ul className={editing ? "overview-list" : "board-chips"} aria-labelledby={heading}>
          {rows}
        </ul>
      ) : (
        <p className="field-note board-empty">
          {to.kind === "position" ? "Nobody yet." : "No team yet."}
        </p>
      );
    return (
      <section
        key={placeKey(to)}
        className={
          to.kind === "project" ? "account-card board-lane board-team" : "account-card board-lane"
        }
        aria-labelledby={heading}
        {...target(to)}
      >
        {fold !== undefined && rows.length > 0 ? (
          <details className="board-fold" open={rows.length <= SHOWN_OPEN}>
            <summary>
              <h3 id={heading}>{title}</h3>
              <span className="field-note">{fold}</span>
            </summary>
            {list}
          </details>
        ) : (
          <>
            <h3 id={heading}>{title}</h3>
            {list}
          </>
        )}
        {foot}
      </section>
    );
  };
  /** One person in the list of everyone, to drag from or to place with the pop-up. */
  const person = (member: Listed) => {
    const name = shown(member);
    const line =
      placementLine(firm, semester, member.id) ||
      ("email" in member && member.email !== name ? member.email : "");
    return (
      <li key={member.id} className="board-person" {...carry(member.id, null)}>
        <Grip />
        <Avatar className="member-avatar board-avatar" name={name} photo={member.photo} size={26} />
        <span className="board-who">
          <a href={profileUrl(member.id)} draggable={false}>
            {name}
          </a>
          {line && <small>{line}</small>}
        </span>
        <button
          type="button"
          className="text-button"
          disabled={busy}
          aria-label={`Place ${name}`}
          onClick={() => setPlacing({ memberId: member.id, from: null, to: null })}
        >
          Place
        </button>
      </li>
    );
  };
  /** One position's card, with its people as rows to change or as names to read. */
  const positionLane = (group: (typeof lanes)[number], folds: boolean) => {
    const to: Place = { kind: "position", id: group.id };
    const free = group.people.filter(
      (who) => clientsOf(firm, semester, who.memberId).length === 0,
    ).length;
    return lane(
      to,
      group.name,
      group.people.map((who) =>
        editing
          ? // Beside the buttons there is no room for an office, so it goes under the name.
            row(who, to, group.name, who.office, null)
          : chip(who, folds ? clientsOf(firm, semester, who.memberId).join(", ") : who.office),
      ),
      {
        fold: folds
          ? `${group.people.length}${free > 0 ? ` · ${free} on no team` : ""}`
          : undefined,
      },
    );
  };
  /** Moves the page to one of its parts, and focus with it, without changing the address. */
  const jump = (id: string) => {
    const part = document.getElementById(id);
    part?.scrollIntoView({ block: "start" });
    part?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  };
  const nobody = lanes.length === 0;

  return (
    <>
      <p className="board-intro">
        Who holds which position, and who is on which client&apos;s team.
        {manage ? "" : " Slice admins assign both."}
      </p>
      <div className="board-bar">
        <nav className="board-jump" aria-label="On this page">
          <button type="button" onClick={() => jump("roster-leadership")}>
            Leadership
          </button>
          <button type="button" onClick={() => jump("roster-teams")}>
            Client teams ({projects.length})
          </button>
          {(others.length > 0 || (manage && !editing)) && (
            <button type="button" onClick={() => jump("roster-positions")}>
              Positions
            </button>
          )}
        </nav>
        <div className="board-bar-end">
          <label className="roster-semester">
            Semester
            <select
              value={semester}
              onChange={(event) => {
                setSemester(event.target.value);
                setLast(null);
                setRemoving("");
              }}
            >
              {rosterSemesters(firm).map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          {editing && (
            <button type="button" className="primary-button" onClick={() => setUnlocked("")}>
              Done
            </button>
          )}
          {manage && !editing && !earlier && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => setUnlocked(semester)}
            >
              Edit placements
            </button>
          )}
        </div>
      </div>
      {manage && !editing && earlier && (
        <p className="notice">
          {semester} is an earlier semester, kept as a record.{" "}
          <button type="button" className="text-button" onClick={() => setUnlocked(semester)}>
            Edit this semester
          </button>
        </p>
      )}
      <div
        className={editing ? "board board-editing" : "board"}
        data-holding={held ? "" : undefined}
      >
        {editing && (
          <aside className="account-card board-people" aria-labelledby="board-people">
            <h2 id="board-people">People</h2>
            <p className="field-note">
              Drag a person onto a position or a team, or choose Place. Every change is saved at
              once. Someone who is not listed has to be added under Members first.
            </p>
            <label className="search-label">
              <span className="sr-only">Search people</span>
              <input
                type="search"
                placeholder="Search people"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <h3 id="board-unplaced">Not placed yet ({people.unplaced.length})</h3>
            {people.unplaced.length > 0 ? (
              <ul className="overview-list" aria-labelledby="board-unplaced">
                {people.unplaced.map(person)}
              </ul>
            ) : (
              <p className="field-note board-empty">
                {wanted ? "Nobody by that name." : `Everyone has a place for ${semester}.`}
              </p>
            )}
            {people.placed.length > 0 && (
              <>
                <h3 id="board-placed">Placed ({people.placed.length})</h3>
                <ul className="overview-list" aria-labelledby="board-placed">
                  {people.placed.map(person)}
                </ul>
              </>
            )}
          </aside>
        )}
        <div className="board-places">
          <section
            className="board-band"
            id="roster-leadership"
            aria-labelledby="roster-leadership-title"
          >
            <h2 id="roster-leadership-title" tabIndex={-1}>
              Leadership
            </h2>
            {nobody && <p>Nobody has a position for {semester} yet.</p>}
            {!nobody && leadership.length === 0 && (
              <p>Nobody is on the board or the council for {semester} yet.</p>
            )}
            <div className="board-lanes board-lanes-wide">
              {leadership.map((group) => positionLane(group, false))}
            </div>
          </section>
          <section className="board-band" id="roster-teams" aria-labelledby="roster-teams-title">
            <div className="board-band-head">
              <h2 id="roster-teams-title" tabIndex={-1}>
                Client teams
              </h2>
              {manage && (editing || !earlier) && (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => setAdding(true)}
                >
                  Add a client project
                </button>
              )}
            </div>
            {projects.length === 0 && <p>No client projects are listed for {semester} yet.</p>}
            <div className="board-lanes">
              {projects.map((project) => {
                const to: Place = { kind: "project", id: project.id };
                return lane(
                  to,
                  project.client,
                  editing
                    ? project.team.map((who) =>
                        row(
                          who,
                          to,
                          project.client,
                          null,
                          <select
                            className="board-role"
                            aria-label={`${named(who.memberId, who.name)} on ${project.client} as`}
                            value={who.role}
                            disabled={busy}
                            onChange={(event) =>
                              void apply(
                                changeRole(firm, {
                                  memberId: who.memberId,
                                  name: named(who.memberId, who.name),
                                  projectId: project.id,
                                  role: event.target.value as ProjectRole,
                                }),
                              )
                            }
                          >
                            {PROJECT_ROLES.map((role) => (
                              <option key={role.id} value={role.id}>
                                {role.name}
                              </option>
                            ))}
                          </select>,
                        ),
                      )
                    : teamInOrder(project.team).map((who) =>
                        // A team is mostly consultants, so only the others are said.
                        chip(who, who.role === "consultant" ? null : projectRoleName(who.role)),
                      ),
                  {
                    foot: editing && (
                      <div className="roster-actions">
                        {removing === project.id ? (
                          <>
                            <button
                              className="secondary-button danger-button"
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void saveAll([{ type: "project.remove", id: project.id }])
                              }
                            >
                              Yes, remove {project.client}
                            </button>
                            <button
                              className="text-button"
                              type="button"
                              onClick={() => setRemoving("")}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            className="text-button"
                            type="button"
                            disabled={busy}
                            onClick={() => setRemoving(project.id)}
                          >
                            Remove project
                          </button>
                        )}
                      </div>
                    ),
                  },
                );
              })}
            </div>
          </section>
          {(others.length > 0 || (manage && !editing)) && (
            <section
              className="board-band"
              id="roster-positions"
              aria-labelledby="roster-positions-title"
            >
              <h2 id="roster-positions-title" tabIndex={-1}>
                Positions
              </h2>
              <div className="board-folds">
                {others.map((group) => positionLane(group, true))}
                {manage && !editing && (
                  <section className="account-card board-lane" aria-labelledby="roster-unplaced">
                    {people.unplaced.length > 0 ? (
                      <details className="board-fold" open={people.unplaced.length <= SHOWN_OPEN}>
                        <summary>
                          <h3 id="roster-unplaced">Not placed yet</h3>
                          <span className="field-note">{people.unplaced.length}</span>
                        </summary>
                        <ul className="board-chips" aria-labelledby="roster-unplaced">
                          {people.unplaced.map((member) =>
                            chip(
                              { memberId: member.id, name: shown(member), photo: member.photo },
                              "email" in member && member.email !== shown(member)
                                ? member.email
                                : null,
                            ),
                          )}
                        </ul>
                      </details>
                    ) : (
                      <>
                        <h3 id="roster-unplaced">Not placed yet</h3>
                        <p className="field-note board-empty">
                          Everyone has a place for {semester}.
                        </p>
                      </>
                    )}
                  </section>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
      {said && (
        <p className="notice board-said" role="status">
          <span>{said.said}</span>
          {said.undo.length > 0 && (
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={async () => {
                const revision = await saveAll(said.undo, "");
                setLast(revision === null ? null : { said: "Change undone.", undo: [], revision });
              }}
            >
              Undo
            </button>
          )}
          <button
            type="button"
            className="text-button"
            aria-label="Dismiss this message"
            onClick={() => setLast(null)}
          >
            Dismiss
          </button>
        </p>
      )}
      {placing && (
        <PlaceDialog
          firm={firm}
          semester={semester}
          person={{ id: placing.memberId, name: named(placing.memberId, "This person") }}
          from={placing.from}
          to={placing.to}
          onPlace={(placement) => void apply(place(firm, semester, placement))}
          onClose={() => setPlacing(null)}
        />
      )}
      {adding && (
        <AddProjectDialog
          semester={semester}
          offered={offered}
          onAdd={(client) => void saveAll([{ type: "project.save", client, semester, team: [] }])}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

/** A person's positions and project teams over the semesters, on their profile. */
export function HistoryAtSlice({ view }: { view: View }) {
  const positions = view.me.positions ?? [];
  const projects = projectsOf(view.firm, view.me.id);
  return (
    <section className="account-card" aria-labelledby="history-at-slice">
      <h2 id="history-at-slice">Your history at Slice</h2>
      <h3>Roles</h3>
      {positions.length === 0 ? (
        <p>Slice has not assigned you a position yet.</p>
      ) : (
        <dl className="about-list">
          {positions.map((held) => (
            <div key={`${held.semester}-${held.position}`}>
              <dt>{held.semester}</dt>
              <dd>{positionLine(held)}</dd>
            </div>
          ))}
        </dl>
      )}
      <h3>Projects</h3>
      {projects.length === 0 ? (
        <p>You have not been on a project team yet.</p>
      ) : (
        <dl className="about-list">
          {projects.map((project) => (
            <div key={project.id}>
              <dt>{project.semester}</dt>
              <dd>
                {project.client}, {projectRoleName(project.role).toLowerCase()}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="field-note">Slice admins assign positions and project teams.</p>
    </section>
  );
}
