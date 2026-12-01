"use client";
// Positions and project teams: who is on the board and council, who manages and who consults, and
// which team works for which client, one semester at a time. Everyone with the member directory
// reads it; someone who may assign positions and teams changes it here too. The parts that only
// work things out are plain functions of the membership view, so they are tested without a browser.
import { useState } from "react";
import type { FormEvent } from "react";
import { OFFICE_POSITIONS, POSITIONS, PROJECT_ROLES } from "./contracts";
import type { PositionId, PositionView, ProjectRole, ProjectView, View } from "./contracts";
import type { Save } from "./editors";
import { nextSemester, positionLine, semesterOrder } from "./semester";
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
/**
 * A member as a choice in a list. Someone who is shown emails gets the email beside the name, as
 * an app's settings do, because many people can be waiting under the same placeholder name.
 */
const choice = (member: Listed) =>
  "email" in member ? `${member.name || "Member"} (${member.email})` : member.name || "Member";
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

export function Roster({
  view,
  save,
  busy,
  starting,
}: {
  view: View;
  save: Save;
  busy: boolean;
  /** The semester to open on; the one it is now when left out. */
  starting?: string;
}) {
  const [semester, setSemester] = useState(starting ?? view.firm.semester);
  const [position, setPosition] = useState<PositionId>("board");
  const [removing, setRemoving] = useState("");
  const manage = view.permissions.includes("projects.manage");
  const groups = positionGroups(view.firm, semester);
  const projects = view.firm.projects.filter((project) => project.semester === semester);
  const following = nextSemester(semester);
  const people = [...view.members].sort((a, b) => choice(a).localeCompare(choice(b)));
  const offered = earlierClients(view.firm, semester);
  // Someone with no name yet is listed by their email for a person who is shown emails, and as
  // "Member" for anyone else.
  const named = (memberId: string, name: string) => {
    const member = view.members.find((item) => item.id === memberId);
    return member ? shown(member) : name;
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
          <select value={semester} onChange={(event) => setSemester(event.target.value)}>
            {rosterSemesters(view.firm).map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="overview-grid roster">
        <section className="account-card" aria-labelledby="roster-positions">
          <h2 id="roster-positions">Positions</h2>
          {groups.length === 0 && <p>Nobody has a position for {semester} yet.</p>}
          {groups.map((group) => (
            <div key={group.id}>
              <h3 id={`roster-${group.id}`}>{group.name}</h3>
              <ul className="overview-list" aria-labelledby={`roster-${group.id}`}>
                {group.people.map((held) => (
                  <li key={held.memberId}>
                    <a href={profileUrl(held.memberId)}>{named(held.memberId, held.name)}</a>
                    <span className="roster-row-end">
                      {held.office && <span className="field-note">{held.office}</span>}
                      {manage && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={busy}
                          aria-label={`Remove ${named(held.memberId, held.name)} from ${group.name}`}
                          onClick={() =>
                            void save({
                              type: "position.remove",
                              memberId: held.memberId,
                              position: held.position,
                              semester,
                            })
                          }
                        >
                          Remove
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        {manage && (
          <form
            className="account-card form-stack"
            onSubmit={(event) => {
              const form = data(event);
              void save({
                type: "position.assign",
                memberId: text(form, "memberId"),
                position,
                office: text(form, "office"),
                semesters: form.has("following") ? [semester, following] : [semester],
              });
            }}
          >
            <fieldset disabled={busy}>
              <legend>Assign a position</legend>
              <label>
                Person
                <select name="memberId" required defaultValue="">
                  <option value="">Select a person</option>
                  {people.map((member) => (
                    <option key={member.id} value={member.id}>
                      {choice(member)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Position
                <select
                  name="position"
                  value={position}
                  onChange={(event) => setPosition(event.target.value as PositionId)}
                >
                  {POSITIONS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              {OFFICE_POSITIONS.includes(position) && (
                <label>
                  Office
                  <input name="office" maxLength={80} placeholder="Such as VP of Finance" />
                </label>
              )}
              <label className="check-label">
                <input type="checkbox" name="following" />
                <span>Also for {following}</span>
              </label>
              <p className="field-note">
                For {semester}. A position gives no access; access comes from the person&apos;s
                level and each app&apos;s settings. Someone who is not listed has to be added under
                Members first.
              </p>
              <button className="primary-button" type="submit">
                {busy ? "Saving…" : "Assign position"}
              </button>
            </fieldset>
          </form>
        )}
        {projects.map((project) => (
          <section
            key={project.id}
            className="account-card"
            aria-labelledby={`project-${project.id}`}
          >
            <h2 id={`project-${project.id}`}>{project.client}</h2>
            {!manage ? (
              <Team project={project} me={view.me.id} />
            ) : (
              <>
                {project.team.length === 0 && <p>No team yet.</p>}
                <ul className="overview-list">
                  {project.team.map((person) => (
                    <li key={person.memberId}>
                      <a href={profileUrl(person.memberId)}>
                        {named(person.memberId, person.name)}
                      </a>
                      <span className="roster-row-end">
                        <span className="field-note">{projectRoleName(person.role)}</span>
                        <button
                          type="button"
                          className="text-button"
                          disabled={busy}
                          aria-label={`Remove ${named(person.memberId, person.name)} from ${project.client}`}
                          onClick={() =>
                            void save({
                              type: "project.save",
                              id: project.id,
                              client: project.client,
                              semester: project.semester,
                              team: project.team
                                .filter((other) => other.memberId !== person.memberId)
                                .map(({ memberId, role }) => ({ memberId, role })),
                            })
                          }
                        >
                          Remove
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
                <form
                  className="form-stack roster-add"
                  aria-label={`Add to ${project.client}`}
                  onSubmit={(event) => {
                    const form = data(event);
                    void save({
                      type: "project.save",
                      id: project.id,
                      client: project.client,
                      semester: project.semester,
                      team: [
                        ...project.team.map(({ memberId, role }) => ({ memberId, role })),
                        {
                          memberId: text(form, "memberId"),
                          role: text(form, "role") as ProjectRole,
                        },
                      ],
                    });
                  }}
                >
                  <fieldset disabled={busy}>
                    <div className="field-pair">
                      <label>
                        Person
                        <select name="memberId" required defaultValue="">
                          <option value="">Select a person</option>
                          {people
                            .filter(
                              (member) =>
                                !project.team.some((person) => person.memberId === member.id),
                            )
                            .map((member) => (
                              <option key={member.id} value={member.id}>
                                {choice(member)}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        On the team as
                        <select
                          name="role"
                          // The first person on a team is usually its manager.
                          defaultValue={
                            project.team.some((person) => person.role === "pm")
                              ? "consultant"
                              : "pm"
                          }
                          key={project.team.length}
                        >
                          {PROJECT_ROLES.map((role) => (
                            <option key={role.id} value={role.id}>
                              {role.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="roster-actions">
                      <button className="secondary-button" type="submit">
                        Add to team
                      </button>
                      {removing === project.id ? (
                        <>
                          <button
                            className="secondary-button danger-button"
                            type="button"
                            onClick={() => void save({ type: "project.remove", id: project.id })}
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
                          onClick={() => setRemoving(project.id)}
                        >
                          Remove project
                        </button>
                      )}
                    </div>
                  </fieldset>
                </form>
              </>
            )}
          </section>
        ))}
        {projects.length === 0 && !manage && (
          <section className="account-card" aria-labelledby="roster-no-projects">
            <h2 id="roster-no-projects">Client projects</h2>
            <p>No client projects are listed for {semester} yet.</p>
          </section>
        )}
        {manage && (
          <form
            className="account-card form-stack"
            onSubmit={(event) => {
              const form = data(event);
              void save({
                type: "project.save",
                client: text(form, "client"),
                semester,
                team: [],
              });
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
                A project is one client&apos;s work for {semester}. Add its manager and consultants
                once it is listed. The same client next semester is a new project, so this
                semester&apos;s team stays on record.
              </p>
              <button className="primary-button" type="submit">
                {busy ? "Saving…" : "Add project"}
              </button>
            </fieldset>
          </form>
        )}
      </div>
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
