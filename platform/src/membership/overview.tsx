"use client";
// The top of a person's account: who they are on Slice, their semester, a few numbers, the apps
// they run and what they did lately. It shows only what Slice already knows. What they said about
// themselves is on their profile, one tab over, and is not repeated here.
// Kept as plain functions of the membership view so each part can be tested without a browser.
import { browse } from "../lib/app-sections";
import { tilesFor } from "../lib/app-tiles";
import { apps as builtIn, getAppUrl } from "../lib/apps";
import { Avatar } from "../people/avatar";
import { profileUrl } from "../people/owners";
import { organizationRole } from "./access-summary";
import type { OwnAction, View } from "./contracts";
import { profileParts } from "./profile-facts";
import { projectsOf, Team } from "./roster";
import { assignedRole } from "./semester";
import { APP_ANALYTICS_FROM } from "../usage/since";
import type { AppUse } from "../usage/usage";

/** The numbers under the top of the overview that Slice knows as soon as the page has loaded. */
export function overviewStats(view: View): { label: string; value: string }[] {
  const [all, yours] = browse(tilesFor(view));
  return [
    { label: "Apps you can open", value: String(all.tiles.length) },
    { label: "Apps you own", value: String(yours.tiles.length) },
    { label: "Projects you have been on", value: String(projectsOf(view.firm, view.me.id).length) },
  ];
}

/** When a person joined Slice OS, such as "Sep 2025". */
export const memberSince = (joinedAt: string) =>
  new Date(joinedAt).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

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
  "memberapp.open": (what) => `Changed whether ${what} has pages open to people outside Slice`,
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

const day = (at: string) =>
  new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/**
 * A person's own actions as the overview lists them: the same thing done to the same thing several
 * times running on one day is one line that says how many times. A profile filled in a part at a
 * time is then one line, not ten.
 */
export function foldedActivity(items: readonly OwnAction[]): (OwnAction & { times: number })[] {
  const lines: (OwnAction & { times: number })[] = [];
  for (const item of items) {
    const last = lines.at(-1);
    if (
      last &&
      last.action === item.action &&
      last.targetId === item.targetId &&
      day(last.at) === day(item.at)
    )
      last.times += 1;
    else lines.push({ ...item, times: 1 });
  }
  return lines;
}

export type ActivityLoad =
  { kind: "loading" } | { kind: "error" } | { kind: "ready"; items: OwnAction[]; usage?: AppUse[] };

/** How many days of app use the overview adds up. */
export const USAGE_DAYS = 30;
/** The first day an app's owners and editors are shown its use, as a person reads a date. */
const ANALYTICS_FROM = new Date(`${APP_ANALYTICS_FROM}T12:00:00Z`).toLocaleDateString("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
/** A length of time in words a person would say: "under a minute", "45 min", "1 hr 20 min". */
export function timeSpent(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return "under a minute";
  const hours = Math.floor(minutes / 60);
  if (hours < 1) return `${minutes} min`;
  return minutes % 60 === 0 ? `${hours} hr` : `${hours} hr ${minutes % 60} min`;
}
const TIME_IN_APPS = `Time in apps, last ${USAGE_DAYS} days`;
/** The number about a person's own use of apps; a dash until it has loaded. */
export function usageStats(usage: AppUse[] | null): { label: string; value: string }[] {
  if (!usage) return [{ label: TIME_IN_APPS, value: "–" }];
  const seconds = usage.reduce((sum, app) => sum + app.seconds, 0);
  return [
    {
      label: TIME_IN_APPS,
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
  editHref,
  rosterHref,
}: {
  view: View;
  activity: ActivityLoad;
  /** Where the person changes what they said about themselves. */
  editHref: string;
  /** Where everyone's positions and teams are listed, for someone who is shown them. */
  rosterHref?: string;
}) {
  const yours = browse(tilesFor(view))[1].tiles;
  const { semester } = view.firm;
  const me = view.me;
  const role = assignedRole(me.positions, semester);
  const teams = projectsOf(view.firm, me.id).filter((project) => project.semester === semester);
  const usage = activity.kind === "ready" ? (activity.usage ?? []) : null;
  const parts = profileParts(me.details);
  const missing = parts.filter((part) => !part.filled).map((part) => part.name);
  return (
    <div className="overview">
      <section className="account-card overview-head" aria-labelledby="overview-you">
        <Avatar className="profile-avatar" name={me.name} photo={me.photo} size={72} />
        <div className="overview-who">
          <h2 id="overview-you">{me.name || "Your account"}</h2>
          <p>{role || me.title || "Slice Consulting"}</p>
          <p className="overview-meta">
            <strong aria-label="Your organization role">
              {organizationRole(me, view.permissions)}
            </strong>
            <span>On Slice OS since {memberSince(me.joinedAt)}</span>
          </p>
          {missing.length > 0 && me.status !== "suspended" && (
            <p className="field-note">
              {parts.length - missing.length} of {parts.length} parts of your profile are filled in.
              Still to add: {missing.join(", ")}.
            </p>
          )}
        </div>
        <div className="overview-actions">
          <a className="secondary-button" href={editHref}>
            {missing.length > 0 ? "Finish your profile" : "Edit profile"}
          </a>
          <a className="secondary-button" href={profileUrl(me.id)}>
            See your page
          </a>
        </div>
      </section>
      <dl className="stat-grid">
        {[...overviewStats(view), ...usageStats(usage)].map((stat) => (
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
          {rosterHref && (
            <a className="secondary-button" href={rosterHref}>
              See all positions and projects
            </a>
          )}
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
            The last {USAGE_DAYS} days. You see all of it. The owners and editors of an app, and
            Slice&apos;s admins, see your use of that app, counted from {ANALYTICS_FROM}, and how
            often each of its screens was shown to everyone together. Time is counted while an app
            is open in front of you and you are using it.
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
              {foldedActivity(activity.items).map((item) => (
                <li key={item.id}>
                  <span>
                    {actionLine(item, view)}
                    {item.times > 1 ? `, ${item.times} times` : ""}
                  </span>
                  <time className="field-note" dateTime={item.at}>
                    {day(item.at)}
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
