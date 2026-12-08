import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import type { Member, State } from "../membership/contracts";
import { memoryBytes, type FileBytes } from "./bytes";
import { FileRecords, type FileRow } from "./records";
import { FILE_LIMITS } from "./rules";
import { Files, SavedOver } from "./service";

let fixture: Awaited<ReturnType<typeof database>>;
let records: FileRecords;
let bytes: ReturnType<typeof memoryBytes>;
let clock: Date;
let files: Files;
beforeAll(async () => {
  fixture = await database();
  await migrate(fixture.db);
}, 30_000);
beforeEach(async () => {
  await reset(fixture.db);
  records = new FileRecords(fixture.db);
  bytes = memoryBytes();
  clock = new Date("2026-12-07T12:00:00.000Z");
  files = new Files({ records, bytes, now: () => clock });
});
afterAll(async () => {
  await fixture?.runtime.dispose();
});

// Made-up people. Ana owns the files, Max is who she shares with, Lee is nobody to them.
const person = (id: string, name: string, over: Partial<Member> = {}): Member => ({
  id,
  subject: `${id}-sub`,
  email: `${id}@example.test`,
  name,
  title: "",
  status: "active",
  levelId: "member",
  allow: [],
  deny: [],
  owner: false,
  joinedAt: "2026-09-01T00:00:00.000Z",
  ...over,
});
const ana = person("ana", "Ana Example");
const max = person("max", "Max Example");
const lee = person("lee", "Lee Example");
const state: State = {
  revision: 1,
  ownerEmail: null,
  ownerClaimed: true,
  members: [ana, max, lee],
  levels: [],
  apps: [],
  memberApps: [],
  projects: [],
};

const MIB = 1024 ** 2;
const GIB = 1024 ** 3;
const NOT_HERE = { status: 404, message: "There is no file here." };
const NO_UPLOAD = { status: 404, message: "There is no upload here." };
const content = (size: number, value = 1) => new Uint8Array(size).fill(value);
const minutes = (count: number) => {
  clock = new Date(clock.getTime() + count * 60_000);
};

/** Starts an upload and sends every piece of it, without finishing. */
async function send(
  me: Member,
  body: Uint8Array,
  input: { name?: string; replaces?: { id: string; version: number } } = {},
  through: Files = files,
) {
  const started = await through.start(me, {
    name: input.name ?? "notes.txt",
    bytes: body.byteLength,
    replaces: input.replaces,
  });
  for (let n = 1; n <= started.pieces; n++)
    await through.piece(
      me,
      started.upload,
      n,
      body.slice((n - 1) * started.pieceBytes, n * started.pieceBytes).buffer,
    );
  return started.upload;
}
/** Uploads a whole file. */
const put = async (me: Member, body: Uint8Array, input: Parameters<typeof send>[2] = {}) =>
  files.done(me, state, await send(me, body, input));
/** A file's record as it would be after an upload, for when only its size matters. */
const stored = (id: string, over: Partial<FileRow> = {}): FileRow => ({
  id,
  owner: "ana",
  name: `${id}.bin`,
  kind: "other",
  version: 1,
  bytes: 1,
  store: `files/${id}/one`,
  thumb: null,
  madeBy: null,
  createdAt: clock.toISOString(),
  changedAt: clock.toISOString(),
  changedBy: "ana",
  deletedAt: null,
  ...over,
});
const held = async (store: string) =>
  new Uint8Array(await new Response((await bytes.get(store))!.body).arrayBuffer());
const share = (id: string, member: Member, role: "viewer" | "editor") =>
  records.share({ fileId: id, member: member.id, role, by: "ana", at: clock.toISOString() });

describe("uploading a new file", () => {
  it("takes it in pieces of 8 MB and makes version 1, owned by whoever sent it", async () => {
    const body = content(20 * MIB, 3);
    const started = await files.start(ana, { name: " Q3 review.pptx ", bytes: body.byteLength });
    expect(started).toEqual({
      upload: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
      pieces: 3,
      pieceBytes: 8 * MIB,
    });
    for (const n of [2, 1, 3])
      expect(
        await files.piece(
          ana,
          started.upload,
          n,
          body.slice((n - 1) * 8 * MIB, n * 8 * MIB).buffer,
        ),
      ).toEqual({ piece: n });
    const file = await files.done(ana, state, started.upload);
    expect(file).toEqual({
      id: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
      name: "Q3 review.pptx",
      kind: "slides",
      bytes: 20 * MIB,
      version: 1,
      role: "owner",
      owner: { id: "ana", name: "Ana Example" },
      changedAt: clock.toISOString(),
      changedBy: { id: "ana", name: "Ana Example" },
      madeBy: null,
      deletedAt: null,
      thumb: false,
      draw: null,
    });
    const record = await records.file(file.id);
    expect(record?.store).toMatch(new RegExp(`^files/${file.id}/[A-Za-z0-9_-]{22}$`));
    expect(bytes.keys()).toEqual([record!.store]);
    expect((await held(record!.store)).byteLength).toBe(20 * MIB);
    expect(await records.upload(started.upload)).toBeNull();
    expect(await records.used("ana")).toBe(20 * MIB);
  });

  it("refuses a file over 1 GB, a size that is not a whole number above zero, and a bad name", async () => {
    await expect(files.start(ana, { name: "big.mov", bytes: GIB + 1 })).rejects.toMatchObject({
      status: 413,
      message: "A file can be up to 1 GB.",
    });
    for (const size of [0, -5, 1.5, "10", null, undefined, Number.NaN, Infinity])
      await expect(
        files.start(ana, { name: "a.txt", bytes: size }),
        String(size),
      ).rejects.toMatchObject({ status: 400 });
    await expect(files.start(ana, { name: "a/b.txt", bytes: 10 })).rejects.toMatchObject({
      status: 400,
      message: "Give the file a name of up to 200 characters, without slashes or line breaks.",
    });
    expect(await records.openUploads("ana")).toBe(0);
    expect((await files.start(ana, { name: "exactly.mov", bytes: GIB })).pieces).toBe(128);
  });

  it("refuses what would take its owner over 5 GB, unfinished uploads included", async () => {
    const full = {
      status: 413,
      message: "That would take you over your 5 GB. Delete something first, and empty Deleted.",
    };
    await records.create(stored("big", { bytes: 5 * GIB - 100 }));
    await expect(files.start(ana, { name: "a.txt", bytes: 101 })).rejects.toMatchObject(full);
    await files.start(ana, { name: "a.txt", bytes: 60 });
    await expect(files.start(ana, { name: "b.txt", bytes: 41 })).rejects.toMatchObject(full);
    await files.start(ana, { name: "b.txt", bytes: 40 });
    // Someone else's allowance is their own.
    await files.start(max, { name: "c.txt", bytes: 1000 });
  });

  it("refuses a twenty-first upload under way", async () => {
    for (let n = 0; n < FILE_LIMITS.openUploads; n++)
      await files.start(ana, { name: `${n}.txt`, bytes: 1 });
    await expect(files.start(ana, { name: "more.txt", bytes: 1 })).rejects.toMatchObject({
      status: 429,
      message: "You have 20 uploads under way. Finish or cancel one first.",
    });
    await files.start(max, { name: "theirs.txt", bytes: 1 });
  });

  it("takes only the pieces it asked for, each of the size it should be", async () => {
    const { upload } = await files.start(ana, { name: "clip.mp4", bytes: 8 * MIB + 10 });
    for (const n of [0, 3, -1, 1.5, Number.NaN])
      await expect(
        files.piece(ana, upload, n, content(10).buffer),
        String(n),
      ).rejects.toMatchObject({
        status: 400,
      });
    await expect(files.piece(ana, upload, 1, content(8 * MIB + 1).buffer)).rejects.toMatchObject({
      status: 413,
    });
    await expect(files.piece(ana, upload, 1, content(8 * MIB - 1).buffer)).rejects.toMatchObject({
      status: 400,
    });
    await expect(files.piece(ana, upload, 2, content(11).buffer)).rejects.toMatchObject({
      status: 400,
    });
    expect((await records.upload(upload))?.pieces).toEqual([]);
    await files.piece(ana, upload, 1, content(8 * MIB, 1).buffer);
    await files.piece(ana, upload, 2, content(10, 2).buffer);
    await files.piece(ana, upload, 2, content(10, 9).buffer);
    expect((await records.upload(upload))?.pieces.map((piece) => piece.n)).toEqual([1, 2]);
    const file = await files.done(ana, state, upload);
    expect(file.bytes).toBe(8 * MIB + 10);
    expect([...(await held((await records.file(file.id))!.store)).slice(-2)]).toEqual([9, 9]);
  });

  it("answers someone else's upload, and one that is not there, as not there", async () => {
    const { upload } = await files.start(ana, { name: "a.txt", bytes: 10 });
    await expect(files.piece(max, upload, 1, content(10).buffer)).rejects.toMatchObject(NO_UPLOAD);
    await expect(files.done(max, state, upload)).rejects.toMatchObject(NO_UPLOAD);
    await expect(files.cancel(max, upload)).rejects.toMatchObject(NO_UPLOAD);
    await expect(files.done(ana, state, "no-such-upload")).rejects.toMatchObject(NO_UPLOAD);
    expect((await records.upload(upload))?.pieces).toEqual([]);
  });

  it("does not finish an upload with a piece missing, and keeps none of it", async () => {
    const { upload } = await files.start(ana, { name: "clip.mp4", bytes: 8 * MIB + 10 });
    await files.piece(ana, upload, 1, content(8 * MIB).buffer);
    await expect(files.done(ana, state, upload)).rejects.toMatchObject({ status: 400 });
    expect(bytes.keys()).toEqual([]);
    expect(await records.upload(upload)).toBeNull();
    expect((await records.list({ member: "ana", scope: "yours", limit: 10 })).rows).toEqual([]);
  });

  it("does not keep a file whose size is not the one it declared", async () => {
    const lying: FileBytes = {
      ...bytes,
      finish: async (...args) => (await bytes.finish(...args)) + 1,
    };
    const through = new Files({ records, bytes: lying, now: () => clock });
    const upload = await send(ana, content(10), {}, through);
    await expect(through.done(ana, state, upload)).rejects.toMatchObject({ status: 400 });
    expect(bytes.keys()).toEqual([]);
    expect(await records.upload(upload)).toBeNull();
    expect(await records.used("ana")).toBe(0);
  });

  it("keeps nothing when the list cannot be written", async () => {
    class Refusing extends FileRecords {
      override async create(): Promise<void> {
        throw new Error("The database refused.");
      }
    }
    const through = new Files({
      records: new Refusing(fixture.db),
      bytes,
      now: () => clock,
    });
    const upload = await send(ana, content(10), {}, through);
    await expect(through.done(ana, state, upload)).rejects.toThrow("The database refused.");
    expect(bytes.keys()).toEqual([]);
    expect((await records.list({ member: "ana", scope: "yours", limit: 10 })).rows).toEqual([]);
    expect(await records.used("ana")).toBe(0);
  });

  it("gives an upload up: its bytes and its record both go", async () => {
    const upload = await send(ana, content(8 * MIB + 10), { name: "clip.mp4" });
    await files.cancel(ana, upload);
    expect(await records.upload(upload)).toBeNull();
    expect(bytes.keys()).toEqual([]);
    expect(await records.used("ana")).toBe(0);
    await expect(files.done(ana, state, upload)).rejects.toMatchObject(NO_UPLOAD);
  });

  it("no longer takes an upload that was left for more than 24 hours", async () => {
    const { upload } = await files.start(ana, { name: "a.txt", bytes: 10 });
    minutes(24 * 60 - 1);
    await files.piece(ana, upload, 1, content(10).buffer);
    minutes(2);
    await expect(files.piece(ana, upload, 1, content(10).buffer)).rejects.toMatchObject(NO_UPLOAD);
    await expect(files.done(ana, state, upload)).rejects.toMatchObject(NO_UPLOAD);
  });

  it("never removes a saved file's bytes because its upload's record lingered", async () => {
    class Lingering extends FileRecords {
      override async endUpload(): Promise<void> {
        throw new Error("The database refused.");
      }
    }
    const through = new Files({ records: new Lingering(fixture.db), bytes, now: () => clock });
    const upload = await send(ana, content(10, 4), {}, through);
    const file = await through.done(ana, state, upload);
    expect(file).toMatchObject({ version: 1, bytes: 10 });
    expect(await records.upload(upload)).not.toBeNull();
    await files.cancel(ana, upload);
    expect(await records.upload(upload)).toBeNull();
    expect([...(await held((await records.file(file.id))!.store))]).toEqual(Array(10).fill(4));
  });

  it("gives the bucket's upload up when the upload cannot be noted", async () => {
    class Refusing extends FileRecords {
      override async startUpload(): Promise<void> {
        throw new Error("The database refused.");
      }
    }
    const aborted: string[] = [];
    const watching: FileBytes = {
      ...bytes,
      abort: async (key, upload) => {
        aborted.push(upload);
        await bytes.abort(key, upload);
      },
    };
    const through = new Files({ records: new Refusing(fixture.db), bytes: watching });
    await expect(through.start(ana, { name: "a.txt", bytes: 10 })).rejects.toThrow(
      "The database refused.",
    );
    expect(aborted).toHaveLength(1);
  });
});

describe("putting a newer version in a file's place", () => {
  it("lets an editor save version 2, which stays the owner's and counts against the owner", async () => {
    const first = await put(ana, content(100, 1), { name: "deck.pptx" });
    await share(first.id, max, "editor");
    minutes(5);
    const upload = await send(max, content(250, 2), {
      name: "whatever Max called it.key",
      replaces: { id: first.id, version: 1 },
    });
    expect(await records.used("ana")).toBe(350);
    const second = await files.done(max, state, upload);
    expect(second).toMatchObject({
      id: first.id,
      name: "deck.pptx",
      kind: "slides",
      version: 2,
      bytes: 250,
      role: "editor",
      owner: { id: "ana", name: "Ana Example" },
      changedBy: { id: "max", name: "Max Example" },
      changedAt: clock.toISOString(),
      madeBy: null,
    });
    expect(await records.used("ana")).toBe(350);
    expect(await records.used("max")).toBe(0);
    expect((await records.versions(first.id)).map((version) => version.version)).toEqual([2, 1]);
    expect((await held((await records.file(first.id))!.store))[0]).toBe(2);
  });

  it("tells an editor whose save would take the owner over 5 GB whose allowance it is", async () => {
    const first = await put(ana, content(100), { name: "deck.pptx" });
    await share(first.id, max, "editor");
    await records.create(stored("big", { bytes: 5 * GIB - 150 }));
    await expect(
      files.start(max, { name: "deck.pptx", bytes: 51, replaces: { id: first.id, version: 1 } }),
    ).rejects.toMatchObject({
      status: 413,
      message: "That would take the file's owner over their 5 GB.",
    });
  });

  it("answers a viewer, a stranger and a deleted file as no file at all", async () => {
    const first = await put(ana, content(100), { name: "deck.pptx" });
    await share(first.id, max, "viewer");
    const replace = (me: Member, id = first.id) =>
      files.start(me, { name: "deck.pptx", bytes: 10, replaces: { id, version: 1 } });
    await expect(replace(max)).rejects.toMatchObject(NOT_HERE);
    await expect(replace(lee)).rejects.toMatchObject(NOT_HERE);
    await expect(replace(ana, "no-such-file")).rejects.toMatchObject(NOT_HERE);
    await records.setDeleted(first.id, clock.toISOString());
    await expect(replace(ana)).rejects.toMatchObject(NOT_HERE);
    for (const replaces of [
      { id: 7, version: 1 },
      { id: first.id, version: 0 },
      { id: first.id },
      "x",
    ])
      await expect(
        files.start(ana, { name: "a.txt", bytes: 10, replaces: replaces as never }),
      ).rejects.toMatchObject({ status: 400 });
    expect(await records.openUploads("ana")).toBe(0);
  });

  it("stops taking a replacement the moment the person is no longer an editor", async () => {
    const first = await put(ana, content(100), { name: "deck.pptx" });
    await share(first.id, max, "editor");
    const { upload } = await files.start(max, {
      name: "deck.pptx",
      bytes: 10,
      replaces: { id: first.id, version: 1 },
    });
    await share(first.id, max, "viewer");
    await expect(files.piece(max, upload, 1, content(10).buffer)).rejects.toMatchObject(NOT_HERE);
    await share(first.id, max, "editor");
    await files.piece(max, upload, 1, content(10).buffer);
    await records.unshare(first.id, "max");
    await expect(files.done(max, state, upload)).rejects.toMatchObject(NOT_HERE);
    expect((await records.file(first.id))?.version).toBe(1);
  });

  it("never saves over a version the person had not seen, and loses nothing of theirs", async () => {
    const first = await put(ana, content(100, 1), { name: "deck.pptx" });
    await share(first.id, max, "editor");
    const replaces = { id: first.id, version: 1 };
    const fromAna = await send(ana, content(200, 2), { replaces });
    const fromMax = await send(max, content(300, 3), { replaces });
    expect(await files.done(ana, state, fromAna)).toMatchObject({ version: 2, bytes: 200 });

    const refused = await files.done(max, state, fromMax).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(SavedOver);
    expect(refused).toMatchObject({
      status: 409,
      message: "Someone saved a newer version while you were working.",
      current: 2,
      upload: fromMax,
    });
    expect(await records.file(first.id)).toMatchObject({ version: 2, bytes: 200 });
    expect(await records.upload(fromMax)).not.toBeNull();
    // Asking again without choosing changes nothing.
    await expect(files.done(max, state, fromMax)).rejects.toBeInstanceOf(SavedOver);

    const copy = await files.done(max, state, fromMax, { copy: true });
    expect(copy).toMatchObject({
      name: "deck (copy).pptx",
      kind: "slides",
      version: 1,
      bytes: 300,
      role: "owner",
      owner: { id: "max", name: "Max Example" },
      madeBy: null,
    });
    expect(copy.id).not.toBe(first.id);
    expect((await held((await records.file(copy.id))!.store))[0]).toBe(3);
    expect(await records.file(first.id)).toMatchObject({ version: 2, bytes: 200 });
    expect((await records.versions(first.id)).map((version) => version.version)).toEqual([2, 1]);
    expect(await records.upload(fromMax)).toBeNull();
    expect(await records.used("max")).toBe(300);
    expect(await records.used("ana")).toBe(300);
    expect(bytes.keys()).toHaveLength(3);
  });

  it("keeps exactly one of two saves that finish at the same moment", async () => {
    const first = await put(ana, content(100, 1), { name: "deck.pptx" });
    await share(first.id, max, "editor");
    const replaces = { id: first.id, version: 1 };
    const uploads = [
      await send(ana, content(200, 2), { replaces }),
      await send(max, content(300, 3), { replaces }),
    ];
    const results = await Promise.allSettled([
      files.done(ana, state, uploads[0]),
      files.done(max, state, uploads[1]),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    const lost = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason).toBeInstanceOf(SavedOver);
    expect((await records.file(first.id))?.version).toBe(2);
    expect(await records.versions(first.id)).toHaveLength(2);
    // The one that lost can still be kept as a copy.
    const loser = results[0].status === "rejected" ? ana : max;
    const copy = await files.done(loser, state, (lost.reason as SavedOver).upload, { copy: true });
    expect(copy).toMatchObject({ name: "deck (copy).pptx", owner: { id: loser.id } });
    expect(bytes.keys()).toHaveLength(3);
  });

  it("names a copy after the file, with or without an ending, within 200 characters", async () => {
    const copyOf = async (name: string) => {
      const first = await put(ana, content(1), { name });
      const replaces = { id: first.id, version: 1 };
      const late = await send(ana, content(2), { replaces });
      await files.done(ana, state, await send(ana, content(3), { replaces }));
      return (await files.done(ana, state, late, { copy: true })).name;
    };
    expect(await copyOf("README")).toBe("README (copy)");
    expect(await copyOf("archive.tar.gz")).toBe("archive.tar (copy).gz");
    const long = await copyOf(`${"x".repeat(196)}.txt`);
    expect(long).toHaveLength(200);
    expect(long.endsWith(" (copy).txt")).toBe(true);
  });

  it("holds a copy against the allowance of the person who keeps it", async () => {
    const first = await put(ana, content(100), { name: "deck.pptx" });
    await share(first.id, max, "editor");
    const replaces = { id: first.id, version: 1 };
    const fromMax = await send(max, content(300), { replaces });
    await files.done(ana, state, await send(ana, content(200), { replaces }));
    await records.create(stored("maxes", { owner: "max", bytes: 5 * GIB - 299 }));
    await expect(files.done(max, state, fromMax, { copy: true })).rejects.toMatchObject({
      status: 413,
      message: "That would take you over your 5 GB. Delete something first, and empty Deleted.",
    });
    expect(await records.upload(fromMax)).not.toBeNull();
    await records.forget("maxes");
    expect(await files.done(max, state, fromMax, { copy: true })).toMatchObject({ bytes: 300 });
  });
});
