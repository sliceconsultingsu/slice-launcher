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
  error instanceof Error && /no such table: app_usage/.test(error.message);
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
 * inside it, and only the time since their last sign of life is counted.
 */
export async function recordOpen(db: Database, memberId: string, appId: string, now = new Date()) {
  try {
    await db
      .prepare(
        `INSERT INTO app_usage(member_id, app_id, day, opens, seconds, last_seen) VALUES (?, ?, ?, 1, 0, ?) ON CONFLICT(member_id, app_id, day) DO UPDATE SET opens = opens + CASE WHEN ${GAP} > ${NEW_USE_AFTER} THEN 1 ELSE 0 END, ${TIME}, last_seen = excluded.last_seen`,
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

export { APP_ANALYTICS_FROM };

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
    return { days, from, people: people.results, byDay: byDay.results };
  } catch (error) {
    failed("app_use_not_read", error);
    return { days, from, people: [], byDay: [] };
  }
}

/** Deletes everything on record about one person's use, when they are removed from Slice. */
export async function forgetUsage(db: Database, memberId: string) {
  try {
    await db.prepare("DELETE FROM app_usage WHERE member_id = ?").bind(memberId).run();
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
