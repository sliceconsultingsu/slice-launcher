"use client";
// The first tab of a person's account: what they have on Slice at a glance, what they said about
// themselves, the apps they run and what they did lately. It shows only what Slice already knows.
// Kept as plain functions of the membership view so each part can be tested without a browser.
import { browse } from "../lib/app-sections";
import { tilesFor } from "../lib/app-popup-state";
import { apps as builtIn, getAppUrl } from "../lib/apps";
import type { MemberDetails, OwnAction, View } from "./contracts";
import { projectsOf, Team } from "./roster";
import { assignedRole } from "./semester";
import type { AppUse } from "../usage/usage";

/** The numbers across the top of the overview. */
export function overviewStats(view: View): { label: string; value: string }[] {
  const [all, yours, , shared] = browse(tilesFor(view));
  return [
    { label: "Apps you can open", value: String(all.tiles.length) },
    { label: "Apps you own", value: String(yours.tiles.length) },
    { label: "Shared with you", value: String(shared.tiles.length) },
    { label: "Projects you have been on", value: String(projectsOf(view.firm, view.me.id).length) },
    {
      label: "Member since",
      value: new Date(view.me.joinedAt).toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
    },
  ];
}

/**
 * What is known about a person, as label and value; a blank value was never filled in. Their role
 * is the position Slice assigned them for `semester` where it has, and what they wrote otherwise.
 */
export function aboutRows(me: View["me"], semester = ""): { label: string; value: string }[] {
  const said: Partial<MemberDetails> = me.details ?? {};
  return [
    { label: "Role", value: assignedRole(me.positions, semester) || me.title },
    { label: "Email", value: me.email },
    { label: "Phone", value: said.phone ?? "" },
    { label: "University", value: said.university ?? "" },
    { label: "School", value: said.school ?? "" },
    { label: "Major", value: said.major ?? "" },
    { label: "Year", value: said.year ?? "" },
    { label: "Joined the firm", value: said.joinedSemester ?? "" },
    { label: "Graduates", value: said.graduationSemester ?? "" },
    { label: "Skills", value: (said.skills ?? []).join(", ") },
  ];
}

const DID: Record<string, (what: string) => string> = {
  "profile.update": () => "Updated your profile",
  "profile.photo": () => "Changed your picture",
  "app.update": (what) => `Changed the settings of ${what}`,
  "memberapp.create": (what) => `Started ${what}`,
  "memberapp.publish": (what) => `Published a version of ${what}`,
  "memberapp.preview": (what) => `Chose which version of ${what} you are shown`,
  "memberapp.live": (what) => `Changed what is live for ${what}`,
  "memberapp.tools": (what) => `Approved the AI tools of ${what}`,
  "memberapp.history": (what) => `Changed what ${what} is told about people`,
  "memberapp.model": (what) => `Changed whether ${what} may ask an outside model`,
  "memberapp.delete": () => "Deleted an app",
  "skill.add": (what) => `Changed whether your AI can read ${what}`,
  "member.add": () => "Added a member",
  "member.update": () => "Changed a member's access",
  "member.remove": () => "Removed a member",
  "level.save": () => "Saved an access level",
  "position.assign": () => "Assigned a position",
  "position.remove": () => "Took a position away",
  "project.save": () => "Saved a project team",
  "project.remove": () => "Removed a project",
};

/** One of the person's own actions, in words. An app that is gone is "an app". */
export function actionLine(item: Pick<OwnAction, "action" | "targetId">, view: View): string {
  const told = view.apps.find((app) => app.id === item.targetId);
  const what =
    told?.member?.name ?? builtIn.find((app) => app.id === item.targetId)?.name ?? "an app";
  return (DID[item.action] ?? (() => item.action.replaceAll(".", " ")))(what);
}

export type ActivityLoad =
  { kind: "loading" } | { kind: "error" } | { kind: "ready"; items: OwnAction[]; usage?: AppUse[] };

/** How many days of app use the overview adds up. */
export const USAGE_DAYS = 30;
/** A length of time in words a person would say: "under a minute", "45 min", "1 hr 20 min". */
export function timeSpent(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return "under a minute";
  const hours = Math.floor(minutes / 60);
  if (hours < 1) return `${minutes} min`;
  return minutes % 60 === 0 ? `${hours} hr` : `${hours} hr ${minutes % 60} min`;
}
/** The two numbers about a person's own use of apps, once it has loaded. */
export function usageStats(usage: AppUse[]): { label: string; value: string }[] {
  const seconds = usage.reduce((sum, app) => sum + app.seconds, 0);
  return [
    { label: `Apps used, last ${USAGE_DAYS} days`, value: String(usage.length) },
    {
      label: `Time in apps, last ${USAGE_DAYS} days`,
      value: seconds < 60 ? (usage.length ? "under 1 min" : "0 min") : timeSpent(seconds),
    },
  ];
}
/** What an app is called, for a line about using it; an app that is gone is "An app". */
export function usedAppName(appId: string, view: View): string {
  return (
    view.apps.find((app) => app.id === appId)?.member?.name ??
    builtIn.find((app) => app.id === appId)?.name ??
    "An app that is gone"
  );
}

export function Overview({
  view,
  activity,
  onEdit,
  onRoster,
}: {
  view: View;
  activity: ActivityLoad;
  /** Opens the tab where the person changes what they said about themselves. */
  onEdit: () => void;
  /** Opens the tab that lists everyone's positions and teams, for someone who is shown it. */
  onRoster?: () => void;
}) {
  const yours = browse(tilesFor(view))[1].tiles;
  const { semester } = view.firm;
  const about = aboutRows(view.me, semester);
  const role = assignedRole(view.me.positions, semester);
  const teams = projectsOf(view.firm, view.me.id).filter(
    (project) => project.semester === semester,
  );
  const usage = activity.kind === "ready" ? (activity.usage ?? []) : null;
  const missing = about.filter((row) => !row.value).length;
  return (
    <div className="overview">
      <dl className="stat-grid">
        {[...overviewStats(view), ...(usage ? usageStats(usage) : [])].map((stat) => (
          <div key={stat.label} className="account-card stat-tile">
            <dt>{stat.label}</dt>
            <dd>{stat.value}</dd>
          </div>
        ))}
      </dl>
      <div className="overview-grid">
        <section className="account-card" aria-labelledby="overview-semester">
          <h2 id="overview-semester">{semester} at Slice</h2>
          <dl className="about-list">
            <div>
              <dt>Position</dt>
              <dd className={role ? undefined : "about-blank"}>{role || "Not assigned"}</dd>
            </div>
          </dl>
          {teams.length === 0 ? (
            <p>You are not on a project team for {semester}.</p>
          ) : (
            teams.map((project) => (
              <div key={project.id}>
                <h3>{project.client}</h3>
                <Team project={project} me={view.me.id} />
              </div>
            ))
          )}
          <p className="field-note">Slice admins assign positions and project teams.</p>
          {onRoster && (
            <button type="button" className="secondary-button" onClick={onRoster}>
              See all positions and projects
            </button>
          )}
        </section>
        <section className="account-card" aria-labelledby="overview-about">
          <h2 id="overview-about">About you</h2>
          <dl className="about-list">
            {about.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd className={row.value ? undefined : "about-blank"}>
                  {row.value || "Not added"}
                </dd>
              </div>
            ))}
          </dl>
          <p className="field-note">
            Only you and Slice admins can see your phone, studies and skills.
          </p>
          <button type="button" className="secondary-button" onClick={onEdit}>
            {missing > 0 ? "Add your details" : "Edit profile"}
          </button>
        </section>
        <section className="account-card" aria-labelledby="overview-apps">
          <h2 id="overview-apps">Your apps</h2>
          {yours.length === 0 ? (
            <p>
              You do not own an app yet. Press the plus button on <a href="/">Applications</a> to
              start one.
            </p>
          ) : (
            <ul className="overview-list">
              {yours.map(({ app, href, standing, isPrivate }) => (
                <li key={app.id}>
                  <a href={href === undefined ? getAppUrl(app) : (href ?? "/")}>{app.name}</a>
                  <span className="field-note">
                    {standing ?? (isPrivate ? "Private" : "Public")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="account-card" aria-labelledby="overview-usage">
          <h2 id="overview-usage">Your app use</h2>
          {usage === null ? (
            <p role="status">
              {activity.kind === "loading"
                ? "Loading your app use…"
                : "Your app use could not be loaded. Refresh to try again."}
            </p>
          ) : usage.length === 0 ? (
            <p>Nothing in the last {USAGE_DAYS} days. Apps you open are counted here.</p>
          ) : (
            <ul className="overview-list">
              {usage.map((app) => (
                <li key={app.appId}>
                  <span>{usedAppName(app.appId, view)}</span>
                  <span className="field-note">
                    {app.opens === 1 ? "Used once" : `Used ${app.opens} times`},{" "}
                    {timeSpent(app.seconds)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="field-note">
            The last {USAGE_DAYS} days. Only you can see this. Time is counted while an app is open
            in front of you and you are using it.
          </p>
        </section>
        <section className="account-card" aria-labelledby="overview-activity">
          <h2 id="overview-activity">Your activity</h2>
          {activity.kind === "loading" ? (
            <p role="status">Loading your activity…</p>
          ) : activity.kind === "error" ? (
            <p>Your activity could not be loaded. Refresh to try again.</p>
          ) : activity.items.length === 0 ? (
            <p>Nothing yet. What you change on Slice is listed here.</p>
          ) : (
            <ol className="overview-list">
              {activity.items.map((item) => (
                <li key={item.id}>
                  <span>{actionLine(item, view)}</span>
                  <time className="field-note" dateTime={item.at}>
                    {new Date(item.at).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    })}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

/** The AI connections tab's way to the page that explains connecting and building. */
export function BuildWithAiCard() {
  return (
    <section className="account-card" aria-labelledby="build-with-ai-title">
      <h2 id="build-with-ai-title">Build with AI</h2>
      <p>Connect your own AI once, then have it build apps for you on Slice.</p>
      <ul className="overview-list">
        <li>
          <a href="/connect-ai#connect">Connect your AI</a>
          <span className="field-note">The one-line message that walks it through</span>
        </li>
        <li>
          <a href="/connect-ai#make-an-app">Build with your AI</a>
          <span className="field-note">Start an app and hand it over</span>
        </li>
      </ul>
    </section>
  );
}
