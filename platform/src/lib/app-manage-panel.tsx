// Manage: what the people who run an app are shown about it, whoever built it and whatever it
// does. Slice OS supplies it for every app, so no app builds its own: how the app is used, who
// it is shared with, and what is going on behind it. Owners and editors are shown the same; only
// an owner can change who the app is shared with.
import type { AppView } from "../membership/contracts";
import type { MemberAppInfo } from "./member-about-view";

type Use = NonNullable<MemberAppInfo["use"]>;

/** A length of time in words a person would say: "under a minute", "45 min", "1 hr 20 min". */
export function timeUsed(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return seconds > 0 ? "under a minute" : "0 min";
  const hours = Math.floor(minutes / 60);
  if (hours < 1) return `${minutes} min`;
  return minutes % 60 === 0 ? `${hours} hr` : `${hours} hr ${minutes % 60} min`;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-08" as "Dec 8". */
export const dayName = (day: string) =>
  `${MONTHS[Number(day.slice(5, 7)) - 1] ?? ""} ${Number(day.slice(8, 10))}`.trim();
const times = (count: number) => (count === 1 ? "1 use" : `${count} uses`);
const persons = (count: number) => (count === 1 ? "1 person" : `${count} people`);
const shows = (count: number) => (count === 1 ? "1 time" : `${count} times`);

/** A list of totals: each screen, or each thing the app counts, with how often and how many people. */
function Totals({
  heading,
  rows,
}: {
  heading: string;
  rows: { name: string; label: string; times: number; people: number }[];
}) {
  if (rows.length === 0) return null;
  return (
    <>
      <h4>{heading}</h4>
      <ul className="overview-list">
        {rows.map((row) => (
          <li key={row.name}>
            <span>{row.label}</span>
            <span className="field-note">
              {shows(row.times)}, {persons(row.people)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The four numbers at the top: who used the app, how often, for how long, and when last. */
export function useNumbers(use: Use): { label: string; value: string }[] {
  const last = use.byDay.at(-1)?.day ?? null;
  return [
    { label: "People who used it", value: String(use.people.length) },
    { label: "Uses", value: String(use.people.reduce((sum, person) => sum + person.opens, 0)) },
    {
      label: "Time in the app",
      value: timeUsed(use.people.reduce((sum, person) => sum + person.seconds, 0)),
    },
    { label: "Last used", value: last ? dayName(last) : "Not yet" },
  ];
}

/** How many of the latest days the day-by-day list shows. */
const DAYS_SHOWN = 14;

function Analytics({ use }: { use: Use }) {
  const days = use.byDay.slice(-DAYS_SHOWN).reverse();
  const most = Math.max(1, ...days.map((day) => day.seconds));
  return (
    <section className="app-dialog-section" aria-labelledby="manage-use">
      <h3 id="manage-use">Analytics</h3>
      <dl className="stat-grid manage-stats">
        {useNumbers(use).map((stat) => (
          <div className="stat-tile" key={stat.label}>
            <dt>{stat.label}</dt>
            <dd>{stat.value}</dd>
          </div>
        ))}
      </dl>
      {use.people.length === 0 ? (
        <p>
          Nobody has used this app since {dayName(use.from)}. Each person who opens it is counted
          here.
        </p>
      ) : (
        <>
          <h4>By day</h4>
          <ul className="manage-days">
            {days.map((day) => (
              <li key={day.day}>
                <span className="manage-day">{dayName(day.day)}</span>
                <span className="manage-bar" aria-hidden="true">
                  <span
                    style={{ width: `${Math.max(2, Math.round((day.seconds / most) * 100))}%` }}
                  />
                </span>
                <span className="field-note">
                  {persons(day.people)}, {times(day.opens)}, {timeUsed(day.seconds)}
                </span>
              </li>
            ))}
          </ul>
          <h4>By person</h4>
          <ul className="overview-list">
            {use.people.map((person) => (
              <li key={person.id}>
                <a href={`/people/${person.id}`}>{person.name}</a>
                <span className="field-note">
                  {times(person.opens)}, {timeUsed(person.seconds)}, last on{" "}
                  {dayName(person.lastDay)}
                </span>
              </li>
            ))}
          </ul>
          <Totals heading="By screen" rows={use.screens ?? []} />
          <Totals heading="What people did" rows={use.events ?? []} />
        </>
      )}
      <p className="field-note">
        The last {use.days} days, counted from {dayName(use.from)}. Time is counted while the app is
        open in front of a person and they are using it. Screens, and what the app counts for
        itself, are totals: they say how many people, not who. Only this app&apos;s owners and
        editors, and Slice&apos;s admins, are shown this. Each person sees their own use on their
        Overview.
      </p>
    </section>
  );
}

const ROLES = { owner: "Owner", editor: "Editor", viewer: "Viewer" } as const;

function Sharing({
  sharing,
  onShare,
}: {
  sharing: NonNullable<MemberAppInfo["sharing"]>;
  /** Opens the app's settings; left out for someone who cannot change them. */
  onShare?: () => void;
}) {
  return (
    <section className="app-dialog-section" aria-labelledby="manage-people">
      <h3 id="manage-people">Who can open it</h3>
      <p>
        {sharing.visibility === "public"
          ? "Public: every active member can open this app."
          : "Private: only the people named here, and Slice's admins, can open this app."}
      </p>
      {sharing.people.length === 0 ? (
        <p>Nobody is named on this app yet.</p>
      ) : (
        <ul className="overview-list">
          {sharing.people.map((person) => (
            <li key={person.id}>
              <a href={`/people/${person.id}`}>{person.name}</a>
              <span className="field-note">{ROLES[person.role]}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="field-note">
        An owner shares the app, takes it offline and deletes it. An editor changes it and chooses
        which version is live. Owners and editors are shown this screen. A viewer opens the app.
      </p>
      {onShare ? (
        <p className="app-dialog-actions">
          <button className="secondary-button" type="button" onClick={onShare}>
            Change who can open it
          </button>
        </p>
      ) : (
        <p className="field-note">Only an owner can change who the app is shared with.</p>
      )}
    </section>
  );
}

const when = (at: string) => `${dayName(at.slice(0, 10))}, ${at.slice(0, 4)}`;

/** What is going on behind the app, in rows: what is live, who last changed it, what it can do. */
export function behindRows(told: AppView, info: MemberAppInfo): { label: string; value: string }[] {
  const manage = told.member?.manage;
  const latest = info.versions?.[0];
  const tools = info.tools?.list.length ?? 0;
  return [
    {
      label: "Live for everyone",
      value: manage?.liveVersion ? `Version ${manage.liveVersion}` : "Nothing is live",
    },
    ...(manage?.preview
      ? [{ label: "Preview, for owners and editors", value: `Version ${manage.preview}` }]
      : []),
    ...(latest
      ? [
          {
            label: "Last change",
            value: `Version ${latest.version}, ${latest.byHand ? "saved by hand by" : "published by the AI of"} ${latest.by} on ${when(latest.at)}`,
          },
        ]
      : []),
    {
      label: "Tools for a member's AI",
      value: tools === 0 ? "None" : tools === 1 ? "1 tool" : `${tools} tools`,
    },
    ...(info.server === undefined
      ? []
      : [
          {
            label: "Data kept on Slice OS",
            value: info.server ? "Yes, in a database of the app's own" : "None",
          },
        ]),
    ...(info.history
      ? [
          {
            label: "People's details from Slice's history",
            value:
              info.history.details === null
                ? "Not told any"
                : info.history.details === "all"
                  ? "Told all of them"
                  : "Told what people offered",
          },
        ]
      : []),
    ...(info.model
      ? [{ label: "Outside model", value: info.model.allowed ? "Allowed" : "Not allowed" }]
      : []),
    ...(info.open
      ? [{ label: "Open pages", value: info.open.allowed ? "Open to anyone" : "Members only" }]
      : []),
  ];
}

export function AppManage({
  told,
  info,
  onShare,
  onHistory,
}: {
  told: AppView;
  info: MemberAppInfo;
  onShare?: () => void;
  onHistory?: () => void;
}) {
  return (
    <>
      {info.use && <Analytics use={info.use} />}
      {info.sharing && <Sharing sharing={info.sharing} onShare={onShare} />}
      <section className="app-dialog-section" aria-labelledby="manage-behind">
        <h3 id="manage-behind">Behind the scenes</h3>
        <dl className="about-list">
          {behindRows(told, info).map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        {onHistory && (
          <p className="app-dialog-actions">
            <button className="secondary-button" type="button" onClick={onHistory}>
              See every version
            </button>
          </p>
        )}
      </section>
    </>
  );
}
