"use client";
// One person's page: who they are, their role and the apps of theirs the viewer can open. What
// only the person and Slice admins are told (phone, studies, skills) is shown to nobody else,
// because the server sends it to nobody else.
import { useCallback, useEffect, useState } from "react";
import type { View } from "../membership/contracts";
import {
  loadView,
  MembershipRequestError,
  type NeedsProfile,
} from "../membership/membership-client";
import { projectRoleName } from "../membership/roster";
import { positionLine } from "../membership/semester";
import { SignInCard } from "../membership/sign-in-card";
import { Avatar } from "./avatar";
import { profileFor, type Profile } from "./profile";

export type ProfileLoad =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "failed" }
  | { kind: "loaded"; view: View | NeedsProfile };

const STATUS: Record<NonNullable<Profile["status"]>, string> = {
  pending: "Pending approval",
  invited: "Invited",
  active: "Active",
  suspended: "Suspended",
};

function Apps({ profile }: { profile: Profile }) {
  const first = profile.name.split(" ")[0];
  return (
    <section className="account-card" aria-labelledby="profile-apps">
      <h2 id="profile-apps">{profile.isMe ? "Your apps" : "Apps"}</h2>
      {profile.apps.length === 0 ? (
        <p>
          {profile.isMe
            ? "You do not own an app yet."
            : `${first} does not own an app that you can open.`}
        </p>
      ) : (
        <ul className="overview-list">
          {profile.apps.map((app) => (
            <li key={app.id}>
              {app.href ? <a href={app.href}>{app.name}</a> : <span>{app.name}</span>}
              <span className="field-note">{app.made ? `Started it · ${app.note}` : app.note}</span>
            </li>
          ))}
        </ul>
      )}
      {!profile.isMe && profile.apps.length > 0 && (
        <p className="field-note">Only the apps you can open are listed.</p>
      )}
    </section>
  );
}

/** The skills a person owns that this viewer can open. Left out when there are none. */
function Skills({ profile }: { profile: Profile }) {
  if (profile.skills.length === 0) return null;
  return (
    <section className="account-card" aria-labelledby="profile-skills">
      <h2 id="profile-skills">{profile.isMe ? "Your skills" : "Skills"}</h2>
      <ul className="overview-list">
        {profile.skills.map((skill) => (
          <li key={skill.id}>
            {skill.href ? <a href={skill.href}>{skill.name}</a> : <span>{skill.name}</span>}
            <span className="field-note">
              {skill.made ? `Started it · ${skill.note}` : skill.note}
            </span>
          </li>
        ))}
      </ul>
      {!profile.isMe && <p className="field-note">Only the skills you can open are listed.</p>}
    </section>
  );
}

function About({ profile }: { profile: Profile }) {
  if (profile.rows.length === 0) return null;
  return (
    <section className="account-card" aria-labelledby="profile-about">
      <h2 id="profile-about">About</h2>
      <dl className="about-list">
        {profile.rows.map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd className={row.value ? undefined : "about-blank"}>{row.value || "Not added"}</dd>
          </div>
        ))}
      </dl>
      <p className="field-note">
        {profile.isMe
          ? "Other members see your name, your role and your apps. Only you and Slice admins see the rest."
          : profile.hasPrivate
            ? "Other members see the name, the role and the apps. Only this person and Slice admins see the rest."
            : "Other members see the name, the role and the apps. You see the email address because you manage members."}
      </p>
    </section>
  );
}

function AtSlice({ profile }: { profile: Profile }) {
  if (profile.positions.length + profile.projects.length === 0) return null;
  return (
    <section className="account-card" aria-labelledby="profile-at-slice">
      <h2 id="profile-at-slice">At Slice</h2>
      {profile.positions.length > 0 && (
        <>
          <h3>Positions</h3>
          <dl className="about-list">
            {profile.positions.map((held) => (
              <div key={`${held.semester}-${held.position}`}>
                <dt>{held.semester}</dt>
                <dd>{positionLine(held)}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {profile.projects.length > 0 && (
        <>
          <h3>Client projects</h3>
          <dl className="about-list">
            {profile.projects.map((project) => (
              <div key={project.id}>
                <dt>{project.semester}</dt>
                <dd>
                  {project.client}, {projectRoleName(project.role).toLowerCase()}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <p className="field-note">Slice admins assign positions and project teams.</p>
    </section>
  );
}

/** A loaded page for someone signed in, for the person whose ID is in the address. */
export function ProfileContent({ load, id }: { load: ProfileLoad; id: string }) {
  const view = load.kind === "loaded" && "me" in load.view ? load.view : null;
  const profile = view ? profileFor(view, id) : null;
  return (
    <>
      <nav className="guide-actions" aria-label="Profile page actions">
        <a className="guide-back" href="/">
          <span aria-hidden="true">←</span> Applications
        </a>
        {profile?.isMe && (
          <a className="secondary-button" href="/account#profile">
            Edit profile
          </a>
        )}
      </nav>
      {load.kind === "loading" && <p role="status">Loading the profile…</p>}
      {load.kind === "signed-out" && <SignInCard error={null} />}
      {load.kind === "failed" && (
        <section className="account-card">
          <h1>Profile</h1>
          <p className="notice error-notice" role="alert">
            This profile could not be loaded. Refresh the page to try again.
          </p>
        </section>
      )}
      {load.kind === "loaded" && !view && (
        <section className="account-card">
          <h1>Profile</h1>
          <p>Finish setting up your account to see people on Slice.</p>
          <a className="primary-button" href="/account">
            Go to your account
          </a>
        </section>
      )}
      {view && !profile && (
        <section className="account-card">
          <h1>Profile not available</h1>
          <p>
            You can see the profile of anyone in the member directory, of the owners of the apps you
            can open, and of the people on your project teams. This person is none of those, or is
            no longer a member.
          </p>
        </section>
      )}
      {profile && (
        <div className="profile-grid">
          <aside className="account-card profile-summary">
            <Avatar
              className="profile-avatar"
              name={profile.name}
              photo={profile.photo}
              size={64}
            />
            <h1>{profile.name}</h1>
            <p>{profile.title || "Slice Consulting"}</p>
            {profile.status && (
              <span className={`status-badge status-${profile.status}`}>
                {STATUS[profile.status]}
              </span>
            )}
          </aside>
          <div className="profile-sections">
            <Apps profile={profile} />
            <Skills profile={profile} />
            <AtSlice profile={profile} />
            <About profile={profile} />
          </div>
        </div>
      )}
    </>
  );
}

/** Loads the signed-in person's membership view and shows one person's profile from it. */
export function ProfileView({ id }: { id: string }) {
  const [load, setLoad] = useState<ProfileLoad>({ kind: "loading" });
  const read = useCallback(async () => {
    try {
      setLoad({ kind: "loaded", view: await loadView() });
    } catch (e) {
      setLoad(
        e instanceof MembershipRequestError && e.signedOut
          ? { kind: "signed-out" }
          : { kind: "failed" },
      );
    }
  }, []);
  useEffect(() => {
    void read();
  }, [read]);
  return <ProfileContent load={load} id={id} />;
}
