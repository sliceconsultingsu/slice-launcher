"use client";
// Positions and project teams: who is on the board and council, who manages and who consults, and
// which team works for which client, one semester at a time. Everyone with the member directory
// reads it. Someone who may assign positions and teams gets it as a board: the firm's people
// beside the positions and teams, to drag a person onto one or to place them from a pop-up. What a
// drop does is worked out in src/membership/board.ts; the parts here that only work things out
// are plain functions of the membership view, so they are tested without a browser.
import { useState } from "react";
import type { DragEvent, FormEvent, ReactNode } from "react";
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
import { POSITIONS, PROJECT_ROLES } from "./contracts";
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

function data(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}
const text = (form: FormData, key: string) => String(form.get(key) ?? "");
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
}: {
  view: View;
  saveAll: SaveAll;
  busy: boolean;
  /** The semester to open on; the one it is now when left out. */
  starting?: string;
}) {
  const [semester, setSemester] = useState(starting ?? view.firm.semester);
  const [unlocked, setUnlocked] = useState("");
  const [query, setQuery] = useState("");
  const [held, setHeld] = useState<Held | null>(null);
  const [over, setOver] = useState("");
  const [placing, setPlacing] = useState<(Held & { to: Place | null }) | null>(null);
  const [removing, setRemoving] = useState("");
  const [last, setLast] = useState<Last | null>(null);
  const { firm } = view;
  const manage = view.permissions.includes("projects.manage");
  // An earlier semester is a record: it opens as everyone reads it until someone asks to edit it.
  const earlier = isEarlier(semester, firm.semester);
  const editing = manage && (!earlier || unlocked === semester);
  const groups = positionGroups(firm, semester);
  // Someone placing people needs every position to drop on; a reader is shown the ones in use.
  const lanes = editing
    ? POSITIONS.map(
        (position) =>
          groups.find((group) => group.id === position.id) ?? { ...position, people: [] },
      )
    : groups;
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
  /** One position or one team: a card that lists its people and takes a drop. */
  const lane = (to: Place, title: string, rows: ReactNode[], foot?: ReactNode) => {
    const heading = `roster-${to.kind === "position" ? to.id : `project-${to.id}`}`;
    return (
      <section
        key={placeKey(to)}
        className="account-card board-lane"
        aria-labelledby={heading}
        {...target(to)}
      >
        <h3 id={heading}>{title}</h3>
        {rows.length > 0 ? (
          <ul className="overview-list" aria-labelledby={heading}>
            {rows}
          </ul>
        ) : (
          <p className="field-note board-empty">
            {to.kind === "position" ? "Nobody yet." : "No team yet."}
          </p>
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

  return (
    <>
      <div className="section-toolbar">
        <p>
          Who holds which position, and who is on which client&apos;s team.
          {manage ? "" : " Slice admins assign both."}
        </p>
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
      </div>
      {manage && !editing && (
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
              Drag a person onto a position or a team, or choose Place. Someone who is not listed
              has to be added under Members first.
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
          <section className="board-band" aria-labelledby="roster-positions">
            <h2 id="roster-positions">Positions</h2>
            {lanes.length === 0 && <p>Nobody has a position for {semester} yet.</p>}
            <div className="board-lanes">
              {lanes.map((group) =>
                lane(
                  { kind: "position", id: group.id },
                  group.name,
                  group.people.map((who) =>
                    row(
                      who,
                      { kind: "position", id: group.id },
                      group.name,
                      // Beside the buttons there is no room for an office, so it goes under the name.
                      editing && who.office,
                      !editing && who.office && <span className="field-note">{who.office}</span>,
                    ),
                  ),
                ),
              )}
            </div>
          </section>
          <section className="board-band" aria-labelledby="roster-teams">
            <h2 id="roster-teams">Client teams</h2>
            {projects.length === 0 && !editing && (
              <p>No client projects are listed for {semester} yet.</p>
            )}
            <div className="board-lanes">
              {projects.map((project) =>
                lane(
                  { kind: "project", id: project.id },
                  project.client,
                  project.team.map((who) =>
                    row(
                      who,
                      { kind: "project", id: project.id },
                      project.client,
                      null,
                      editing ? (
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
                        </select>
                      ) : (
                        <span className="field-note">{projectRoleName(who.role)}</span>
                      ),
                    ),
                  ),
                  editing && (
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
                ),
              )}
              {editing && (
                <form
                  className="account-card form-stack"
                  onSubmit={(event) => {
                    const form = data(event);
                    void saveAll([
                      { type: "project.save", client: text(form, "client"), semester, team: [] },
                    ]);
                    event.currentTarget.reset();
                  }}
                >
                  <fieldset disabled={busy}>
                    <legend>Add a client project</legend>
                    <label>
                      Client
                      <input name="client" required maxLength={80} list="roster-clients" />
                    </label>
                    <datalist id="roster-clients">
                      {offered.map((client) => (
                        <option key={client} value={client} />
                      ))}
                    </datalist>
                    <p className="field-note">
                      A project is one client&apos;s work for {semester}. Put its manager and
                      consultants on it once it is listed. The same client next semester is a new
                      project, so this semester&apos;s team stays on record.
                    </p>
                    <button className="primary-button" type="submit">
                      {busy ? "Saving…" : "Add project"}
                    </button>
                  </fieldset>
                </form>
              )}
            </div>
          </section>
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
