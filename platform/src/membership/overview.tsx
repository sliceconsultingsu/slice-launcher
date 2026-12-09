"use client";
// The top of a person's account: who they are on Slice, their semester, a few numbers, the apps
// they run and what they did lately. It shows only what Slice already knows. What they said about
// themselves is on their profile, one tab over, and is not repeated here.
// Kept as plain functions of the membership view so each part can be tested without a browser.
import { useState, type ReactNode } from "react";
import { browse } from "../lib/app-sections";
import { tilesFor } from "../lib/app-tiles";
import { apps as builtIn, getAppUrl } from "../lib/apps";
import { Avatar } from "../people/avatar";
import { profileUrl } from "../people/owners";
import { organizationRole } from "./access-summary";
import { OWN_ACTIVITY } from "./contracts";
import type { OwnAction, View } from "./contracts";
import { profileParts } from "./profile-facts";
import { projectRoleName, projectsOf, teamInOrder } from "./roster";
import { assignedRole } from "./semester";
import { APP_ANALYTICS_FROM } from "../usage/since";
import type { AppTrend, AppTrends, AppUse, DayUse } from "../usage/usage";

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
  "memberapp.files": (what) => `Changed whether ${what} is offered in Files`,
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

/** What an app is called now, or null when the person is no longer told about it. */
const appName = (appId: string, view: View): string | null =>
  view.apps.find((app) => app.id === appId)?.member?.name ??
  builtIn.find((app) => app.id === appId)?.name ??
  null;

/** One of the person's own actions, in words. An app that is gone is "an app". */
export function actionLine(item: Pick<OwnAction, "action" | "targetId">, view: View): string {
  const what = appName(item.targetId, view) ?? "an app";
  return (DID[item.action] ?? (() => item.action.replaceAll(".", " ")))(what);
}

const day = (at: string) =>
  new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** The same thing done to several apps on one day, said once with every app's name. */
const DID_TO_SEVERAL: Record<string, (apps: string) => string> = {
  "app.update": (apps) => `Changed the settings of ${apps}`,
  "memberapp.create": (apps) => `Started ${apps}`,
  "memberapp.publish": (apps) => `Published versions of ${apps}`,
  "memberapp.live": (apps) => `Changed what is live for ${apps}`,
};
/** Giving and taking away positions is one kind of work: placing people. */
const PLACING = new Set(["position.assign", "position.remove"]);
const inWords = new Intl.ListFormat("en-US", { style: "long", type: "conjunction" });
const times = (line: string, count: number) => (count > 1 ? `${line}, ${count} times` : line);

/** One day of a person's own actions, each kind of thing said once. */
export interface ActivityDay {
  /** The day as it is shown, such as "Dec 7". */
  day: string;
  /** When the latest of them was done. */
  at: string;
  lines: string[];
}

/**
 * A person's own actions as the overview lists them: by day, newest first, and within a day each
 * kind of thing once, saying how many times or to which apps. Twelve people placed is then one
 * line, not twelve. When as many actions arrive as are ever sent, the oldest day may be cut
 * short, so it is left out unless it is the only one.
 */
export function activityByDay(
  items: readonly OwnAction[],
  view: View,
  most = OWN_ACTIVITY,
): ActivityDay[] {
  const days: { day: string; at: string; items: OwnAction[] }[] = [];
  for (const item of items) {
    const on = day(item.at);
    const last = days.at(-1);
    if (last?.day === on) last.items.push(item);
    else days.push({ day: on, at: item.at, items: [item] });
  }
  if (items.length >= most && days.length > 1) days.pop();
  return days.map(({ day: on, at, items: done }) => {
    // Each kind of thing, in the order it was first met, which is newest first.
    const kinds = new Map<string, OwnAction[]>();
    for (const item of done) {
      const kind = PLACING.has(item.action)
        ? "placing"
        : DID_TO_SEVERAL[item.action]
          ? item.action
          : actionLine(item, view);
      kinds.set(kind, [...(kinds.get(kind) ?? []), item]);
    }
    const lines = [...kinds].map(([kind, same]) => {
      if (kind === "placing")
        return same.length > 1
          ? `Changed positions, ${same.length} times`
          : actionLine(same[0]!, view);
      const several = DID_TO_SEVERAL[kind];
      const targets = [...new Set(same.map((item) => item.targetId))];
      if (!several || targets.length === 1) return times(actionLine(same[0]!, view), same.length);
      const names = targets.map((id) => appName(id, view));
      const gone = names.filter((name) => name === null).length;
      return several(
        inWords.format([
          ...names.filter((name) => name !== null),
          ...(gone === 0
            ? []
            : [gone === 1 ? "an app that is gone" : `${gone} apps that are gone`]),
        ]),
      );
    });
    return { day: on, at, lines };
  });
}
/** How many lines of activity are shown before the rest is folded away. */
export const SHOWN_ACTIVITY = 10;

export type ActivityLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | {
      kind: "ready";
      items: OwnAction[];
      usage?: AppUse[];
      /** The same use added up for each day it happened. */
      days?: DayUse[];
      /** How many people used each app the person owns. */
      trends?: AppTrends;
    };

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
/** What an app is called, for a line about using it; an app that is gone is "An app". */
export function usedAppName(appId: string, view: View): string {
  return appName(appId, view) ?? "An app that is gone";
}
const uses = (opens: number) => (opens === 1 ? "1 use" : `${opens} uses`);
/** How long a person spent in apps altogether, as the overview's one large number. */
export function totalTime(usage: readonly AppUse[]): string {
  const seconds = usage.reduce((sum, app) => sum + app.seconds, 0);
  return seconds < 60 ? "Under 1 min" : timeSpent(seconds);
}

/** One line of a person's use of apps: an app, or every app that is gone together. */
export interface UsageRow {
  key: string;
  name: string;
  opens: number;
  seconds: number;
}
/**
 * A person's use of apps as the overview lists it, most time first. Apps that are gone have no
 * name to tell them apart by, so they are one line that says how many.
 */
export function usageRows(usage: readonly AppUse[], view: View): UsageRow[] {
  const rows: UsageRow[] = [];
  const gone = { key: "gone", name: "", opens: 0, seconds: 0, apps: 0 };
  for (const app of usage) {
    const name = appName(app.appId, view);
    if (name === null) {
      gone.apps += 1;
      gone.opens += app.opens;
      gone.seconds += app.seconds;
    } else rows.push({ key: app.appId, name, opens: app.opens, seconds: app.seconds });
  }
  if (gone.apps > 0)
    rows.push({
      key: gone.key,
      name: gone.apps === 1 ? "An app that is gone" : `${gone.apps} apps that are gone`,
      opens: gone.opens,
      seconds: gone.seconds,
    });
  return rows.sort((a, b) => b.seconds - a.seconds || b.opens - a.opens);
}
/** How many apps the overview lists with a bar each before the rest is folded away. */
export const SHOWN_APPS = 5;

const DAY = 86400_000;
/** Today as app use is kept: the date in UTC, as YYYY-MM-DD. */
export const todayUtc = (now = new Date()) => now.toISOString().slice(0, 10);
/** Each day from one to another, both included, oldest first, as YYYY-MM-DD. */
export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let at = Date.parse(`${from}T00:00:00Z`); at <= Date.parse(`${to}T00:00:00Z`); at += DAY)
    days.push(new Date(at).toISOString().slice(0, 10));
  return days;
}
/** The last `count` days through today, oldest first. */
export const lastDays = (today: string, count = USAGE_DAYS) =>
  daysBetween(
    new Date(Date.parse(`${today}T00:00:00Z`) - (count - 1) * DAY).toISOString().slice(0, 10),
    today,
  );
/** A day as a person reads it, such as "Dec 7". */
const shortDay = (on: string) =>
  new Date(`${on}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** A day with its weekday, such as "Tue, Dec 2", for the numbers shown over a chart. */
const weekDay = (on: string) =>
  new Date(`${on}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/**
 * The numbers for one point of a chart, shown over it while a pointer or the arrow keys are on
 * it. `where` is how far along the chart the point is, from 0 to 1. Near either end it hangs to
 * the inside, so it stays within the card.
 */
function ChartTip({
  where,
  side = where < 0.2 ? "start" : where > 0.8 ? "end" : "middle",
  children,
}: {
  where: number;
  side?: "start" | "middle" | "end";
  children: ReactNode;
}) {
  return (
    <span
      className="chart-tip"
      data-side={side}
      style={{ left: `${(where * 100).toFixed(2)}%` }}
      role="status"
    >
      {children}
    </span>
  );
}

const BAR = { step: 10, width: 7, height: 64 };
/**
 * A person's time in apps on each of the last days, a bar a day. A day with none has no bar.
 * Drawn here, with no chart library: thirty rectangles. Pointing at a day, tapping it, or moving
 * to it with the arrow keys shows that day's numbers over it.
 */
export function DayBars({
  days,
  today,
  startingAt = null,
}: {
  days: readonly DayUse[];
  today: string;
  /** The day whose numbers start shown, counted from the oldest, which only a test asks for. */
  startingAt?: number | null;
}) {
  const [at, setAt] = useState<number | null>(startingAt);
  const all = lastDays(today).map(
    (on) => days.find((item) => item.day === on) ?? { day: on, opens: 0, seconds: 0 },
  );
  const most = all.reduce((top, item) => (item.seconds > top.seconds ? item : top), all[0]!);
  // With no time on any day there is nothing to draw, and an empty chart would say otherwise.
  if (most.seconds === 0) return null;
  const shown = at === null ? undefined : all[at];
  // The arrow keys start from the newest day going left and from the oldest going right.
  const move = (by: number) =>
    setAt((was) => Math.min(Math.max((was ?? (by > 0 ? -1 : all.length)) + by, 0), all.length - 1));
  return (
    <figure
      className="use-days"
      // The chart can be reached with the keyboard so its numbers are not for a pointer only.
      tabIndex={0}
      aria-label="Your time in apps by day. The left and right arrow keys read each day."
      onKeyDown={(event) => {
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          move(event.key === "ArrowRight" ? 1 : -1);
        } else if (event.key === "Escape") setAt(null);
      }}
      onBlur={() => setAt(null)}
      // A finger has no hover: a tapped day stays shown until something else is tapped.
      onPointerLeave={(event) => event.pointerType === "mouse" && setAt(null)}
    >
      {shown && at !== null && (
        <ChartTip where={(at + 0.5) / all.length}>
          <strong>{weekDay(shown.day)}</strong>
          <span>
            {shown.seconds > 0 || shown.opens > 0
              ? `${timeSpent(shown.seconds)} · ${uses(shown.opens)}`
              : "No app use"}
          </span>
        </ChartTip>
      )}
      <svg
        viewBox={`0 0 ${all.length * BAR.step} ${BAR.height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Your time in apps on each of the last ${all.length} days. The most was on ${shortDay(most.day)}: ${timeSpent(most.seconds)}.`}
      >
        {all.map((item, index) => {
          // A day with any use is tall enough to be seen beside the longest one.
          const tall =
            item.seconds > 0 ? Math.max((item.seconds / most.seconds) * (BAR.height - 2), 2) : 0;
          return (
            <g key={item.day} className={index === at ? "on" : undefined}>
              {/* The whole height of the day answers a pointer, so a short bar is easy to hit. */}
              <rect
                className="use-hit"
                x={index * BAR.step}
                y={0}
                width={BAR.step}
                height={BAR.height}
                onPointerEnter={() => setAt(index)}
                onPointerDown={() => setAt(index)}
              />
              {tall > 0 && (
                <rect
                  className="use-bar"
                  x={index * BAR.step + (BAR.step - BAR.width) / 2}
                  y={BAR.height - tall}
                  width={BAR.width}
                  height={tall}
                />
              )}
            </g>
          );
        })}
      </svg>
      <figcaption>
        <span>{shortDay(all[0]!.day)}</span>
        <span>Today</span>
      </figcaption>
    </figure>
  );
}

const people = (count: number) =>
  count === 0 ? "No one yet" : count === 1 ? "1 person" : `${count} people`;

const SPARK = { width: 72, height: 20 };
/**
 * How many people used an app each day, as a small line. Nothing where there is under two days.
 * Pointing at it shows the day under the pointer and how many people that was.
 */
export function Spark({
  trend,
  from,
  today,
  startingAt = null,
}: {
  trend: AppTrend;
  from: string;
  today: string;
  /** The day whose number starts shown, counted from the first, which only a test asks for. */
  startingAt?: number | null;
}) {
  const [at, setAt] = useState<number | null>(startingAt);
  const days = daysBetween(from, today);
  if (days.length < 2 || trend.people === 0) return null;
  const counts = days.map((on) => trend.byDay.find((item) => item.day === on)?.people ?? 0);
  const most = Math.max(...counts, 1);
  const x = (index: number) => (index / (counts.length - 1)) * (SPARK.width - 4) + 2;
  const y = (count: number) => SPARK.height - 2 - (count / most) * (SPARK.height - 4);
  const points = counts.map((count, index) => `${x(index).toFixed(1)},${y(count).toFixed(1)}`);
  const count = at === null ? undefined : counts[at];
  return (
    <span
      className="use-spark-wrap"
      onPointerMove={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        const along = box.width > 0 ? (event.clientX - box.left) / box.width : 0;
        setAt(Math.min(Math.max(Math.round(along * (counts.length - 1)), 0), counts.length - 1));
      }}
      onPointerLeave={() => setAt(null)}
    >
      {at !== null && count !== undefined && (
        <ChartTip where={x(at) / SPARK.width} side="end">
          <strong>{shortDay(days[at]!)}</strong>
          <span>{count === 0 ? "No one" : people(count)}</span>
        </ChartTip>
      )}
      <svg
        className="use-spark"
        viewBox={`0 0 ${SPARK.width} ${SPARK.height}`}
        width={SPARK.width}
        height={SPARK.height}
        role="img"
        aria-label={`People each day since ${shortDay(from)}: ${most} at most.`}
      >
        <polyline points={points.join(" ")} />
        {at !== null && count !== undefined && <circle cx={x(at)} cy={y(count)} r={2.5} />}
      </svg>
    </span>
  );
}

export function Overview({
  view,
  activity,
  editHref,
  rosterHref,
  today = todayUtc(),
}: {
  view: View;
  activity: ActivityLoad;
  /** Where the person changes what they said about themselves. */
  editHref: string;
  /** Where everyone's positions and teams are listed, for someone who is shown them. */
  rosterHref?: string;
  /** The day the charts end on, as YYYY-MM-DD; today unless a test says otherwise. */
  today?: string;
}) {
  const yours = browse(tilesFor(view))[1].tiles;
  const { semester } = view.firm;
  const me = view.me;
  const role = assignedRole(me.positions, semester);
  const teams = projectsOf(view.firm, me.id).filter((project) => project.semester === semester);
  const usage = activity.kind === "ready" ? (activity.usage ?? []) : null;
  const rows = usage ? usageRows(usage, view) : [];
  const longest = rows[0]?.seconds ?? 0;
  const trends = activity.kind === "ready" ? activity.trends : undefined;
  const days = activity.kind === "ready" ? activityByDay(activity.items, view) : [];
  // Whole days are shown until there are enough lines; the first day is always whole.
  let lines = 0;
  const shown = days.filter((item, at) => {
    lines += item.lines.length;
    return at === 0 || lines <= SHOWN_ACTIVITY;
  });
  const parts = profileParts(me.details);
  const missing = parts.filter((part) => !part.filled).map((part) => part.name);
  const useRow = (row: UsageRow) => (
    <li key={row.key}>
      <span className="use-name">{row.name}</span>
      <span className="use-track" aria-hidden="true">
        <i style={{ width: `${longest > 0 ? Math.max((row.seconds / longest) * 100, 1) : 0}%` }} />
      </span>
      <span className="field-note">
        {timeSpent(row.seconds)}, {uses(row.opens)}
      </span>
    </li>
  );
  const activityDay = (item: ActivityDay) => (
    <li key={item.at}>
      <time className="field-note" dateTime={item.at}>
        {item.day}
      </time>
      <ul>
        {item.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </li>
  );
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
      <section className="account-card overview-use" aria-labelledby="overview-usage">
        <div className="use-head">
          <div>
            <h2 id="overview-usage">Your app use</h2>
            <p className="field-note">The last {USAGE_DAYS} days</p>
          </div>
          {usage !== null && usage.length > 0 && (
            <p className="use-total">
              <strong>{totalTime(usage)}</strong>
              <span className="field-note">
                {uses(usage.reduce((sum, app) => sum + app.opens, 0))} across{" "}
                {usage.length === 1 ? "1 app" : `${usage.length} apps`}
              </span>
            </p>
          )}
        </div>
        {usage === null ? (
          <p role="status">
            {activity.kind === "loading"
              ? "Loading your app use…"
              : "Your app use could not be loaded. Refresh to try again."}
          </p>
        ) : usage.length === 0 ? (
          <p>Nothing in the last {USAGE_DAYS} days. Apps you open are counted here.</p>
        ) : (
          <div className="use-body">
            <DayBars days={(activity.kind === "ready" && activity.days) || []} today={today} />
            <div className="use-list">
              <ul className="use-apps">{rows.slice(0, SHOWN_APPS).map(useRow)}</ul>
              {rows.length > SHOWN_APPS && (
                <details className="overview-more">
                  <summary>
                    {rows.length - SHOWN_APPS === 1
                      ? "1 more app"
                      : `${rows.length - SHOWN_APPS} more apps`}
                  </summary>
                  <ul className="use-apps">{rows.slice(SHOWN_APPS).map(useRow)}</ul>
                </details>
              )}
            </div>
          </div>
        )}
        <p className="field-note">
          You see all of it. The owners and editors of an app, and Slice&apos;s admins, see your use
          of that app, counted from {ANALYTICS_FROM}, and how often each of its screens was shown to
          everyone together. Time is counted while an app is open in front of you and you are using
          it.
        </p>
      </section>
      <div className="overview-grid">
        <div className="overview-stack">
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
                  {project.team.length === 0 ? (
                    <p>No team yet.</p>
                  ) : (
                    <ul className="board-chips">
                      {teamInOrder(project.team).map((person) => (
                        <li key={person.memberId} className="board-chip">
                          <Avatar
                            className="member-avatar board-avatar"
                            name={person.name}
                            photo={person.photo}
                            size={26}
                          />
                          <span className="board-who">
                            <a href={profileUrl(person.memberId)}>{person.name}</a>
                            {person.memberId === me.id ? " (you)" : ""}
                            {person.role !== "consultant" && (
                              <small>{projectRoleName(person.role)}</small>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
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
                {yours.map(({ app, href, standing, isPrivate }) => {
                  const trend = trends?.apps.find((item) => item.appId === app.id);
                  return (
                    <li key={app.id}>
                      <span>
                        <a href={href === undefined ? getAppUrl(app) : (href ?? "/")}>{app.name}</a>{" "}
                        <small className="field-note">
                          {standing ?? (isPrivate ? "Private" : "Public")}
                        </small>
                      </span>
                      {trend && (
                        <span className="use-trend">
                          <Spark trend={trend} from={trends!.from} today={today} />
                          <span className="field-note">{people(trend.people)}</span>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {trends && trends.apps.length > 0 && (
              <p className="field-note">
                How many people used each app you own in the last {USAGE_DAYS} days
                {trends.from === APP_ANALYTICS_FROM ? `, counted from ${ANALYTICS_FROM}` : ""}. Who
                they were is under Manage on the app.
              </p>
            )}
          </section>
        </div>
        <section className="account-card" aria-labelledby="overview-activity">
          <h2 id="overview-activity">Your activity</h2>
          {activity.kind === "loading" ? (
            <p role="status">Loading your activity…</p>
          ) : activity.kind === "error" ? (
            <p>Your activity could not be loaded. Refresh to try again.</p>
          ) : days.length === 0 ? (
            <p>Nothing yet. What you change on Slice is listed here.</p>
          ) : (
            <>
              <ol className="activity-days">{shown.map(activityDay)}</ol>
              {days.length > shown.length && (
                <details className="overview-more">
                  <summary>Earlier</summary>
                  <ol className="activity-days">{days.slice(shown.length).map(activityDay)}</ol>
                </details>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
