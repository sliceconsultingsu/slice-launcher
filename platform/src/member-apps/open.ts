// Pages open to people outside Slice (docs/member-apps.md, "Pages open to people outside
// Slice"; design in docs/superpowers/specs/2026-12-07-open-pages-design.md). An app a Slice admin
// has opened answers anyone, signed in or not, at its addresses under /open/ and /api/open/. This
// file holds what that costs an app at most, and the count behind the daily limit.
import { KIT } from "../app-shape/rules";

/**
 * What people outside Slice may send one app. The limits are per app and not per visitor: a room
 * of people on one Wi-Fi network reaches Slice OS from one network address, so a limit per
 * address would refuse the very room a QR code is shown to. The builder's guide states them from
 * here.
 */
export const OPEN_LIMITS = {
  /** The largest body of one request that changes something. */
  bodyBytes: 64 * 1024,
  /** Changes through /api/open/ in a minute. */
  changesAMinute: 120,
  /** Reads through /api/open/ in a minute. Each one runs the app's server code. */
  readsAMinute: 600,
  /** Changes through /api/open/ in a day, by the UTC date. */
  changesADay: 5000,
} as const;

/**
 * Counts one change an app was sent from outside Slice today. "full" once the app has had its
 * changes for the day, when nothing more is counted; "failed" when the count could not be kept,
 * as before its table exists. One statement, so two changes at once cannot both take the last
 * place. It never throws.
 */
export async function recordOpenChange(
  db: Pick<D1Database, "prepare">,
  appId: string,
  now = new Date(),
): Promise<"counted" | "full" | "failed"> {
  try {
    const counted = await db
      .prepare(
        `INSERT INTO open_changes(app_id, day, times) VALUES (?, ?, 1) ON CONFLICT(app_id, day) DO UPDATE SET times = times + 1 WHERE times < ${OPEN_LIMITS.changesADay} RETURNING times`,
      )
      .bind(appId, now.toISOString().slice(0, 10))
      .first<{ times: number }>();
    return counted ? "counted" : "full";
  } catch (error) {
    // What failed is the launcher's own; only that it did is recorded, as for app use.
    console.error(
      JSON.stringify({
        event: "open_changes_not_counted",
        error: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    return "failed";
  }
}

/**
 * Which kind of open address this is, or null for an address that is for members: a page or file
 * under /open/, a call to the app's server code under /api/open/, or one of the kit's files,
 * which are Slice OS's own and public. The address is compared as the browser sent it, so a name
 * that merely starts the same way ("/openx", "/API/open/") is not one.
 */
export function openKind(pathname: string): "page" | "api" | "kit" | null {
  if (pathname === "/open" || pathname.startsWith("/open/")) return "page";
  if (pathname.startsWith("/api/open/")) return "api";
  if (pathname.startsWith(`${KIT}/`)) return "kit";
  return null;
}

/** Whether a version has a public side at all: at least one file under open/. */
export const hasOpenFiles = (files: readonly { path: string }[]) =>
  files.some((file) => file.path.startsWith("open/"));
