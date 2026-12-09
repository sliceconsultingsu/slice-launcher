// What people handed to member apps, in Slice's database (docs/files.md, "Opening a file with an
// app"): which file, which app, for whom, and when the app last used it; and which unfinished
// uploads an app's page started. It decides nothing: src/files/opens.ts holds every rule about
// who may hand what to which app. These tables come from migration 0019_file_opens.sql.

/** One file, handed to one app, for one person. */
export type OpenRow = {
  fileId: string;
  app: string;
  member: string;
  /** When it was first handed over. */
  at: string;
  /** The last time the app's use of it was noted. */
  usedAt: string;
};

const ROW = "file_id AS fileId, app, member, at, used_at AS usedAt";

export class OpenRecords {
  constructor(private readonly db: Pick<D1Database, "prepare" | "batch">) {}

  /** Hands a file over, or renews one already handed: when it was first handed is kept. */
  async hand(row: OpenRow): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO file_opens (file_id, app, member, at, used_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (file_id, app, member) DO UPDATE SET used_at = excluded.used_at`,
      )
      .bind(row.fileId, row.app, row.member, row.at, row.usedAt)
      .run();
  }

  /** The row, if it was used on or after `since`; null for one that lapsed or never was. */
  held(fileId: string, app: string, member: string, since: string): Promise<OpenRow | null> {
    return this.db
      .prepare(
        `SELECT ${ROW} FROM file_opens
         WHERE file_id = ? AND app = ? AND member = ? AND used_at >= ?`,
      )
      .bind(fileId, app, member, since)
      .first<OpenRow>();
  }

  /** Every app one person has handed one file to, used on or after `since`, by app. */
  async heldBy(fileId: string, member: string, since: string): Promise<OpenRow[]> {
    const found = await this.db
      .prepare(
        `SELECT ${ROW} FROM file_opens
         WHERE file_id = ? AND member = ? AND used_at >= ? ORDER BY app`,
      )
      .bind(fileId, member, since)
      .all<OpenRow>();
    return found.results;
  }

  /**
   * Which files one person has handed to which apps, used on or after `since`: up to `most`,
   * by file. For the list of files, which says which of them an app has.
   */
  async heldFor(
    member: string,
    since: string,
    most: number,
  ): Promise<{ fileId: string; app: string }[]> {
    const found = await this.db
      .prepare(
        `SELECT file_id AS fileId, app FROM file_opens
         WHERE member = ? AND used_at >= ? ORDER BY file_id, app LIMIT ?`,
      )
      .bind(member, since, most)
      .all<{ fileId: string; app: string }>();
    return found.results;
  }

  /**
   * Notes that the app used the file at `now`, only if the last note is older than `before`, so
   * an editor that reads and saves all day writes here once.
   */
  async touch(
    fileId: string,
    app: string,
    member: string,
    now: string,
    before: string,
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE file_opens SET used_at = ?
         WHERE file_id = ? AND app = ? AND member = ? AND used_at < ?`,
      )
      .bind(now, fileId, app, member, before)
      .run();
  }

  async take(fileId: string, app: string, member: string): Promise<void> {
    await this.db
      .prepare("DELETE FROM file_opens WHERE file_id = ? AND app = ? AND member = ?")
      .bind(fileId, app, member)
      .run();
  }

  /** Notes that an app's page started an upload, for one person. */
  async startedBy(upload: string, app: string, member: string, at: string): Promise<void> {
    await this.db
      .prepare(
        "INSERT OR REPLACE INTO file_app_uploads (upload, app, member, at) VALUES (?, ?, ?, ?)",
      )
      .bind(upload, app, member, at)
      .run();
  }

  /** Whether this app, for this person, started that upload. */
  async started(upload: string, app: string, member: string): Promise<boolean> {
    const row = await this.db
      .prepare(
        "SELECT 1 AS found FROM file_app_uploads WHERE upload = ? AND app = ? AND member = ?",
      )
      .bind(upload, app, member)
      .first<{ found: number }>();
    return row !== null;
  }

  async ended(upload: string): Promise<void> {
    await this.db.prepare("DELETE FROM file_app_uploads WHERE upload = ?").bind(upload).run();
  }

  /**
   * Clears up a little: up to `most` rows not used since `lapsed`, up to `most` rows of files
   * that are no longer kept, and up to `most` notes of uploads started before `stale`, which
   * Files itself has given up by then.
   */
  async sweep(lapsed: string, stale: string, most: number): Promise<void> {
    await this.db.batch([
      this.db
        .prepare(
          `DELETE FROM file_opens WHERE rowid IN
             (SELECT rowid FROM file_opens WHERE used_at < ? LIMIT ?)`,
        )
        .bind(lapsed, most),
      this.db
        .prepare(
          `DELETE FROM file_opens WHERE rowid IN
             (SELECT rowid FROM file_opens
              WHERE file_id NOT IN (SELECT id FROM files) LIMIT ?)`,
        )
        .bind(most),
      this.db
        .prepare(
          `DELETE FROM file_app_uploads WHERE rowid IN
             (SELECT rowid FROM file_app_uploads WHERE at < ? LIMIT ?)`,
        )
        .bind(stale, most),
    ]);
  }
}
