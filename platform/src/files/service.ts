// Every rule about who may do what with a file (docs/files.md). The caller has already worked
// out who is signed in and that they are an active member; `me` is always that member. What
// they are on a file is worked out here, on every call: its owner, someone its owner shared it
// with, or nobody, who is told there is no such file. A Slice admin may open any file that is
// not deleted, as a viewer, and each time they open one nobody shared with them it is noted.
import { MembershipError, type Member, type State } from "../membership/contracts";
import { imageType } from "../membership/photo";
import type { FileBytes, Piece } from "./bytes";
import type { FileRecords, FileRow, UploadRow } from "./records";
import {
  FILE_LIMITS,
  KINDS,
  byteHeaders,
  cleanName,
  kindOf,
  parseRange,
  served,
  type FileKind,
} from "./rules";

export type FileRole = "owner" | "editor" | "viewer";
/** A file as a person is told about it. */
export type FileView = {
  id: string;
  name: string;
  kind: FileKind;
  bytes: number;
  version: number;
  /** What the person asking is on it. */
  role: FileRole;
  owner: { id: string; name: string };
  changedAt: string;
  changedBy: { id: string; name: string };
  /** The app that made it; null for an upload. */
  madeBy: string | null;
  deletedAt: string | null;
  /** Whether it has a small picture of itself. */
  thumb: boolean;
  /** How the page draws it, if a browser can. */
  draw: ReturnType<typeof served>["draw"];
};

const SAVED_OVER = "Someone saved a newer version while you were working.";
const OVER_ALLOWANCE =
  "That would take you over your 5 GB. Delete something first, and empty Deleted.";

/**
 * Thrown when a save started from a version that is no longer the newest. The upload is kept,
 * so the person can still keep their work as a separate copy.
 */
export class SavedOver extends MembershipError {
  constructor(
    /** The version the file is at now. */
    public current: number,
    public upload: string,
  ) {
    super(409, SAVED_OVER);
  }
}

const noFile = () => new MembershipError(404, "There is no file here.");
const noUpload = () => new MembershipError(404, "There is no upload here.");
const notYours = () => new MembershipError(403, "Only the file's owner can do that.");
const cannotChange = () => new MembershipError(403, "You can open this file, but not change it.");
const binned = () => new MembershipError(409, "Bring the file back first.");

/** One person a file is shared with, and what they are on it. */
export type Shared = { member: { id: string; name: string }; role: "viewer" | "editor" };

const SCOPES = ["yours", "shared", "deleted"] as const;
const THUMB_ENDING = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

/**
 * Notes a Slice admin looking at a file nobody shared with them: its details, its bytes or its
 * small picture. It names no file: only IDs.
 */
function noteAdmin(admin: string, file: FileRow, what: "details" | "bytes" | "small picture") {
  console.info(
    JSON.stringify({ event: "files.admin_opened", what, admin, file: file.id, owner: file.owner }),
  );
}

/** Notes a failure to clear something up. It names no file: only IDs, and what went wrong. */
function report(what: string, id: string, error: unknown): void {
  console.error(
    JSON.stringify({
      event: "files.cleanup_failed",
      what,
      id,
      message: error instanceof Error ? error.message : String(error),
    }),
  );
}

/** 22 characters chosen at random, safe in an address. */
function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/** A person as a file names them. Someone no longer in Slice's list is a former member. */
const person = (state: State, id: string) => ({
  id,
  name: state.members.find((member) => member.id === id)?.name ?? "Former member",
});

/** How many pieces a file of this size arrives in. */
const piecesOf = (bytes: number) => Math.ceil(bytes / FILE_LIMITS.pieceBytes);

/** The name a copy is kept under: "deck (copy).pptx", cut to fit the longest name allowed. */
function copyName(name: string): string {
  const dot = name.lastIndexOf(".");
  const [base, ending] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  const added = ` (copy)${ending}`;
  const room = Math.max(1, FILE_LIMITS.nameChars - [...added].length);
  return `${[...base].slice(0, room).join("").trimEnd()}${added}`;
}

export class Files {
  private readonly records: FileRecords;
  private readonly bytes: FileBytes;
  private readonly now: () => Date;
  private readonly id: () => string;

  constructor(deps: {
    records: FileRecords;
    bytes: FileBytes;
    now?: () => Date;
    id?: () => string;
  }) {
    this.records = deps.records;
    this.bytes = deps.bytes;
    this.now = deps.now ?? (() => new Date());
    this.id = deps.id ?? randomId;
  }

  /**
   * What this person is on a file: its owner, what its owner shared it as, or, for a Slice admin,
   * a viewer. Nothing for anyone else.
   */
  private async roleOn(me: Member, file: FileRow): Promise<FileRole | null> {
    return (await this.access(me, file))?.role ?? null;
  }

  /** As roleOn, and whether the person is in only because they are a Slice admin. */
  private async access(
    me: Member,
    file: FileRow,
  ): Promise<{ role: FileRole; asAdmin: boolean } | null> {
    if (file.owner === me.id) return { role: "owner", asAdmin: false };
    // A deleted file is its owner's alone until it is brought back.
    if (file.deletedAt) return null;
    const shared = await this.records.roleOf(file.id, me.id);
    if (shared) return { role: shared, asAdmin: false };
    return me.owner === true ? { role: "viewer", asAdmin: true } : null;
  }

  /**
   * What this person is on a file that is in use, with what an app is told of it, and without a
   * Slice admin's reach: a file an admin could open only as an admin is answered like none, and
   * so is a deleted one, even to its owner. For a member app the person handed the file to
   * (src/files/opens.ts). Nothing is noted, since nothing an admin alone could see is told.
   */
  async inUse(
    me: Member,
    id: string,
  ): Promise<{
    name: string;
    kind: FileKind;
    bytes: number;
    version: number;
    role: FileRole;
  } | null> {
    const file = await this.records.file(id);
    if (!file || file.deletedAt) return null;
    const access = await this.access(me, file);
    if (!access || access.asAdmin) return null;
    const { name, kind, bytes, version } = file;
    return { name, kind, bytes, version, role: access.role };
  }

  /** The file, if this person may put a newer version in its place; otherwise there is none. */
  private async replaceable(me: Member, id: string): Promise<FileRow> {
    const file = await this.records.file(id);
    if (!file || file.deletedAt) throw noFile();
    const role = await this.roleOn(me, file);
    if (role !== "owner" && role !== "editor") throw noFile();
    return file;
  }

  private view(file: FileRow, role: FileRole, state: State): FileView {
    const named = (id: string) => person(state, id);
    return {
      id: file.id,
      name: file.name,
      kind: file.kind,
      bytes: file.bytes,
      version: file.version,
      role,
      owner: named(file.owner),
      changedAt: file.changedAt,
      changedBy: named(file.changedBy),
      madeBy: file.madeBy,
      deletedAt: file.deletedAt,
      thumb: file.thumb !== null,
      draw: served(file.name).draw,
    };
  }

  /** This person's own upload, while it is still being taken; otherwise there is none. */
  private async ownUpload(me: Member, upload: string): Promise<UploadRow> {
    const row = await this.records.upload(upload);
    if (!row || row.by !== me.id || row.expiresAt <= this.now().toISOString()) throw noUpload();
    return row;
  }

  /**
   * The file this person's upload would put a newer version of, or null when it is of a new
   * file. For what finishes a save on someone's behalf and has its own say over the file
   * (src/files/opens.ts).
   */
  async replacing(me: Member, upload: string): Promise<string | null> {
    return (await this.ownUpload(me, upload)).fileId;
  }

  /**
   * Removes what an upload holds in the bucket, whether or not its pieces were joined. Bytes a
   * saved file reads are left alone: an upload's record can outlast a save that succeeded.
   */
  private async dropUpload(row: UploadRow): Promise<void> {
    if (row.upload) await this.bytes.abort(row.store, row.upload);
    else if (!(await this.records.storeInUse(row.store))) await this.bytes.delete([row.store]);
  }

  /**
   * Begins an upload: of a new file, or of a newer version of one the person owns or edits.
   * The size is declared here and held against the owner's allowance until the upload ends.
   */
  async start(
    me: Member,
    input: { name: unknown; bytes: unknown; replaces?: { id: string; version: number } },
  ): Promise<{ upload: string; pieces: number; pieceBytes: number }> {
    const asked = cleanName(input.name);
    const size = input.bytes;
    if (typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0)
      throw new MembershipError(400, "Say how large the file is, in whole bytes above zero.");
    if (size > FILE_LIMITS.fileBytes) throw new MembershipError(413, "A file can be up to 1 GB.");
    const replaces = input.replaces as unknown;
    let file: FileRow | null = null;
    let base: number | null = null;
    if (replaces !== undefined && replaces !== null) {
      const { id, version } = replaces as { id?: unknown; version?: unknown };
      if (
        typeof replaces !== "object" ||
        typeof id !== "string" ||
        typeof version !== "number" ||
        !Number.isSafeInteger(version) ||
        version < 1
      )
        throw new MembershipError(400, "Say which file this replaces, and from which version.");
      file = await this.replaceable(me, id);
      base = version;
    }
    const owner = file?.owner ?? me.id;
    const tooMany = () =>
      new MembershipError(429, "You have 20 uploads under way. Finish or cancel one first.");
    const tooMuch = () =>
      new MembershipError(
        413,
        owner === me.id ? OVER_ALLOWANCE : "That would take the file's owner over their 5 GB.",
      );
    // Asked first so that the usual refusal costs the bucket nothing. The limits are held for
    // certain where the upload is noted, below.
    const crowded = async () => (await this.records.openUploads(me.id)) >= FILE_LIMITS.openUploads;
    if (await crowded()) throw tooMany();
    if ((await this.records.used(owner)) + size > FILE_LIMITS.personBytes) throw tooMuch();
    const id = this.id();
    // A new file takes its upload's ID. Two saves never share a name in the bucket.
    const store = `files/${file?.id ?? id}/${this.id()}`;
    const upload = await this.bytes.start(store);
    let noted: boolean;
    try {
      noted = await this.records.startUpload(
        {
          id,
          owner,
          by: me.id,
          fileId: file?.id ?? null,
          base,
          // A newer version keeps the file's name, whatever the upload was called.
          name: file?.name ?? asked,
          bytes: size,
          store,
          upload,
          pieces: [],
          expiresAt: new Date(
            this.now().getTime() + FILE_LIMITS.uploadHours * 3600_000,
          ).toISOString(),
        },
        { uploads: FILE_LIMITS.openUploads, bytes: FILE_LIMITS.personBytes },
      );
    } catch (error) {
      await this.bytes.abort(store, upload).catch(() => undefined);
      throw error;
    }
    if (!noted) {
      // Another upload started in the same moment and took the room.
      await this.bytes.abort(store, upload).catch(() => undefined);
      throw (await crowded()) ? tooMany() : tooMuch();
    }
    return { upload: id, pieces: piecesOf(size), pieceBytes: FILE_LIMITS.pieceBytes };
  }

  /** Takes one piece of the person's own upload. A piece sent again takes the earlier one's place. */
  async piece(
    me: Member,
    upload: string,
    n: number,
    body: ArrayBuffer,
  ): Promise<{ piece: number }> {
    const row = await this.ownUpload(me, upload);
    const count = piecesOf(row.bytes);
    if (!Number.isSafeInteger(n) || n < 1 || n > count)
      throw new MembershipError(400, "That is not one of this upload's pieces.");
    if (body.byteLength > FILE_LIMITS.pieceBytes)
      throw new MembershipError(413, "A piece of an upload can be up to 8 MB.");
    const expected =
      n < count ? FILE_LIMITS.pieceBytes : row.bytes - (count - 1) * FILE_LIMITS.pieceBytes;
    if (body.byteLength !== expected)
      throw new MembershipError(400, "That piece is not the size it should be.");
    if (!row.upload) throw new MembershipError(400, "Every piece of this upload has arrived.");
    if (row.fileId) await this.replaceable(me, row.fileId);
    let piece: Piece;
    try {
      piece = await this.bytes.piece(row.store, row.upload, n, body);
    } catch (error) {
      // Given up while this piece was on its way: there is no upload any more.
      if (!(await this.records.upload(upload))) throw noUpload();
      throw error;
    }
    await this.records.keepPiece(upload, piece);
    return { piece: n };
  }

  /**
   * Finishes an upload. A new file becomes version 1. A newer version is saved only if the
   * file is still at the version the person started from; otherwise SavedOver is thrown and
   * nothing of theirs is lost: asking again with `copy` keeps it as a file of their own.
   * `madeBy` is the member app whose page sent it: a file this makes, new or a copy, is recorded
   * as that app's work. A newer version of a file that is already there stays whose it was.
   */
  async done(
    me: Member,
    state: State,
    upload: string,
    options: { copy?: boolean; madeBy?: string } = {},
  ): Promise<FileView> {
    const row = await this.ownUpload(me, upload);
    const copy = options.copy === true && row.fileId !== null;
    const replaced = row.fileId && !copy ? await this.replaceable(me, row.fileId) : null;
    if (copy) {
      // A copy is its keeper's own, so it is their allowance it has to fit in. Asked first so the
      // usual refusal costs nothing; it is held for certain where the copy is written, below.
      const mine = (await this.records.used(me.id)) - (row.owner === me.id ? row.bytes : 0);
      if (mine + row.bytes > FILE_LIMITS.personBytes)
        throw new MembershipError(413, OVER_ALLOWANCE);
    }
    await this.join(row);
    const at = this.now().toISOString();
    if (replaced && row.base !== null) {
      const next = {
        fileId: replaced.id,
        version: row.base + 1,
        store: row.store,
        bytes: row.bytes,
        at,
        by: me.id,
      };
      if (
        replaced.version !== row.base ||
        !(await this.records.advance(replaced.id, row.base, next, upload))
      ) {
        // The same upload was finished at the same moment by another request, which saved it.
        if (!(await this.records.upload(upload))) throw noUpload();
        throw new SavedOver((await this.records.file(replaced.id))?.version ?? row.base, upload);
      }
      await this.settle(replaced);
      const file = (await this.records.file(replaced.id)) ?? replaced;
      return this.view(file, replaced.owner === me.id ? "owner" : "editor", state);
    }
    const name = copy ? copyName(row.name) : row.name;
    const file: FileRow = {
      id: copy ? this.id() : row.id,
      owner: me.id,
      name,
      kind: kindOf(name),
      version: 1,
      bytes: row.bytes,
      store: row.store,
      thumb: null,
      madeBy: options.madeBy ?? null,
      createdAt: at,
      changedAt: at,
      changedBy: me.id,
      deletedAt: null,
    };
    let made: boolean;
    try {
      made = await this.records.create(file, upload, copy ? FILE_LIMITS.personBytes : undefined);
    } catch (error) {
      // Bytes with no record would be kept for ever and listed nowhere. Bytes another request
      // saved from the same upload are not this one's to remove.
      if (!(await this.records.storeInUse(row.store).catch(() => true)))
        await this.bytes.delete([row.store]).catch(() => undefined);
      await this.records.endUpload(upload).catch(() => undefined);
      throw error;
    }
    if (!made) {
      // The same upload was finished at the same moment by another request, which kept the file;
      // or another copy kept in that moment took the room this one needed. Then the upload stays.
      if (copy && (await this.records.upload(upload)))
        throw new MembershipError(413, OVER_ALLOWANCE);
      throw noUpload();
    }
    return this.view(file, "owner", state);
  }

  /**
   * Joins an upload's pieces into one object, once. An upload that is missing a piece, or is
   * not the size it declared, is given up: none of it is kept.
   */
  private async join(row: UploadRow): Promise<void> {
    if (!row.upload) return;
    const count = piecesOf(row.bytes);
    const whole =
      row.pieces.length === count && row.pieces.every((piece, at) => piece.n === at + 1);
    if (!whole) {
      await this.bytes.abort(row.store, row.upload);
      await this.records.endUpload(row.id);
      throw new MembershipError(400, "A piece of the upload is missing. Upload the file again.");
    }
    const size = await this.bytes.finish(row.store, row.upload, row.pieces);
    if (size !== row.bytes) {
      await this.bytes.delete([row.store]);
      await this.records.endUpload(row.id);
      throw new MembershipError(400, "The file is not the size it said. Upload it again.");
    }
    await this.records.joinedUpload(row.id);
  }

  /** Gives the person's own upload up. Nothing of it is kept. */
  async cancel(me: Member, upload: string): Promise<void> {
    const row = await this.ownUpload(me, upload);
    await this.dropUpload(row);
    await this.records.endUpload(upload);
  }

  /** The file and what this person is on it; for anyone who is nothing on it, there is none. */
  private async found(
    me: Member,
    id: string,
  ): Promise<{ file: FileRow; role: FileRole; asAdmin: boolean }> {
    const file = await this.records.file(id);
    const access = file ? await this.access(me, file) : null;
    if (!file || !access) throw noFile();
    return { file, ...access };
  }

  /** The file, for its owner alone. */
  private async owned(me: Member, id: string): Promise<FileRow> {
    const { file, role } = await this.found(me, id);
    if (role !== "owner") throw notYours();
    return file;
  }

  /** The file, for its owner or an editor, while it is not deleted. */
  private async changeable(me: Member, id: string): Promise<{ file: FileRow; role: FileRole }> {
    const found = await this.found(me, id);
    if (found.role === "viewer") throw cannotChange();
    if (found.file.deletedAt) throw binned();
    return found;
  }

  /**
   * After a newer version is saved: drops the small picture, which showed the earlier one, and
   * the versions beyond those kept. Bytes go before the record of them, so nothing is listed
   * that cannot be read. A failure here does not undo the save; the next save tries again.
   */
  private async settle(before: FileRow): Promise<void> {
    try {
      if (before.thumb) {
        await this.bytes.delete([before.thumb]);
        await this.records.setThumb(before.id, null);
      }
      const versions = await this.records.versions(before.id);
      const keep =
        (versions[0]?.bytes ?? 0) > FILE_LIMITS.largeBytes
          ? FILE_LIMITS.versionsLarge
          : FILE_LIMITS.versions;
      const dropped = versions.slice(keep);
      if (!dropped.length) return;
      // A version brought back reads the bytes of the one it came from.
      const needed = new Set(versions.slice(0, keep).map((version) => version.store));
      const gone = [...new Set(dropped.map((version) => version.store))].filter(
        (store) => !needed.has(store),
      );
      await this.bytes.delete(gone);
      await this.records.dropVersions(
        before.id,
        dropped.map((version) => version.version),
      );
    } catch (error) {
      report("versions", before.id, error);
    }
  }

  /**
   * One page of the person's files: their own unless another scope is asked for. It clears up
   * first, a little at a time, and answers whether or not that worked.
   */
  async list(
    me: Member,
    state: State,
    q: { scope?: string; kind?: string; search?: string; after?: string; member?: string },
  ): Promise<{
    files: FileView[];
    counts: Record<FileKind, number>;
    used: number;
    allowance: number;
    next: string | null;
    admin: boolean;
  }> {
    const scope = SCOPES.find((known) => known === (q.scope ?? "yours"));
    if (!scope) throw new MembershipError(400, "Choose your files, shared files or deleted files.");
    // A Slice admin may list one member's files in use, to open them; nobody else may.
    const whose = q.member && q.member !== me.id ? q.member : me.id;
    if (whose !== me.id) {
      if (me.owner !== true)
        throw new MembershipError(403, "Only a Slice admin can see another member's files.");
      if (scope !== "yours")
        throw new MembershipError(400, "An admin sees only a member's files in use.");
      console.info(JSON.stringify({ event: "files.admin_listed", admin: me.id, member: whose }));
    }
    const kind = KINDS.find((known) => known.id === q.kind)?.id;
    if (q.kind !== undefined && !kind) throw new MembershipError(400, "Choose a kind of file.");
    if (q.after !== undefined && !/^[^,]+,[A-Za-z0-9_-]+$/.test(q.after))
      throw new MembershipError(400, "That place in the list is not one Files gave.");
    await this.sweep().catch((error: unknown) => report("sweep", "", error));
    const search = q.search?.trim().slice(0, FILE_LIMITS.nameChars) || undefined;
    const [listed, counts, used] = await Promise.all([
      this.records.list({
        member: whose,
        scope,
        kind,
        search,
        after: q.after,
        limit: FILE_LIMITS.page,
      }),
      this.records.counts(whose, scope),
      this.records.used(whose),
    ]);
    return {
      files: listed.rows.map((row) =>
        this.view(row, whose === me.id ? (row.role ?? "owner") : "viewer", state),
      ),
      counts,
      used,
      allowance: FILE_LIMITS.personBytes,
      next: listed.next,
      admin: me.owner === true,
    };
  }

  /** A file and the versions kept of it, newest first. */
  async about(
    me: Member,
    state: State,
    id: string,
  ): Promise<
    FileView & {
      versions: { version: number; bytes: number; at: string; by: { id: string; name: string } }[];
      /** For the owner only. */
      shares?: Shared[];
    }
  > {
    const { file, role, asAdmin } = await this.found(me, id);
    if (asAdmin) noteAdmin(me.id, file, "details");
    const view = this.view(file, role, state);
    const versions = await this.records.versions(id);
    return {
      ...view,
      // Who else can open a file is its owner's to know.
      ...(role === "owner" ? { shares: await this.sharedWith(id, state) } : {}),
      versions: versions.map((version) => ({
        version: version.version,
        bytes: version.bytes,
        at: version.at,
        by: person(state, version.by),
      })),
    };
  }

  /**
   * A file's bytes, or the part of them a Range header asks for, with the headers that keep
   * them from acting as a page. `version` reads an earlier version that is still kept.
   */
  async content(
    me: Member,
    id: string,
    options: { version?: number; range: string | null; download: boolean },
  ): Promise<{
    status: 200 | 206 | 416;
    body: ReadableStream<Uint8Array> | null;
    headers: Record<string, string>;
  }> {
    const { file, asAdmin } = await this.found(me, id);
    if (asAdmin) noteAdmin(me.id, file, "bytes");
    let { store, bytes: size } = file;
    if (options.version !== undefined && options.version !== file.version) {
      const kept = (await this.records.versions(id)).find(
        (version) => version.version === options.version,
      );
      if (!kept) throw noFile();
      ({ store, bytes: size } = kept);
    }
    const headers = byteHeaders(file.name, store, options.download);
    const range = parseRange(options.range, size);
    if (range === "none")
      return {
        status: 416,
        body: null,
        headers: { ...headers, "Content-Range": `bytes */${size}` },
      };
    const object = await this.bytes.get(store, range === "all" ? undefined : range);
    if (!object) {
      report("read", id, "The bucket has no object for a listed version.");
      throw new MembershipError(500, "This file could not be read. Try again.");
    }
    if (range === "all")
      return {
        status: 200,
        body: object.body,
        headers: { ...headers, "Content-Length": String(size) },
      };
    return {
      status: 206,
      body: object.body,
      headers: {
        ...headers,
        "Content-Range": `bytes ${range.offset}-${range.offset + range.length - 1}/${size}`,
        "Content-Length": String(range.length),
      },
    };
  }

  /** Renames a file, for its owner. Its kind follows its new name; no version is made. */
  async rename(me: Member, state: State, id: string, name: unknown): Promise<FileView> {
    const file = await this.owned(me, id);
    if (file.deletedAt) throw binned();
    const clean = cleanName(name);
    const at = this.now().toISOString();
    await this.records.rename(id, clean, kindOf(clean), me.id, at);
    return this.view(
      { ...file, name: clean, kind: kindOf(clean), changedBy: me.id, changedAt: at },
      "owner",
      state,
    );
  }

  /** Moves a file to Deleted, for its owner. It waits there 30 days and still counts. */
  async remove(me: Member, id: string): Promise<void> {
    const file = await this.owned(me, id);
    if (!file.deletedAt) await this.records.setDeleted(id, this.now().toISOString());
  }

  /** Brings a deleted file back, for its owner, to everyone it was shared with. */
  async restore(me: Member, state: State, id: string): Promise<FileView> {
    const file = await this.owned(me, id);
    await this.records.setDeleted(id, null);
    return this.view({ ...file, deletedAt: null }, "owner", state);
  }

  /**
   * Makes an earlier version the newest again, for the owner or an editor. It reads the same
   * bytes as the version it came from: nothing is copied, and nothing in between is lost.
   */
  async bringBack(me: Member, state: State, id: string, version: number): Promise<FileView> {
    const { file, role } = await this.changeable(me, id);
    const kept = (await this.records.versions(id)).find((item) => item.version === version);
    if (!kept) throw noFile();
    if (version === file.version)
      throw new MembershipError(400, "That is already the newest version.");
    const at = this.now().toISOString();
    const next = { ...kept, version: file.version + 1, at, by: me.id };
    if (!(await this.records.advance(id, file.version, next)))
      throw new MembershipError(409, SAVED_OVER);
    await this.settle(file);
    return this.view((await this.records.file(id)) ?? file, role, state);
  }

  /** A picture's small copy of itself, or null when it has none. */
  async thumb(
    me: Member,
    id: string,
  ): Promise<{ body: ReadableStream<Uint8Array>; headers: Record<string, string> } | null> {
    const { file, asAdmin } = await this.found(me, id);
    if (asAdmin) noteAdmin(me.id, file, "small picture");
    const object = file.thumb ? await this.bytes.get(file.thumb) : null;
    if (!file.thumb || !object) return null;
    return {
      body: object.body,
      headers: {
        ...byteHeaders(file.thumb.slice(file.thumb.lastIndexOf("/") + 1), file.thumb),
        "Content-Length": String(object.bytes),
      },
    };
  }

  /**
   * Keeps a small copy of a picture, made by the page that uploaded it, for the owner or an
   * editor. It must be a JPEG, PNG or WebP by its own first bytes, whatever it was called.
   */
  async setThumb(me: Member, id: string, body: ArrayBuffer): Promise<void> {
    const { file } = await this.changeable(me, id);
    if (file.kind !== "picture")
      throw new MembershipError(400, "Only a picture has a small copy of itself.");
    if (body.byteLength > FILE_LIMITS.thumbBytes)
      throw new MembershipError(413, "A picture's small copy can be up to 200 KB.");
    const type = imageType(new Uint8Array(body));
    if (!type)
      throw new MembershipError(415, "A picture's small copy must be a JPEG, PNG or WebP.");
    const key = `thumbs/${id}/${this.id()}.${THUMB_ENDING[type]}`;
    await this.bytes.put(key, body);
    await this.records.setThumb(id, key);
    if (file.thumb)
      await this.bytes.delete([file.thumb]).catch((error: unknown) => report("thumb", id, error));
  }

  private async sharedWith(id: string, state: State): Promise<Shared[]> {
    return (await this.records.shares(id)).map((share) => ({
      member: person(state, share.member),
      role: share.role,
    }));
  }

  /**
   * Shares a file with one active member as a viewer or an editor, changes which they are, or
   * with a null role takes it back. For the owner alone. Answers everyone it is now shared with.
   */
  async share(
    me: Member,
    state: State,
    id: string,
    member: unknown,
    role: unknown,
  ): Promise<Shared[]> {
    const file = await this.owned(me, id);
    if (file.deletedAt) throw binned();
    if (role !== "viewer" && role !== "editor" && role !== null)
      throw new MembershipError(400, "Choose viewer or editor.");
    if (role === null) {
      if (typeof member === "string") await this.records.unshare(id, member);
      return this.sharedWith(id, state);
    }
    const chosen = state.members.find((item) => item.id === member);
    if (!chosen || chosen.status !== "active" || chosen.id === file.owner)
      throw new MembershipError(400, "Choose an active member of Slice.");
    await this.records.share({
      fileId: id,
      member: chosen.id,
      role,
      by: me.id,
      at: this.now().toISOString(),
    });
    return this.sharedWith(id, state);
  }

  /**
   * How many files each person owns and how much room they take, largest first, for a Slice
   * admin. It holds counts and sizes only: nothing about what any file is or is called.
   */
  async storage(
    me: Member,
    state: State,
  ): Promise<
    { person: { id: string; name: string; active: boolean }; files: number; bytes: number }[]
  > {
    if (me.owner !== true)
      throw new MembershipError(403, "Only a Slice admin can see how much each person stores.");
    return (await this.records.totals()).map((total) => ({
      person: {
        ...person(state, total.owner),
        active: state.members.some(
          (member) => member.id === total.owner && member.status === "active",
        ),
      },
      files: total.files,
      bytes: total.bytes,
    }));
  }

  /**
   * Clears up a little: files deleted more than 30 days ago go for good, every version with
   * them, and uploads left for more than 24 hours are given up. A file's bytes go before its
   * record, so if the bucket refuses, the record stays and a later call finishes the job.
   */
  async sweep(): Promise<void> {
    const now = this.now();
    const due = await this.records.due(
      now.toISOString(),
      new Date(now.getTime() - FILE_LIMITS.binDays * 86400_000).toISOString(),
      FILE_LIMITS.sweep,
    );
    for (const file of due.files) {
      try {
        const versions = await this.records.versions(file.id);
        const keys = new Set([file.store, ...versions.map((version) => version.store)]);
        if (file.thumb) keys.add(file.thumb);
        await this.bytes.delete([...keys]);
        await this.records.forget(file.id);
      } catch (error) {
        report("file", file.id, error);
      }
    }
    for (const row of due.uploads) {
      try {
        await this.dropUpload(row);
        await this.records.endUpload(row.id);
      } catch (error) {
        report("upload", row.id, error);
      }
    }
  }
}
