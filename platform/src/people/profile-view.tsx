"use client";
// One person's page: who they are, their role, what they said about themselves and the apps of
// theirs the viewer can open. What they said is asked for once the viewer is known to be told
// about them; the phone number is shown only where the server sent it, which is to the person and
// to Slice admins.
import { useCallback, useEffect, useState } from "react";
import type { PersonAbout, View } from "../membership/contracts";
import {
  loadPerson,
  loadView,
  MembershipRequestError,
  type NeedsProfile,
} from "../membership/membership-client";
import { projectRoleName } from "../membership/roster";
import { positionLine } from "../membership/semester";
import { profileParts, studiesLine } from "../membership/profile-facts";
import { SignInCard } from "../membership/sign-in-card";
import { AboutCard, ExperienceCard, GoodAtCard, ReachCard, StudiesCard } from "./about-cards";
import { Avatar } from "./avatar";
import { profileFor, type Profile } from "./profile";

/** What the person said about themselves, once asked for. */
export type AboutLoad =
  { kind: "loading" } | { kind: "failed" } | { kind: "ready"; about: PersonAbout };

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
export function ProfileContent({
  load,
  id,
  about = { kind: "loading" },
}: {
  load: ProfileLoad;
  id: string;
  about?: AboutLoad;
}) {
  const view = load.kind === "loaded" && "me" in load.view ? load.view : null;
  const profile = view ? profileFor(view, id) : null;
  const details = about.kind === "ready" ? about.about.details : null;
  const studies = details ? studiesLine(details) : "";
  const blank =
    profile?.isMe &&
    about.kind === "ready" &&
    profileParts(details ?? undefined).every((part) => !part.filled);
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
              size={72}
            />
            <h1>{profile.name}</h1>
            <p>{profile.title || "Slice Consulting"}</p>
            {studies && <p className="field-note">{studies}</p>}
            {details?.joinedSemester && (
              <p className="field-note">Joined Slice in {details.joinedSemester}</p>
            )}
            {profile.memberSince && (
              <p className="field-note">On Slice OS since {profile.memberSince}</p>
            )}
            {profile.status && (
              <span className={`status-badge status-${profile.status}`}>
                {STATUS[profile.status]}
              </span>
            )}
          </aside>
          <div className="profile-sections">
            {about.kind === "loading" && (
              <p role="status">Loading what {profile.isMe ? "you" : "they"} said…</p>
            )}
            {about.kind === "failed" && (
              <p className="notice error-notice" role="alert">
                The rest of this profile could not be loaded. Refresh the page to try again.
              </p>
            )}
            {blank && (
              <section className="account-card">
                <h2>Your profile is empty</h2>
                <p>
                  Add a few lines about yourself, your experience and your studies, so other members
                  know who you are.
                </p>
                <a className="primary-button" href="/account#profile">
                  Fill in your profile
                </a>
              </section>
            )}
            <AboutCard details={details} />
            <ExperienceCard details={details} />
            <StudiesCard details={details} />
            <GoodAtCard details={details} />
            <AtSlice profile={profile} />
            <Apps profile={profile} />
            <Skills profile={profile} />
            <ReachCard details={details} email={profile.email} />
            {about.kind === "ready" && !profile.isMe && (
              <p className="field-note">
                {about.about.whole
                  ? "You are shown the phone number because you are a Slice admin. Other members are not."
                  : profile.email
                    ? "You are shown the email address because you manage members. Phone numbers are shown only to the person and Slice admins."
                    : "Members choose what to say here. Phone numbers and email addresses are not shown."}
              </p>
            )}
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
  // What they said is asked for only once this viewer is known to be told about the person, so a
  // page for someone they were told nothing about asks the server nothing more.
  const [about, setAbout] = useState<AboutLoad>({ kind: "loading" });
  const known = load.kind === "loaded" && "me" in load.view && profileFor(load.view, id) !== null;
  useEffect(() => {
    if (!known) return;
    let current = true;
    loadPerson(id).then(
      (answer) => current && setAbout({ kind: "ready", about: answer }),
      () => current && setAbout({ kind: "failed" }),
    );
    return () => {
      current = false;
    };
  }, [known, id]);
  return <ProfileContent load={load} id={id} about={about} />;
}
