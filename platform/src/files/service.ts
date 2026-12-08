// Every rule about who may do what with a file (docs/files.md). The caller has already worked
// out who is signed in and that they are an active member; `me` is always that member. What
// they are on a file is worked out here, on every call: its owner, someone its owner shared it
// with, or nobody, who is told there is no such file. A Slice admin is nobody unless a file
// was shared with them.
import { MembershipError, type Member, type State } from "../membership/contracts";
import type { FileBytes } from "./bytes";
import type { FileRecords, FileRow, UploadRow } from "./records";
import { FILE_LIMITS, cleanName, kindOf, served, type FileKind } from "./rules";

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

/** 22 characters chosen at random, safe in an address. */
function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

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

  /** What this person is on a file: nothing unless they own it or it was shared with them. */
  private async roleOn(me: Member, file: FileRow): Promise<FileRole | null> {
    if (file.owner === me.id) return "owner";
    // A deleted file is its owner's alone until it is brought back.
    if (file.deletedAt) return null;
    return this.records.roleOf(file.id, me.id);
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
    const named = (id: string) => ({
      id,
      name: state.members.find((member) => member.id === id)?.name ?? "Former member",
    });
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
   * Removes what an upload holds in the bucket, whether or not its pieces were joined. Bytes a
   * saved file reads are left alone: an upload's record can outlast a save that succeeded.
   */
  private async dropUpload(row: UploadRow): Promise<void> {
    if (row.upload) await this.bytes.abort(row.store, row.upload);
    else if (!(await this.records.storeInUse(row.store))) await this.bytes.delete([row.store]);
  }

  /** Forgets an upload whose file is saved. If that fails the save still stands. */
  private async saved(upload: string): Promise<void> {
    await this.records.endUpload(upload).catch(() => undefined);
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
    if ((await this.records.openUploads(me.id)) >= FILE_LIMITS.openUploads)
      throw new MembershipError(429, "You have 20 uploads under way. Finish or cancel one first.");
    const owner = file?.owner ?? me.id;
    if ((await this.records.used(owner)) + size > FILE_LIMITS.personBytes)
      throw new MembershipError(
        413,
        owner === me.id ? OVER_ALLOWANCE : "That would take the file's owner over their 5 GB.",
      );
    const id = this.id();
    // A new file takes its upload's ID. Two saves never share a name in the bucket.
    const store = `files/${file?.id ?? id}/${this.id()}`;
    const upload = await this.bytes.start(store);
    try {
      await this.records.startUpload({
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
      });
    } catch (error) {
      await this.bytes.abort(store, upload).catch(() => undefined);
      throw error;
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
    await this.records.keepPiece(upload, await this.bytes.piece(row.store, row.upload, n, body));
    return { piece: n };
  }

  /**
   * Finishes an upload. A new file becomes version 1. A newer version is saved only if the
   * file is still at the version the person started from; otherwise SavedOver is thrown and
   * nothing of theirs is lost: asking again with `copy` keeps it as a file of their own.
   */
  async done(
    me: Member,
    state: State,
    upload: string,
    options: { copy?: boolean } = {},
  ): Promise<FileView> {
    const row = await this.ownUpload(me, upload);
    const copy = options.copy === true && row.fileId !== null;
    const replaced = row.fileId && !copy ? await this.replaceable(me, row.fileId) : null;
    if (copy) {
      // A copy is its keeper's own, so it is their allowance it has to fit in.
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
        !(await this.records.advance(replaced.id, row.base, next))
      )
        throw new SavedOver((await this.records.file(replaced.id))?.version ?? row.base, upload);
      await this.saved(upload);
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
      madeBy: null,
      createdAt: at,
      changedAt: at,
      changedBy: me.id,
      deletedAt: null,
    };
    try {
      await this.records.create(file);
    } catch (error) {
      // Bytes with no record would be kept for ever and listed nowhere.
      await this.bytes.delete([row.store]).catch(() => undefined);
      await this.records.endUpload(upload).catch(() => undefined);
      throw error;
    }
    await this.saved(upload);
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
}
