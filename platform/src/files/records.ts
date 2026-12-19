// The list Files keeps in Slice's database (docs/files.md): each file, the versions kept of it,
// who it is shared with, and uploads that are not finished (migrations/0018_files.sql). It
// answers what it is asked and decides nothing about who may ask: src/files/service.ts does.
import type { Piece } from "./bytes";
import { KINDS, type FileKind } from "./rules";

export type FileRow = {
  id: string;
  /** A member's ID. It does not change. */
  owner: string;
  name: string;
  kind: FileKind;
  /** The newest version's number, size and name in the bucket. */
  version: number;
  bytes: number;
  store: string;
  /** A small picture's name in the bucket, for a picture that has one. */
  thumb: string | null;
  /** The app that made it; null for an upload. */
  madeBy: string | null;
  createdAt: string;
  changedAt: string;
  changedBy: string;
  /** Set while it waits to be removed. */
  deletedAt: string | null;
};
export type VersionRow = {
  fileId: string;
  version: number;
  store: string;
  bytes: number;
  at: string;
  by: string;
};
export type ShareRow = {
  fileId: string;
  member: string;
  role: "viewer" | "editor";
  by: string;
  at: string;
};
export type UploadRow = {
  id: string;
  /** Whose allowance it counts against: the file's owner. */
  owner: string;
  /** Who is uploading. */
  by: string;
  /** Set when it replaces a file: which, and from which version. */
  fileId: string | null;
  base: number | null;
  name: string;
  /** The size it said it would be. */
  bytes: number;
  store: string;
  /** The bucket's own name for the unfinished upload. */
  upload: string;
  pieces: Piece[];
  expiresAt: string;
};
type Scope = "yours" | "shared" | "deleted";

const FILE = `f.id, f.owner, f.name, f.kind, f.version, f.bytes, f.store, f.thumb,
  f.made_by AS madeBy, f.created_at AS createdAt, f.changed_at AS changedAt,
  f.changed_by AS changedBy, f.deleted_at AS deletedAt`;
const VERSION = "file_id AS fileId, version, store, bytes, at, by";
const UPLOAD = `id, owner, by, file_id AS fileId, base, name, bytes, store, upload, pieces,
  expires_at AS expiresAt`;

type StoredUpload = Omit<UploadRow, "pieces"> & { pieces: string };
const toUpload = (row: StoredUpload): UploadRow => ({
  ...row,
  pieces: (JSON.parse(row.pieces) as Piece[]).sort((a, b) => a.n - b.n),
});

/** The files of one scope: the tables to read and the condition, with what it binds. */
function scoped(member: string, scope: Scope): { from: string; where: string; binds: string[] } {
  if (scope === "shared")
    return {
      from: "files f JOIN file_shares s ON s.file_id = f.id AND s.member = ?",
      where: "f.deleted_at IS NULL",
      binds: [member],
    };
  return {
    from: "files f",
    where: `f.owner = ? AND f.deleted_at IS ${scope === "deleted" ? "NOT NULL" : "NULL"}`,
    binds: [member],
  };
}

// SQLite folds ASCII case only. Use the same Unicode normalization for both sides,
// including stored names from before this search behavior and names edited since.
const searchKey = (text: string) =>
  text.normalize("NFC").toLowerCase().toUpperCase().normalize("NFC");

export class FileRecords {
  constructor(private readonly db: Pick<D1Database, "prepare" | "batch">) {}

  file(id: string): Promise<FileRow | null> {
    return this.db.prepare(`SELECT ${FILE} FROM files f WHERE f.id = ?`).bind(id).first<FileRow>();
  }

  /** What a file's owner made this person on it; null for anyone it was not shared with. */
  async roleOf(id: string, member: string): Promise<"viewer" | "editor" | null> {
    const row = await this.db
      .prepare("SELECT role FROM file_shares WHERE file_id = ? AND member = ?")
      .bind(id, member)
      .first<{ role: "viewer" | "editor" }>();
    return row?.role ?? null;
  }

  /**
   * One page of a person's files, newest change first. `next` is where the page after it
   * starts, or null when there is none. A search matches any part of a name, whatever its case,
   * and takes every character as itself.
   */
  async list(q: {
    member: string;
    scope: Scope;
    kind?: FileKind;
    search?: string;
    after?: string;
    limit: number;
  }): Promise<{ rows: (FileRow & { role: "viewer" | "editor" | null })[]; next: string | null }> {
    const { from, where, binds } = scoped(q.member, q.scope);
    const conditions = [where];
    const values: (string | number)[] = [...binds];
    if (q.kind) {
      conditions.push("f.kind = ?");
      values.push(q.kind);
    }
    const needle = q.search && searchKey(q.search);
    if (needle) {
      // Keep exact ASCII matches and any name containing multibyte characters for
      // the final comparison. The same scope, kind and cursor constrain both groups.
      conditions.push(
        "(instr(upper(f.name), ?) > 0 OR length(f.name) != length(CAST(f.name AS BLOB)))",
      );
      values.push(needle);
    }
    const comma = q.after?.indexOf(",") ?? -1;
    if (q.after && comma > 0) {
      const [changedAt, id] = [q.after.slice(0, comma), q.after.slice(comma + 1)];
      conditions.push("(f.changed_at < ? OR (f.changed_at = ? AND f.id < ?))");
      values.push(changedAt, changedAt, id);
    }
    const role = q.scope === "shared" ? "s.role" : "NULL";
    // Bound the work even if thousands of names need Unicode comparison.
    const scan = needle ? 3 * q.limit : q.limit;
    const { results } = await this.db
      .prepare(
        `SELECT ${FILE}, ${role} AS role FROM ${from} WHERE ${conditions.join(" AND ")}
         ORDER BY f.changed_at DESC, f.id DESC LIMIT ?`,
      )
      .bind(...values, scan + 1)
      .all<FileRow & { role: "viewer" | "editor" | null }>();
    const scanned = results.slice(0, scan);
    const matches = needle
      ? scanned.filter((row) => searchKey(row.name).includes(needle))
      : scanned;
    const rows = matches.slice(0, q.limit);
    // Stop at the last match returned when more matches are waiting. Otherwise skip
    // the entire examined range, including a page with no matching names.
    const last =
      matches.length > q.limit ? rows.at(-1) : results.length > scan ? scanned.at(-1) : null;
    return { rows, next: last ? `${last.changedAt},${last.id}` : null };
  }

  /** How many files of each kind a scope holds. */
  async counts(member: string, scope: Scope): Promise<Record<FileKind, number>> {
    const { from, where, binds } = scoped(member, scope);
    const { results } = await this.db
      .prepare(`SELECT f.kind AS kind, COUNT(*) AS n FROM ${from} WHERE ${where} GROUP BY f.kind`)
      .bind(...binds)
      .all<{ kind: FileKind; n: number }>();
    const counts = Object.fromEntries(KINDS.map((kind) => [kind.id, 0])) as Record<
      FileKind,
      number
    >;
    for (const row of results) if (row.kind in counts) counts[row.kind] = row.n;
    return counts;
  }

  /**
   * Every kept version of everything a person owns, deleted files included, plus what their
   * unfinished uploads declared. Bytes that two versions share are counted once.
   */
  async used(owner: string): Promise<number> {
    const row = await this.db
      .prepare(
        `SELECT
           (SELECT COALESCE(SUM(bytes), 0) FROM (
              SELECT DISTINCT v.store, v.bytes FROM file_versions v
              JOIN files f ON f.id = v.file_id WHERE f.owner = ?)) +
           (SELECT COALESCE(SUM(bytes), 0) FROM file_uploads WHERE owner = ?) AS used`,
      )
      .bind(owner, owner)
      .first<{ used: number }>();
    return row?.used ?? 0;
  }

  /**
   * The file and its first version, together. Given the upload it came from, it is made only
   * while that upload is under way, and the upload is forgotten in the same step, so one upload
   * never makes two files. With `most`, it is made only while everything its owner keeps, their
   * other uploads under way, and this file come to at most `most` bytes, checked in the same
   * statement. False when the upload was already finished or it did not fit: then nothing is made.
   */
  async create(file: FileRow, upload?: string, most?: number): Promise<boolean> {
    const [made] = await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO files (id, owner, name, kind, version, bytes, store, thumb, made_by,
             created_at, changed_at, changed_by, deleted_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
           WHERE (? IS NULL OR EXISTS (SELECT 1 FROM file_uploads WHERE id = ?))
             AND (SELECT COALESCE(SUM(bytes), 0) FROM (
                    SELECT DISTINCT v.store, v.bytes FROM file_versions v
                    JOIN files f ON f.id = v.file_id WHERE f.owner = ?))
               + (SELECT COALESCE(SUM(bytes), 0) FROM file_uploads WHERE owner = ? AND id IS NOT ?)
               + ? <= ?`,
        )
        .bind(
          file.id,
          file.owner,
          file.name,
          file.kind,
          file.version,
          file.bytes,
          file.store,
          file.thumb,
          file.madeBy,
          file.createdAt,
          file.changedAt,
          file.changedBy,
          file.deletedAt,
          upload ?? null,
          upload ?? null,
          file.owner,
          file.owner,
          upload ?? null,
          file.bytes,
          most ?? Number.MAX_SAFE_INTEGER,
        ),
      this.db
        .prepare(
          `INSERT INTO file_versions (file_id, version, store, bytes, at, by)
           SELECT ?, ?, ?, ?, ?, ? WHERE changes() = 1`,
        )
        .bind(file.id, file.version, file.store, file.bytes, file.changedAt, file.changedBy),
      this.db
        .prepare("DELETE FROM file_uploads WHERE id = ? AND changes() = 1")
        .bind(upload ?? null),
    ]);
    return made.meta.changes === 1;
  }

  /**
   * Makes `next` the newest version, only if the file is still at `base` and is not deleted, and,
   * given the upload it came from, only while that upload is under way; the upload is then
   * forgotten in the same step. False when any of that did not hold: then nothing is changed.
   * The statements run as one, so of two people saving from the same version exactly one is
   * kept, and one upload is never saved twice.
   */
  async advance(id: string, base: number, next: VersionRow, upload?: string): Promise<boolean> {
    const [moved] = await this.db.batch([
      this.db
        .prepare(
          `UPDATE files SET version = ?, bytes = ?, store = ?, changed_at = ?, changed_by = ?
           WHERE id = ? AND version = ? AND deleted_at IS NULL
             AND (? IS NULL OR EXISTS (SELECT 1 FROM file_uploads WHERE id = ?))`,
        )
        .bind(
          next.version,
          next.bytes,
          next.store,
          next.at,
          next.by,
          id,
          base,
          upload ?? null,
          upload ?? null,
        ),
      this.db
        .prepare(
          `INSERT INTO file_versions (file_id, version, store, bytes, at, by)
           SELECT ?, ?, ?, ?, ?, ? WHERE changes() = 1`,
        )
        .bind(id, next.version, next.store, next.bytes, next.at, next.by),
      this.db
        .prepare("DELETE FROM file_uploads WHERE id = ? AND changes() = 1")
        .bind(upload ?? null),
    ]);
    return moved.meta.changes === 1;
  }

  async rename(id: string, name: string, kind: FileKind, by: string, at: string): Promise<void> {
    await this.db
      .prepare("UPDATE files SET name = ?, kind = ?, changed_by = ?, changed_at = ? WHERE id = ?")
      .bind(name, kind, by, at, id)
      .run();
  }

  /** Marks a file deleted since `at`, or brings it back with null. */
  async setDeleted(id: string, at: string | null): Promise<void> {
    await this.db.prepare("UPDATE files SET deleted_at = ? WHERE id = ?").bind(at, id).run();
  }

  async setThumb(id: string, thumb: string | null): Promise<void> {
    await this.db.prepare("UPDATE files SET thumb = ? WHERE id = ?").bind(thumb, id).run();
  }

  /** The versions kept of a file, newest first. */
  async versions(id: string): Promise<VersionRow[]> {
    const { results } = await this.db
      .prepare(`SELECT ${VERSION} FROM file_versions WHERE file_id = ? ORDER BY version DESC`)
      .bind(id)
      .all<VersionRow>();
    return results;
  }

  async dropVersions(id: string, versions: readonly number[]): Promise<void> {
    if (!versions.length) return;
    await this.db
      .prepare(
        `DELETE FROM file_versions WHERE file_id = ? AND version IN (${versions.map(() => "?").join(", ")})`,
      )
      .bind(id, ...versions)
      .run();
  }

  /** Whether any kept version still reads these bytes. */
  async storeInUse(store: string): Promise<boolean> {
    return Boolean(
      await this.db
        .prepare("SELECT 1 FROM file_versions WHERE store = ? LIMIT 1")
        .bind(store)
        .first(),
    );
  }

  async shares(id: string): Promise<ShareRow[]> {
    const { results } = await this.db
      .prepare(
        "SELECT file_id AS fileId, member, role, by, at FROM file_shares WHERE file_id = ? ORDER BY at, member",
      )
      .bind(id)
      .all<ShareRow>();
    return results;
  }

  /** Adds a person, or changes what they are. */
  async share(row: ShareRow): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO file_shares (file_id, member, role, by, at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (file_id, member) DO UPDATE SET role = excluded.role, by = excluded.by, at = excluded.at`,
      )
      .bind(row.fileId, row.member, row.role, row.by, row.at)
      .run();
  }

  async unshare(id: string, member: string): Promise<void> {
    await this.db
      .prepare("DELETE FROM file_shares WHERE file_id = ? AND member = ?")
      .bind(id, member)
      .run();
  }

  /** How many uploads this person has under way. */
  async openUploads(by: string): Promise<number> {
    const row = await this.db
      .prepare("SELECT COUNT(*) AS n FROM file_uploads WHERE by = ?")
      .bind(by)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  /**
   * Notes a new upload, and with `most` only while it fits: the uploader has fewer than
   * `most.uploads` under way, and what the owner keeps plus this is at most `most.bytes`. The
   * check and the note are one statement, so uploads started at the same moment cannot each
   * slip past the limits. False when it did not fit; then nothing is noted.
   */
  async startUpload(row: UploadRow, most?: { uploads: number; bytes: number }): Promise<boolean> {
    const limits = most ?? { uploads: Number.MAX_SAFE_INTEGER, bytes: Number.MAX_SAFE_INTEGER };
    const noted = await this.db
      .prepare(
        `INSERT INTO file_uploads (id, owner, by, file_id, base, name, bytes, store, upload, pieces, expires_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT COUNT(*) FROM file_uploads WHERE by = ?) < ?
           AND (SELECT COALESCE(SUM(bytes), 0) FROM (
                  SELECT DISTINCT v.store, v.bytes FROM file_versions v
                  JOIN files f ON f.id = v.file_id WHERE f.owner = ?))
             + (SELECT COALESCE(SUM(bytes), 0) FROM file_uploads WHERE owner = ?) + ? <= ?`,
      )
      .bind(
        row.id,
        row.owner,
        row.by,
        row.fileId,
        row.base,
        row.name,
        row.bytes,
        row.store,
        row.upload,
        JSON.stringify(row.pieces),
        row.expiresAt,
        row.by,
        limits.uploads,
        row.owner,
        row.owner,
        row.bytes,
        limits.bytes,
      )
      .run();
    return noted.meta.changes === 1;
  }

  async upload(id: string): Promise<UploadRow | null> {
    const row = await this.db
      .prepare(`SELECT ${UPLOAD} FROM file_uploads WHERE id = ?`)
      .bind(id)
      .first<StoredUpload>();
    return row ? toUpload(row) : null;
  }

  /**
   * Notes a piece the bucket took, in place of any earlier piece with the same number. It is
   * one statement, so pieces that arrive together are all kept.
   */
  async keepPiece(id: string, piece: Piece): Promise<void> {
    await this.db
      .prepare(
        `UPDATE file_uploads SET pieces = (
           SELECT json_group_array(json(value)) FROM (
             SELECT value FROM json_each(file_uploads.pieces) WHERE json_extract(value, '$.n') != ?
             UNION ALL SELECT ?
           )
         ) WHERE id = ?`,
      )
      .bind(piece.n, JSON.stringify({ n: piece.n, etag: piece.etag, bytes: piece.bytes }), id)
      .run();
  }

  /**
   * Notes that an upload's pieces were joined into its object: it then has no unfinished upload
   * in the bucket, and `upload` reads as empty.
   */
  async joinedUpload(id: string): Promise<void> {
    await this.db.prepare("UPDATE file_uploads SET upload = '' WHERE id = ?").bind(id).run();
  }

  async endUpload(id: string): Promise<void> {
    await this.db.prepare("DELETE FROM file_uploads WHERE id = ?").bind(id).run();
  }

  /** Up to `limit` of each: files deleted before `binBefore`, and uploads that expired before `now`. */
  async due(
    now: string,
    binBefore: string,
    limit: number,
  ): Promise<{ files: FileRow[]; uploads: UploadRow[] }> {
    const [files, uploads] = await this.db.batch<FileRow | StoredUpload>([
      this.db
        .prepare(
          `SELECT ${FILE} FROM files f WHERE f.deleted_at IS NOT NULL AND f.deleted_at < ?
           ORDER BY f.deleted_at, f.id LIMIT ?`,
        )
        .bind(binBefore, limit),
      this.db
        .prepare(
          `SELECT ${UPLOAD} FROM file_uploads WHERE expires_at < ? ORDER BY expires_at, id LIMIT ?`,
        )
        .bind(now, limit),
    ]);
    return {
      files: files.results as FileRow[],
      uploads: (uploads.results as StoredUpload[]).map(toUpload),
    };
  }

  /** Removes a file with its versions and shares. Its bytes are removed before this is asked. */
  async forget(id: string): Promise<void> {
    await this.db.batch([
      this.db.prepare("DELETE FROM file_versions WHERE file_id = ?").bind(id),
      this.db.prepare("DELETE FROM file_shares WHERE file_id = ?").bind(id),
      this.db.prepare("DELETE FROM files WHERE id = ?").bind(id),
    ]);
  }

  /** How many files each person owns and how much they take, largest first. Sizes only. */
  async totals(): Promise<{ owner: string; files: number; bytes: number }[]> {
    const { results } = await this.db
      .prepare(
        `SELECT o.owner AS owner,
           (SELECT COUNT(*) FROM files WHERE owner = o.owner) AS files,
           SUM(o.bytes) AS bytes
         FROM (SELECT DISTINCT f.owner, v.store, v.bytes FROM files f
               JOIN file_versions v ON v.file_id = f.id) o
         GROUP BY o.owner ORDER BY bytes DESC, o.owner`,
      )
      .all<{ owner: string; files: number; bytes: number }>();
    return results;
  }
}
