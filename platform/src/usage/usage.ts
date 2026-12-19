// App use: how often a person opens each app and how long they are active in it, kept as one
// row per person, app and day. It is shown to the person it is about and, for one app at a time,
// to that app's owners and editors (docs/membership.md).
// Nothing here may ever stop an app from opening: every failure is swallowed, and until the
// table exists (code is released before its migration) there is simply no use on record.
import { APP_ANALYTICS_FROM } from "./since";

type Database = Pick<D1Database, "prepare">;

/** How often an open page says it is still in use, in seconds. */
export const SEEN_EVERY = 30;
/**
 * The longest gap between two signs of life that still counts as time in the app. Past it the
 * person had left, so the gap is not counted.
 */
const LONGEST_GAP = 90;
/** Signs of life closer together than this are not written at all. */
const SHORTEST_GAP = 10;
/**
 * How long an app has to have been left alone before opening one of its pages counts as using it
 * again. Moving between an app's pages is one use, not one for every page.
 */
const NEW_USE_AFTER = 30 * 60;
/** How long a page goes on reporting after the person last touched it, in seconds. */
export const IDLE_AFTER = 120;

/** One app's use by one person over a stretch of days. */
export interface AppUse {
  appId: string;
  opens: number;
  seconds: number;
  /** The last day it was used, as YYYY-MM-DD. */
  lastDay: string;
}

const missingTable = (error: unknown) =>
  error instanceof Error && /no such table: app_(usage|counts)/.test(error.message);
function failed(event: string, error: unknown) {
  if (missingTable(error)) return;
  console.error(
    JSON.stringify({ event, error: error instanceof Error ? error.name : "UnknownError" }),
  );
}
const dayOf = (now: Date) => now.toISOString().slice(0, 10);

const GAP = "(unixepoch(excluded.last_seen) - unixepoch(app_usage.last_seen))";
/** Time since the last sign of life, counted only when it is short enough to be continuous use. */
const TIME = `seconds = seconds + CASE WHEN ${GAP} BETWEEN 1 AND ${LONGEST_GAP} THEN ${GAP} ELSE 0 END`;

/**
 * Records that a person opened one of an app's pages. It is a new use of the app if they had
 * left it alone for a while (or not used it yet that day); otherwise they are moving around
 * inside it, and only the time since their last sign of life is counted. A late write must
 * never wind that clock back and let a later heartbeat count the same seconds again.
 */
export async function recordOpen(db: Database, memberId: string, appId: string, now = new Date()) {
  try {
    await db
      .prepare(
        `INSERT INTO app_usage(member_id, app_id, day, opens, seconds, last_seen) VALUES (?, ?, ?, 1, 0, ?) ON CONFLICT(member_id, app_id, day) DO UPDATE SET opens = opens + CASE WHEN ${GAP} > ${NEW_USE_AFTER} THEN 1 ELSE 0 END, ${TIME}, last_seen = excluded.last_seen WHERE excluded.last_seen > app_usage.last_seen`,
      )
      .bind(memberId, appId, dayOf(now), now.toISOString())
      .run();
  } catch (error) {
    failed("app_open_not_recorded", error);
  }
}

/**
 * Counts the time since the last sign of life, when an open page says the person is still using
 * the app. Only the server's clock is used, so a page can never add more time than has passed;
 * a gap too long to be continuous use counts for nothing and starts the clock again.
 */
export async function recordSeen(db: Database, memberId: string, appId: string, now = new Date()) {
  try {
    await db
      .prepare(
        `INSERT INTO app_usage(member_id, app_id, day, opens, seconds, last_seen) VALUES (?, ?, ?, 0, 0, ?) ON CONFLICT(member_id, app_id, day) DO UPDATE SET ${TIME}, last_seen = excluded.last_seen WHERE ${GAP} >= ${SHORTEST_GAP}`,
      )
      .bind(memberId, appId, dayOf(now), now.toISOString())
      .run();
  } catch (error) {
    failed("app_use_not_recorded", error);
  }
}

/** What is counted inside an app: one of its screens being shown, or something the app names. */
export type Counted = "screen" | "event";
/**
 * The most one person adds to one count in a day. Past it the count stays where it is, so a
 * page that reports in a loop cannot make a number mean nothing.
 */
export const MOST_A_DAY = 1000;

/**
 * Counts one showing of a screen, or one thing an app counts for itself, for one person. The
 * caller has already checked that the app has a screen, or lists a count, by that name.
 */
export async function recordCount(
  db: Database,
  memberId: string,
  appId: string,
  kind: Counted,
  name: string,
  now = new Date(),
) {
  try {
    await db
      .prepare(
        `INSERT INTO app_counts(member_id, app_id, day, kind, name, times) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT(member_id, app_id, day, kind, name) DO UPDATE SET times = times + 1 WHERE times < ${MOST_A_DAY}`,
      )
      .bind(memberId, appId, dayOf(now), kind, name)
      .run();
  } catch (error) {
    failed("app_count_not_recorded", error);
  }
}

/** One person's use of each app over the last `days` days, most used first. */
export async function ownUsage(
  db: Database,
  memberId: string,
  days = 30,
  now = new Date(),
): Promise<AppUse[]> {
  const since = dayOf(new Date(now.getTime() - (days - 1) * 86400_000));
  try {
    const result = await db
      .prepare(
        "SELECT app_id AS appId, SUM(opens) AS opens, SUM(seconds) AS seconds, MAX(day) AS lastDay FROM app_usage WHERE member_id = ? AND day >= ? GROUP BY app_id ORDER BY seconds DESC, opens DESC, app_id LIMIT 200",
      )
      .bind(memberId, since)
      .all<AppUse>();
    return result.results;
  } catch (error) {
    failed("app_use_not_read", error);
    return [];
  }
}

/** One day of one person's use of apps, all their apps together. */
export interface DayUse {
  /** The UTC date, as YYYY-MM-DD. */
  day: string;
  opens: number;
  seconds: number;
}

/** One person's use of apps on each of the last `days` days they used one, oldest first. */
export async function ownUsageByDay(
  db: Database,
  memberId: string,
  days = 30,
  now = new Date(),
): Promise<DayUse[]> {
  const since = dayOf(new Date(now.getTime() - (days - 1) * 86400_000));
  try {
    const result = await db
      .prepare(
        "SELECT day, SUM(opens) AS opens, SUM(seconds) AS seconds FROM app_usage WHERE member_id = ? AND day >= ? GROUP BY day ORDER BY day LIMIT 400",
      )
      .bind(memberId, since)
      .all<DayUse>();
    return result.results;
  } catch (error) {
    failed("app_use_not_read", error);
    return [];
  }
}

export { APP_ANALYTICS_FROM };

/** How many people used one app lately, in all and day by day. It says how many, never who. */
export interface AppTrend {
  appId: string;
  /** Different people over the whole stretch. */
  people: number;
  opens: number;
  /** Each day it was used, oldest first, with how many people used it that day. */
  byDay: { day: string; people: number }[];
}
/** The trends of several apps, and the first day they count. */
export interface AppTrends {
  /** The first day counted, as YYYY-MM-DD: `days` back, or the day analytics began if later. */
  from: string;
  /** Only the apps that were used. */
  apps: AppTrend[];
}
/** The most apps asked about at once: a statement takes a limited number of values. */
export const MOST_TRENDS = 80;

/**
 * How many people used each of these apps over the last `days` days. For someone who is shown
 * each app's use, which is for the caller to have settled: this reads whatever it is asked for.
 */
export async function appTrends(
  db: Database,
  appIds: readonly string[],
  days = 30,
  now = new Date(),
): Promise<AppTrends> {
  const back = dayOf(new Date(now.getTime() - (days - 1) * 86400_000));
  const from = back > APP_ANALYTICS_FROM ? back : APP_ANALYTICS_FROM;
  const ids = appIds.slice(0, MOST_TRENDS);
  if (ids.length === 0) return { from, apps: [] };
  const marks = ids.map(() => "?").join(", ");
  try {
    const [totals, byDay] = await Promise.all([
      db
        .prepare(
          `SELECT app_id AS appId, COUNT(DISTINCT member_id) AS people, SUM(opens) AS opens FROM app_usage WHERE app_id IN (${marks}) AND day >= ? GROUP BY app_id ORDER BY app_id`,
        )
        .bind(...ids, from)
        .all<{ appId: string; people: number; opens: number }>(),
      db
        .prepare(
          `SELECT app_id AS appId, day, COUNT(*) AS people FROM app_usage WHERE app_id IN (${marks}) AND day >= ? GROUP BY app_id, day ORDER BY app_id, day LIMIT 4000`,
        )
        .bind(...ids, from)
        .all<{ appId: string; day: string; people: number }>(),
    ]);
    return {
      from,
      apps: totals.results.map((total) => ({
        ...total,
        byDay: byDay.results
          .filter((row) => row.appId === total.appId)
          .map(({ day, people }) => ({ day, people })),
      })),
    };
  } catch (error) {
    failed("app_use_not_read", error);
    return { from, apps: [] };
  }
}

/** One app's use by everyone, as its owners and editors are shown it. */
export interface AppUsage {
  /** How many days back it reaches, today included. */
  days: number;
  /** The first day counted, as YYYY-MM-DD: `days` back, or the day analytics began if later. */
  from: string;
  /** Each person who used the app, most time first. */
  people: { memberId: string; opens: number; seconds: number; lastDay: string }[];
  /** Each day the app was used, oldest first. */
  byDay: { day: string; people: number; opens: number; seconds: number }[];
  /** Each screen that was shown, most shown first: how often, and to how many people. */
  screens: Count[];
  /** Each thing the app counted for itself, most often first. */
  events: Count[];
}
/** One total. It says how many people, and never who. */
export interface Count {
  name: string;
  times: number;
  people: number;
}

/**
 * What was counted inside one app since a day. Read apart from the rest of its use, so that
 * until its table exists the rest is still shown.
 */
async function appCounts(db: Database, appId: string, from: string) {
  try {
    const { results } = await db
      .prepare(
        "SELECT kind, name, SUM(times) AS times, COUNT(DISTINCT member_id) AS people FROM app_counts WHERE app_id = ? AND day >= ? GROUP BY kind, name ORDER BY times DESC, name LIMIT 200",
      )
      .bind(appId, from)
      .all<Count & { kind: Counted }>();
    const of = (kind: Counted) =>
      results
        .filter((row) => row.kind === kind)
        .map(({ name, times, people }) => ({ name, times, people }));
    return { screens: of("screen"), events: of("event") };
  } catch (error) {
    failed("app_counts_not_read", error);
    return { screens: [], events: [] };
  }
}

/** Everyone's use of one app over the last `days` days. Nothing on record is an empty answer. */
export async function appUsage(
  db: Database,
  appId: string,
  days = 30,
  now = new Date(),
): Promise<AppUsage> {
  const back = dayOf(new Date(now.getTime() - (days - 1) * 86400_000));
  const from = back > APP_ANALYTICS_FROM ? back : APP_ANALYTICS_FROM;
  const counts = appCounts(db, appId, from);
  try {
    const [people, byDay] = await Promise.all([
      db
        .prepare(
          "SELECT member_id AS memberId, SUM(opens) AS opens, SUM(seconds) AS seconds, MAX(day) AS lastDay FROM app_usage WHERE app_id = ? AND day >= ? GROUP BY member_id ORDER BY seconds DESC, opens DESC, member_id LIMIT 500",
        )
        .bind(appId, from)
        .all<AppUsage["people"][number]>(),
      db
        .prepare(
          "SELECT day, COUNT(*) AS people, SUM(opens) AS opens, SUM(seconds) AS seconds FROM app_usage WHERE app_id = ? AND day >= ? GROUP BY day ORDER BY day LIMIT 400",
        )
        .bind(appId, from)
        .all<AppUsage["byDay"][number]>(),
    ]);
    return { days, from, people: people.results, byDay: byDay.results, ...(await counts) };
  } catch (error) {
    failed("app_use_not_read", error);
    return { days, from, people: [], byDay: [], ...(await counts) };
  }
}

/** Deletes everything on record about one person's use, when they are removed from Slice. */
export async function forgetUsage(db: Database, memberId: string) {
  // Each table apart, so that one that is not there yet does not keep the other.
  for (const table of ["app_usage", "app_counts"])
    try {
      await db.prepare(`DELETE FROM ${table} WHERE member_id = ?`).bind(memberId).run();
    } catch (error) {
      failed("app_use_not_deleted", error);
    }
}

/** What a person does on a page that shows they are still there. */
export const TOUCHES = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart"] as const;
/**
 * The script a member app's page runs to say it is still in use: every SEEN_EVERY seconds while
 * the page is showing and the person has touched it in the last IDLE_AFTER seconds, and once
 * more when the page is put away, so the last stretch is counted. `address` is where it reports.
 * A built-in app's pages do the same from src/usage/seen-ping.tsx.
 */
export const seenScript = (address: string) =>
  `(()=>{let touched=Date.now();const touch=()=>{touched=Date.now()};` +
  `for(const type of${JSON.stringify(TOUCHES)})addEventListener(type,touch,{passive:true,capture:true});` +
  `const tell=()=>{fetch(${JSON.stringify(address)},{method:"POST",keepalive:true,credentials:"same-origin"}).catch(()=>{})};` +
  `setInterval(()=>{if(document.visibilityState==="visible"&&Date.now()-touched<${IDLE_AFTER * 1000})tell()},${SEEN_EVERY * 1000});` +
  `document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&Date.now()-touched<${IDLE_AFTER * 1000})tell();else touch()});})();`;
