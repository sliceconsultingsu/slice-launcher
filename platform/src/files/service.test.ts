import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
// What Files notes when clearing up fails. A test that expects a failure reads it here.
let reported: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  reported = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  reported.mockRestore();
});
const notes = () =>
  reported.mock.calls.map(
    (call: unknown[]) => JSON.parse(String(call[0])) as Record<string, string>,
  );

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

  it("holds both limits when many uploads start at the same moment", async () => {
    const large = await Promise.allSettled(
      Array.from({ length: 8 }, (_, n) => files.start(ana, { name: `${n}.mov`, bytes: GIB })),
    );
    expect(large.filter((result) => result.status === "fulfilled")).toHaveLength(5);
    for (const result of large)
      if (result.status === "rejected") expect(result.reason).toMatchObject({ status: 413 });
    expect(await records.used("ana")).toBe(5 * GIB);
    const small = await Promise.allSettled(
      Array.from({ length: 25 }, (_, n) => files.start(max, { name: `${n}.txt`, bytes: 1 })),
    );
    expect(small.filter((result) => result.status === "fulfilled")).toHaveLength(20);
    for (const result of small)
      if (result.status === "rejected") expect(result.reason).toMatchObject({ status: 429 });
    expect(await records.openUploads("max")).toBe(20);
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
      override async create(): Promise<boolean> {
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

  it("keeps the bytes when the list cannot be written and cannot say who reads them", async () => {
    class Refusing extends FileRecords {
      override async create(): Promise<boolean> {
        throw new Error("The database refused.");
      }
      override async storeInUse(): Promise<boolean> {
        throw new Error("The database refused.");
      }
    }
    const through = new Files({ records: new Refusing(fixture.db), bytes, now: () => clock });
    const upload = await send(ana, content(10), {}, through);
    await expect(through.done(ana, state, upload)).rejects.toThrow("The database refused.");
    // Another request may have saved these bytes; a sweep cannot find them, but nothing is lost.
    expect(bytes.keys()).toHaveLength(1);
  });

  it("gives an upload up: its bytes and its record both go", async () => {
    const upload = await send(ana, content(8 * MIB + 10), { name: "clip.mp4" });
    await files.cancel(ana, upload);
    expect(await records.upload(upload)).toBeNull();
    expect(bytes.keys()).toEqual([]);
    expect(await records.used("ana")).toBe(0);
    await expect(files.done(ana, state, upload)).rejects.toMatchObject(NO_UPLOAD);
  });

  it("says there is no upload when a piece arrives just after it was given up", async () => {
    // The upload is given up between the check that it exists and the piece reaching the bucket.
    let upload = "";
    const racing: FileBytes = {
      ...bytes,
      piece: async (key, bucketUpload, n, body) => {
        await through.cancel(ana, upload);
        return bytes.piece(key, bucketUpload, n, body);
      },
    };
    const through = new Files({ records, bytes: racing });
    const started = await through.start(ana, { name: "a.txt", bytes: 10 });
    upload = started.upload;
    await expect(through.piece(ana, started.upload, 1, content(10).buffer)).rejects.toMatchObject(
      NO_UPLOAD,
    );
    expect(reported).not.toHaveBeenCalled();
  });

  it("no longer takes an upload that was left for more than 24 hours", async () => {
    const { upload } = await files.start(ana, { name: "a.txt", bytes: 10 });
    minutes(24 * 60 - 1);
    await files.piece(ana, upload, 1, content(10).buffer);
    minutes(2);
    await expect(files.piece(ana, upload, 1, content(10).buffer)).rejects.toMatchObject(NO_UPLOAD);
    await expect(files.done(ana, state, upload)).rejects.toMatchObject(NO_UPLOAD);
  });

  it("forgets an upload in the same step that saves it", async () => {
    // Forgetting it afterwards, on its own, is refused here: it must not be needed.
    class Refusing extends FileRecords {
      override async endUpload(): Promise<void> {
        throw new Error("The database refused.");
      }
    }
    const through = new Files({ records: new Refusing(fixture.db), bytes, now: () => clock });
    const upload = await send(ana, content(10, 4), {}, through);
    const file = await through.done(ana, state, upload);
    expect(file).toMatchObject({ version: 1, bytes: 10 });
    expect(await records.upload(upload)).toBeNull();
    const newer = await send(
      ana,
      content(20, 5),
      { replaces: { id: file.id, version: 1 } },
      through,
    );
    expect(await through.done(ana, state, newer)).toMatchObject({ version: 2, bytes: 20 });
    expect(await records.upload(newer)).toBeNull();
    expect(await records.used("ana")).toBe(30);
  });

  it("never removes a saved file's bytes because an upload's record names them", async () => {
    const file = await put(ana, content(10, 4));
    const { store } = (await records.file(file.id))!;
    await records.startUpload({
      id: "lingering",
      owner: "ana",
      by: "ana",
      fileId: null,
      base: null,
      name: "notes.txt",
      bytes: 10,
      store,
      upload: "",
      pieces: [],
      expiresAt: new Date(clock.getTime() + 3600_000).toISOString(),
    });
    await files.cancel(ana, "lingering");
    expect(await records.upload("lingering")).toBeNull();
    expect([...(await held(store))]).toEqual(Array(10).fill(4));
  });

  it("makes one file when the same upload is finished twice at the same moment", async () => {
    // The second finish runs whole in the middle of the first: once the pieces are joined,
    // and before the first has written its record.
    let again: Promise<unknown> | undefined;
    class Twice extends FileRecords {
      override async joinedUpload(id: string): Promise<void> {
        await super.joinedUpload(id);
        again = through.done(ana, state, id).catch((error: unknown) => error);
        await again;
      }
    }
    const through: Files = new Files({ records: new Twice(fixture.db), bytes, now: () => clock });
    const upload = await send(ana, content(10, 7), {}, through);
    const results = [
      await through.done(ana, state, upload).catch((error: unknown) => error),
      await again,
    ];
    expect(results).toContainEqual(expect.objectContaining(NO_UPLOAD));
    const made = results.find((result) => !(result instanceof Error));
    expect(made).toMatchObject({ name: "notes.txt", version: 1, bytes: 10 });
    const listed = (await records.list({ member: "ana", scope: "yours", limit: 10 })).rows;
    expect(listed).toHaveLength(1);
    expect(bytes.keys()).toEqual([listed[0].store]);
    expect([...(await held(listed[0].store))]).toEqual(Array(10).fill(7));
    expect(await records.used("ana")).toBe(10);
  });

  it("gives the bucket's upload up when the upload cannot be noted", async () => {
    class Refusing extends FileRecords {
      override async startUpload(): Promise<boolean> {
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

  it("saves once when the same newer version is finished twice at the same moment", async () => {
    const first = await put(ana, content(100, 1), { name: "deck.pptx" });
    let again: Promise<unknown> | undefined;
    class Twice extends FileRecords {
      override async joinedUpload(id: string): Promise<void> {
        await super.joinedUpload(id);
        again = through.done(ana, state, id).catch((error: unknown) => error);
        await again;
      }
    }
    const through: Files = new Files({ records: new Twice(fixture.db), bytes, now: () => clock });
    const upload = await send(
      ana,
      content(200, 2),
      { replaces: { id: first.id, version: 1 } },
      through,
    );
    const results = [
      await through.done(ana, state, upload).catch((error: unknown) => error),
      await again,
    ];
    // Nobody saved over anybody: the one that did not save is told its upload is finished with.
    expect(results).toContainEqual(expect.objectContaining(NO_UPLOAD));
    expect(results.some((result) => result instanceof SavedOver)).toBe(false);
    expect(results.find((result) => !(result instanceof Error))).toMatchObject({
      version: 2,
      bytes: 200,
    });
    expect(await records.file(first.id)).toMatchObject({ version: 2, bytes: 200 });
    expect(await records.versions(first.id)).toHaveLength(2);
    expect(bytes.keys()).toHaveLength(2);
  });

  it("keeps one copy when the same copy is asked for twice at the same moment", async () => {
    const first = await put(ana, content(100, 1), { name: "deck.pptx" });
    await share(first.id, max, "editor");
    const replaces = { id: first.id, version: 1 };
    let again: Promise<unknown> | undefined;
    let armed = false;
    class Twice extends FileRecords {
      override async used(owner: string): Promise<number> {
        if (armed) {
          armed = false;
          again = through.done(max, state, late, { copy: true }).catch((error: unknown) => error);
          await again;
        }
        return super.used(owner);
      }
    }
    const through: Files = new Files({ records: new Twice(fixture.db), bytes, now: () => clock });
    const late = await send(max, content(300, 3), { replaces }, through);
    await through.done(ana, state, await send(ana, content(200, 2), { replaces }, through));
    await expect(through.done(max, state, late)).rejects.toBeInstanceOf(SavedOver);
    armed = true;
    const results = [
      await through.done(max, state, late, { copy: true }).catch((error: unknown) => error),
      await again,
    ];
    expect(results).toContainEqual(expect.objectContaining(NO_UPLOAD));
    expect(results.find((result) => !(result instanceof Error))).toMatchObject({
      name: "deck (copy).pptx",
      bytes: 300,
    });
    // Two files reading the same bytes would lose both when either was removed for good.
    const copies = (await records.list({ member: "max", scope: "yours", limit: 10 })).rows;
    expect(copies).toHaveLength(1);
    expect(await records.used("max")).toBe(300);
    expect(bytes.keys()).toHaveLength(3);
  });

  it("holds the keeper's allowance when two copies are kept at the same moment", async () => {
    const first = await put(ana, content(100), { name: "deck.pptx" });
    await share(first.id, max, "editor");
    const replaces = { id: first.id, version: 1 };
    let again: Promise<unknown> | undefined;
    let armed = false;
    class Together extends FileRecords {
      // The second copy is kept whole after the first has read what Max uses, and before it writes.
      override async used(owner: string): Promise<number> {
        const value = await super.used(owner);
        if (armed) {
          armed = false;
          again = through.done(max, state, second, { copy: true }).catch((error: unknown) => error);
          await again;
        }
        return value;
      }
    }
    const through: Files = new Files({
      records: new Together(fixture.db),
      bytes,
      now: () => clock,
    });
    const one = await send(max, content(300), { replaces }, through);
    const second = await send(max, content(300), { replaces }, through);
    await through.done(ana, state, await send(ana, content(200), { replaces }, through));
    await records.create(stored("maxes", { owner: "max", bytes: 5 * GIB - 400 }));
    armed = true;
    const results = [
      await through.done(max, state, one, { copy: true }).catch((error: unknown) => error),
      await again,
    ];
    expect(results).toContainEqual(
      expect.objectContaining({
        status: 413,
        message: "That would take you over your 5 GB. Delete something first, and empty Deleted.",
      }),
    );
    expect(results.filter((result) => !(result instanceof Error))).toHaveLength(1);
    expect(await records.used("max")).toBeLessThanOrEqual(5 * GIB);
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

const ada = person("ada", "Ada Example", { owner: true });
const read = async (body: ReadableStream<Uint8Array> | null) =>
  body ? new Uint8Array(await new Response(body).arrayBuffer()) : null;
const days = (count: number) => minutes(count * 24 * 60);
const NOT_YOURS = { status: 403, message: "Only the file's owner can do that." };
/** Saves a newer version of a file from the version it is at. */
const save = async (me: Member, id: string, body: Uint8Array) =>
  files.done(
    me,
    state,
    await send(me, body, { replaces: { id, version: (await records.file(id))!.version } }),
  );
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("listing files", () => {
  it("lists a person's own files unless asked for another scope, with what they are on each", async () => {
    const mine = await put(ana, content(100), { name: "mine.txt" });
    const edited = await put(ana, content(20), { name: "edited.csv" });
    const viewed = await put(ana, content(30), { name: "viewed.png" });
    await share(edited.id, max, "editor");
    await share(viewed.id, max, "viewer");
    const own = await files.list(ana, state, {});
    expect(own.files.map((file) => [file.name, file.role]).sort()).toEqual([
      ["edited.csv", "owner"],
      ["mine.txt", "owner"],
      ["viewed.png", "owner"],
    ]);
    expect(own).toMatchObject({
      counts: { document: 1, sheet: 1, picture: 1, other: 0 },
      used: 150,
      allowance: 5 * GIB,
      next: null,
      admin: false,
    });
    expect(own.files.find((file) => file.id === mine.id)).toEqual(mine);
    const shared = await files.list(max, state, { scope: "shared" });
    expect(shared.files.map((file) => [file.name, file.role]).sort()).toEqual([
      ["edited.csv", "editor"],
      ["viewed.png", "viewer"],
    ]);
    expect(shared).toMatchObject({ used: 0, counts: { sheet: 1, picture: 1, document: 0 } });
    expect((await files.list(max, state, {})).files).toEqual([]);
    expect((await files.list(max, state, { scope: "shared", kind: "sheet" })).files).toHaveLength(
      1,
    );
    expect((await files.list(ana, state, { search: "  MINE " })).files).toHaveLength(1);
  });

  it("refuses a scope, a kind or a place in the list that it does not know", async () => {
    for (const q of [{ scope: "everyone" }, { kind: "spreadsheet" }, { after: "nonsense" }])
      await expect(files.list(ana, state, q)).rejects.toMatchObject({ status: 400 });
  });

  it("tells only a Slice admin that they are one", async () => {
    expect((await files.list(ada, state, {})).admin).toBe(true);
    expect((await files.list(ana, state, {})).admin).toBe(false);
  });

  it("answers 200 files at a time", async () => {
    for (let n = 0; n < FILE_LIMITS.page + 1; n++)
      await records.create(stored(`f${String(n).padStart(3, "0")}`));
    const first = await files.list(ana, state, {});
    expect(first.files).toHaveLength(200);
    expect(first.next).toEqual(expect.any(String));
    const second = await files.list(ana, state, { after: first.next! });
    expect(second.files).toHaveLength(1);
    expect(second.next).toBeNull();
  });

  it("still answers when clearing up fails", async () => {
    class Failing extends FileRecords {
      override async due(): Promise<never> {
        throw new Error("The database refused.");
      }
    }
    await put(ana, content(10));
    const through = new Files({ records: new Failing(fixture.db), bytes, now: () => clock });
    expect((await through.list(ana, state, {})).files).toHaveLength(1);
    expect(notes()).toEqual([
      { event: "files.cleanup_failed", what: "sweep", id: "", message: "The database refused." },
    ]);
  });
});

describe("reading a file", () => {
  it("tells a person about a file and its versions, newest first", async () => {
    const file = await put(ana, content(100, 1), { name: "deck.pptx" });
    await share(file.id, max, "editor");
    minutes(5);
    await save(max, file.id, content(250, 2));
    expect(await files.about(max, state, file.id)).toEqual({
      ...file,
      version: 2,
      bytes: 250,
      role: "editor",
      changedAt: clock.toISOString(),
      changedBy: { id: "max", name: "Max Example" },
      versions: [
        { version: 2, bytes: 250, at: clock.toISOString(), by: { id: "max", name: "Max Example" } },
        { version: 1, bytes: 100, at: file.changedAt, by: { id: "ana", name: "Ana Example" } },
      ],
    });
    await expect(files.about(lee, state, file.id)).rejects.toMatchObject(NOT_HERE);
    await expect(files.about(ana, state, "no-such-file")).rejects.toMatchObject(NOT_HERE);
  });

  it("sends the whole file, locked down, as the type its name gives", async () => {
    const file = await put(ana, content(100, 7), { name: "notes.md" });
    const whole = await files.content(ana, file.id, { range: null, download: false });
    expect(whole.status).toBe(200);
    expect(await read(whole.body)).toEqual(content(100, 7));
    expect(whole.headers).toEqual({
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": "inline; filename=\"notes.md\"; filename*=UTF-8''notes.md",
      "Content-Length": "100",
      "Accept-Ranges": "bytes",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Cache-Control": "private, no-cache",
      Vary: "Cookie",
      ETag: `"${(await records.file(file.id))!.store}"`,
    });
    const forced = await files.content(ana, file.id, { range: null, download: true });
    expect(forced.headers["Content-Disposition"]).toMatch(/^attachment; /);
    await forced.body?.cancel();
  });

  it("sends a page someone uploaded as a download, never as a page", async () => {
    const file = await put(ana, content(10), { name: "report.html" });
    const sent = await files.content(ana, file.id, { range: null, download: false });
    expect(sent.headers).toMatchObject({
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment; filename=\"report.html\"; filename*=UTF-8''report.html",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
    });
    await sent.body?.cancel();
  });

  it("sends the part asked for, and says so when there is no such part", async () => {
    const body = Uint8Array.from({ length: 100 }, (_, at) => at);
    const file = await put(ana, body, { name: "clip.mp4" });
    const part = await files.content(ana, file.id, { range: "bytes=0-9", download: false });
    expect(part.status).toBe(206);
    expect(part.headers).toMatchObject({
      "Content-Range": "bytes 0-9/100",
      "Content-Length": "10",
      "Content-Type": "video/mp4",
    });
    expect([...(await read(part.body))!]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const tail = await files.content(ana, file.id, { range: "bytes=-3", download: false });
    expect(tail.headers["Content-Range"]).toBe("bytes 97-99/100");
    expect([...(await read(tail.body))!]).toEqual([97, 98, 99]);
    const past = await files.content(ana, file.id, { range: "bytes=100-", download: false });
    expect(past).toMatchObject({
      status: 416,
      body: null,
      headers: { "Content-Range": "bytes */100", "X-Content-Type-Options": "nosniff" },
    });
    expect(past.headers["Content-Length"]).toBeUndefined();
  });

  it("reads an earlier version that is kept, and none that is not", async () => {
    const file = await put(ana, content(10, 1), { name: "a.txt" });
    await save(ana, file.id, content(20, 2));
    const first = await files.content(ana, file.id, { version: 1, range: null, download: false });
    expect(await read(first.body)).toEqual(content(10, 1));
    expect(first.headers["Content-Length"]).toBe("10");
    expect(first.headers.ETag).not.toBe(
      (await files.content(ana, file.id, { range: null, download: false })).headers.ETag,
    );
    for (const version of [3, 0, 1.5])
      await expect(
        files.content(ana, file.id, { version, range: null, download: false }),
      ).rejects.toMatchObject(NOT_HERE);
  });

  it("answers anyone it was not shared with, and everyone but the owner once deleted, as no file", async () => {
    const file = await put(ana, content(10), { name: "a.txt" });
    await share(file.id, max, "viewer");
    const open = (me: Member) => files.content(me, file.id, { range: null, download: false });
    await expect(open(lee)).rejects.toMatchObject(NOT_HERE);
    expect((await open(max)).status).toBe(200);
    await files.remove(ana, file.id);
    await expect(open(max)).rejects.toMatchObject(NOT_HERE);
    await expect(files.about(max, state, file.id)).rejects.toMatchObject(NOT_HERE);
    expect((await open(ana)).status).toBe(200);
  });

  it("says plainly when a file's bytes cannot be found", async () => {
    const file = await put(ana, content(10), { name: "a.txt" });
    await bytes.delete(bytes.keys());
    await expect(
      files.content(ana, file.id, { range: null, download: false }),
    ).rejects.toMatchObject({ status: 500, message: "This file could not be read. Try again." });
    expect(notes()).toMatchObject([{ what: "read", id: file.id }]);
  });
});

describe("changing a file", () => {
  it("lets only its owner rename it, and takes its kind from the new name", async () => {
    const file = await put(ana, content(10), { name: "notes.txt" });
    await share(file.id, max, "editor");
    minutes(3);
    expect(await files.rename(ana, state, file.id, " plan.pptx ")).toMatchObject({
      name: "plan.pptx",
      kind: "slides",
      version: 1,
      changedAt: clock.toISOString(),
    });
    expect(await records.versions(file.id)).toHaveLength(1);
    await expect(files.rename(max, state, file.id, "mine.txt")).rejects.toMatchObject(NOT_YOURS);
    await expect(files.rename(lee, state, file.id, "mine.txt")).rejects.toMatchObject(NOT_HERE);
    await expect(files.rename(ana, state, file.id, "a/b")).rejects.toMatchObject({ status: 400 });
    expect((await records.file(file.id))?.name).toBe("plan.pptx");
  });

  it("lets only its owner delete it and bring it back, and it counts all the while", async () => {
    const file = await put(ana, content(10), { name: "notes.txt" });
    await share(file.id, max, "editor");
    await expect(files.remove(max, file.id)).rejects.toMatchObject(NOT_YOURS);
    await expect(files.remove(lee, file.id)).rejects.toMatchObject(NOT_HERE);
    minutes(1);
    await files.remove(ana, file.id);
    expect((await files.list(ana, state, {})).files).toEqual([]);
    expect((await files.list(max, state, { scope: "shared" })).files).toEqual([]);
    const binned = await files.list(ana, state, { scope: "deleted" });
    expect(binned.files).toMatchObject([{ id: file.id, deletedAt: clock.toISOString() }]);
    expect(binned.used).toBe(10);
    // Deleting again does not start the 30 days again.
    minutes(1);
    await files.remove(ana, file.id);
    expect((await records.file(file.id))?.deletedAt).toBe(binned.files[0].deletedAt);
    await expect(files.restore(max, state, file.id)).rejects.toMatchObject(NOT_HERE);
    expect(await files.restore(ana, state, file.id)).toMatchObject({
      id: file.id,
      deletedAt: null,
    });
    expect((await files.list(max, state, { scope: "shared" })).files).toHaveLength(1);
  });

  it("does not rename, or take a newer version of, a file that is deleted", async () => {
    const file = await put(ana, content(10), { name: "notes.txt" });
    await files.remove(ana, file.id);
    await expect(files.rename(ana, state, file.id, "b.txt")).rejects.toMatchObject({
      status: 409,
      message: "Bring the file back first.",
    });
    await expect(files.bringBack(ana, state, file.id, 1)).rejects.toMatchObject({ status: 409 });
    await expect(files.setThumb(ana, file.id, PNG.buffer)).rejects.toMatchObject({ status: 409 });
  });

  it("brings an earlier version back as the newest, without copying its bytes", async () => {
    const file = await put(ana, content(10, 1), { name: "a.txt" });
    await share(file.id, max, "editor");
    await save(ana, file.id, content(20, 2));
    await save(ana, file.id, content(30, 3));
    const before = bytes.keys();
    minutes(2);
    expect(await files.bringBack(max, state, file.id, 1)).toMatchObject({
      version: 4,
      bytes: 10,
      changedBy: { id: "max" },
      changedAt: clock.toISOString(),
    });
    expect(bytes.keys()).toEqual(before);
    const versions = await records.versions(file.id);
    expect(versions.map((version) => version.version)).toEqual([4, 3, 2, 1]);
    expect(versions[0].store).toBe(versions[3].store);
    const newest = await files.content(ana, file.id, { range: null, download: false });
    expect(await read(newest.body)).toEqual(content(10, 1));
    expect(await records.used("ana")).toBe(60);
    for (const version of [9, 0, 1.5])
      await expect(files.bringBack(ana, state, file.id, version)).rejects.toMatchObject(NOT_HERE);
    await expect(files.bringBack(ana, state, file.id, 4)).rejects.toMatchObject({ status: 400 });
    await share(file.id, max, "viewer");
    await expect(files.bringBack(max, state, file.id, 2)).rejects.toMatchObject({ status: 403 });
    await expect(files.bringBack(lee, state, file.id, 2)).rejects.toMatchObject(NOT_HERE);
  });
});

describe("how many versions are kept", () => {
  it("keeps the last 10: an eleventh save removes the first, bytes and all", async () => {
    const file = await put(ana, content(1, 1), { name: "a.txt" });
    const firstStore = (await records.file(file.id))!.store;
    for (let version = 2; version <= 11; version++)
      await save(ana, file.id, content(version, version));
    expect((await records.versions(file.id)).map((version) => version.version)).toEqual([
      11, 10, 9, 8, 7, 6, 5, 4, 3, 2,
    ]);
    expect(bytes.keys()).not.toContain(firstStore);
    expect(bytes.keys()).toHaveLength(10);
    expect(await records.used("ana")).toBe(2 + 3 + 4 + 5 + 6 + 7 + 8 + 9 + 10 + 11);
  });

  it("keeps the last 2 of a file whose newest version is over 100 MB", async () => {
    // Sizes are what the list says; nothing this large is really stored here.
    await records.create(stored("big", { bytes: 10, store: "files/big/one" }));
    await bytes.put("files/big/one", content(10).buffer);
    for (const [version, size] of [
      [2, 200 * MIB],
      [3, 50],
    ] as const) {
      await bytes.put(`files/big/v${version}`, content(5).buffer);
      await records.advance("big", version - 1, {
        fileId: "big",
        version,
        store: `files/big/v${version}`,
        bytes: size,
        at: clock.toISOString(),
        by: "ana",
      });
    }
    await files.bringBack(ana, state, "big", 2);
    expect((await records.versions("big")).map((version) => version.version)).toEqual([4, 3]);
    // Version 2 is gone from the list, but version 4 reads its bytes, so they stay.
    expect(bytes.keys()).toEqual(["files/big/v2", "files/big/v3"]);
  });

  it("removes bytes two versions shared only when neither is kept", async () => {
    const file = await put(ana, content(1, 1), { name: "a.txt" });
    const firstStore = (await records.file(file.id))!.store;
    await save(ana, file.id, content(2, 2));
    await files.bringBack(ana, state, file.id, 1);
    for (let n = 0; n < 9; n++) await save(ana, file.id, content(5, 5));
    // Versions 3 to 12 are kept; version 3 is the one brought back from version 1.
    expect((await records.versions(file.id)).at(-1)).toMatchObject({
      version: 3,
      store: firstStore,
    });
    expect(bytes.keys()).toContain(firstStore);
    await save(ana, file.id, content(5, 5));
    expect(bytes.keys()).not.toContain(firstStore);
  });

  it("still saves when an old version cannot be removed, and removes it on the next save", async () => {
    const file = await put(ana, content(1, 1), { name: "a.txt" });
    for (let version = 2; version <= 10; version++) await save(ana, file.id, content(1, version));
    let refuse = true;
    const flaky: FileBytes = {
      ...bytes,
      delete: async (keys) => {
        if (refuse) throw new Error("The bucket refused.");
        await bytes.delete(keys);
      },
    };
    const through = new Files({ records, bytes: flaky, now: () => clock });
    const replaces = { id: file.id, version: 10 };
    expect(
      await through.done(ana, state, await send(ana, content(1), { replaces }, through)),
    ).toMatchObject({ version: 11 });
    expect(await records.versions(file.id)).toHaveLength(11);
    expect(notes()).toMatchObject([
      { what: "versions", id: file.id, message: "The bucket refused." },
    ]);
    refuse = false;
    await save(ana, file.id, content(1));
    expect((await records.versions(file.id)).map((version) => version.version)).toEqual([
      12, 11, 10, 9, 8, 7, 6, 5, 4, 3,
    ]);
    expect(bytes.keys()).toHaveLength(10);
  });
});

describe("a picture's small copy", () => {
  it("keeps one for a picture, from its owner or an editor, and sends it locked down", async () => {
    const file = await put(ana, content(10), { name: "photo.jpg" });
    await share(file.id, max, "editor");
    expect(await files.thumb(ana, file.id)).toBeNull();
    await files.setThumb(max, file.id, PNG.buffer);
    expect((await files.about(ana, state, file.id)).thumb).toBe(true);
    const sent = await files.thumb(ana, file.id);
    expect(await read(sent!.body)).toEqual(PNG);
    expect(sent!.headers).toEqual({
      "Content-Type": "image/png",
      "Content-Disposition": expect.stringMatching(/^inline; filename="[A-Za-z0-9_-]+\.png"; /),
      "Content-Length": String(PNG.byteLength),
      "Accept-Ranges": "bytes",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Cache-Control": "private, no-cache",
      Vary: "Cookie",
      ETag: `"${(await records.file(file.id))!.thumb}"`,
    });
    const old = (await records.file(file.id))!.thumb!;
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9]);
    await files.setThumb(ana, file.id, jpeg.buffer);
    expect(bytes.keys()).not.toContain(old);
    expect((await files.thumb(max, file.id))!.headers["Content-Type"]).toBe("image/jpeg");
    expect(bytes.keys()).toHaveLength(2);
  });

  it("refuses one for anything but a picture, of the wrong type, too large, or from a viewer", async () => {
    const text = await put(ana, content(10), { name: "notes.txt" });
    await expect(files.setThumb(ana, text.id, PNG.buffer)).rejects.toMatchObject({ status: 400 });
    const file = await put(ana, content(10), { name: "photo.jpg" });
    await expect(
      files.setThumb(ana, file.id, new TextEncoder().encode("<svg onload=alert(1)>").buffer),
    ).rejects.toMatchObject({ status: 415 });
    const large = new Uint8Array(FILE_LIMITS.thumbBytes + 1);
    large.set(PNG);
    await expect(files.setThumb(ana, file.id, large.buffer)).rejects.toMatchObject({ status: 413 });
    await share(file.id, max, "viewer");
    await expect(files.setThumb(max, file.id, PNG.buffer)).rejects.toMatchObject({ status: 403 });
    await expect(files.setThumb(lee, file.id, PNG.buffer)).rejects.toMatchObject(NOT_HERE);
    await expect(files.thumb(lee, file.id)).rejects.toMatchObject(NOT_HERE);
    expect((await records.file(file.id))?.thumb).toBeNull();
    expect(bytes.keys()).toHaveLength(2);
  });

  it("drops the small copy when a newer version is saved, since it no longer shows the file", async () => {
    const file = await put(ana, content(10), { name: "photo.jpg" });
    await files.setThumb(ana, file.id, PNG.buffer);
    await save(ana, file.id, content(20));
    expect((await records.file(file.id))?.thumb).toBeNull();
    expect(bytes.keys()).toHaveLength(2);
    await files.setThumb(ana, file.id, PNG.buffer);
    await files.bringBack(ana, state, file.id, 1);
    expect((await records.file(file.id))?.thumb).toBeNull();
  });
});

describe("clearing up", () => {
  it("removes a file for good 30 days after it was deleted, every version and small copy with it", async () => {
    const old = await put(ana, content(10), { name: "old.jpg" });
    await save(ana, old.id, content(20));
    await files.setThumb(ana, old.id, PNG.buffer);
    await share(old.id, max, "viewer");
    const kept = await put(ana, content(5), { name: "kept.txt" });
    await files.remove(ana, old.id);
    days(2);
    const recent = await put(ana, content(7), { name: "recent.txt" });
    await files.remove(ana, recent.id);
    days(29);
    await files.sweep();
    expect(await records.file(old.id)).toBeNull();
    expect(await records.versions(old.id)).toEqual([]);
    expect(await records.shares(old.id)).toEqual([]);
    expect(await records.file(recent.id)).not.toBeNull();
    expect(bytes.keys()).toEqual(
      [(await records.file(kept.id))!.store, (await records.file(recent.id))!.store].sort(),
    );
    expect(await records.used("ana")).toBe(12);
  });

  it("gives up an upload left for more than 24 hours, and leaves a younger one", async () => {
    const stale = await send(ana, content(8 * MIB + 5), { name: "clip.mp4" });
    minutes(60);
    const fresh = await send(ana, content(10));
    minutes(23 * 60 + 30);
    await files.sweep();
    expect(await records.upload(stale)).toBeNull();
    expect(await records.upload(fresh)).not.toBeNull();
    expect(await records.used("ana")).toBe(10);
    expect(await files.done(ana, state, fresh)).toMatchObject({ bytes: 10 });
  });

  it("removes what a refused save left behind, once its upload is too old", async () => {
    const file = await put(ana, content(10), { name: "a.txt" });
    const replaces = { id: file.id, version: 1 };
    const late = await send(ana, content(30), { replaces });
    await save(ana, file.id, content(20));
    await expect(files.done(ana, state, late)).rejects.toBeInstanceOf(SavedOver);
    expect(bytes.keys()).toHaveLength(3);
    days(2);
    await files.sweep();
    expect(await records.upload(late)).toBeNull();
    expect(bytes.keys()).toHaveLength(2);
    expect(await records.used("ana")).toBe(30);
  });

  it("removes at most 20 files and 20 uploads at a time", async () => {
    for (let n = 0; n < 25; n++) {
      await records.create(stored(`gone-${n}`, { deletedAt: clock.toISOString() }));
      await records.startUpload({
        id: `left-${n}`,
        owner: "ana",
        by: "ana",
        fileId: null,
        base: null,
        name: "a.txt",
        bytes: 1,
        store: `files/left-${n}/x`,
        upload: "",
        pieces: [],
        expiresAt: clock.toISOString(),
      });
    }
    days(31);
    const left = async () => [
      (await records.list({ member: "ana", scope: "deleted", limit: 50 })).rows.length,
      await records.openUploads("ana"),
    ];
    await files.sweep();
    expect(await left()).toEqual([5, 5]);
    await files.list(ana, state, {});
    expect(await left()).toEqual([0, 0]);
  });

  it("keeps the record while the bucket refuses, and finishes the job next time", async () => {
    const file = await put(ana, content(10), { name: "a.txt" });
    const other = await put(ana, content(10), { name: "b.txt" });
    await files.remove(ana, file.id);
    await files.remove(ana, other.id);
    const stale = await send(ana, content(10));
    days(31);
    let refuse = true;
    const flaky: FileBytes = {
      ...bytes,
      delete: async (keys) => {
        if (refuse && keys.includes((await records.file(file.id))!.store))
          throw new Error("The bucket refused.");
        await bytes.delete(keys);
      },
      abort: async (key, upload) => {
        if (refuse) throw new Error("The bucket refused.");
        await bytes.abort(key, upload);
      },
    };
    const through = new Files({ records, bytes: flaky, now: () => clock });
    await through.sweep();
    expect(await records.file(file.id)).not.toBeNull();
    expect(await records.file(other.id)).toBeNull();
    expect(await records.upload(stale)).not.toBeNull();
    expect(notes()).toMatchObject([
      { what: "file", id: file.id },
      { what: "upload", id: stale },
    ]);
    // What is noted names no file: IDs only.
    expect(JSON.stringify(notes())).not.toContain("a.txt");
    refuse = false;
    await through.sweep();
    expect(await records.file(file.id)).toBeNull();
    expect(await records.upload(stale)).toBeNull();
    expect(bytes.keys()).toEqual([]);
  });
});

describe("sharing a file", () => {
  const CHOOSE = { status: 400, message: "Choose an active member of Slice." };

  it("lets only its owner share it, with an active member who is not the owner", async () => {
    const file = await put(ana, content(10), { name: "plan.txt" });
    expect(await files.share(ana, state, file.id, "max", "editor")).toEqual([
      { member: { id: "max", name: "Max Example" }, role: "editor" },
    ]);
    await expect(files.share(max, state, file.id, "lee", "viewer")).rejects.toMatchObject(
      NOT_YOURS,
    );
    await expect(files.share(lee, state, file.id, "lee", "viewer")).rejects.toMatchObject(NOT_HERE);
    const withSuspended = {
      ...state,
      members: [...state.members, person("sam", "Sam Example", { status: "suspended" })],
    };
    for (const member of ["nobody", "sam", "ana", 7, null, undefined])
      await expect(
        files.share(ana, withSuspended, file.id, member, "viewer"),
        String(member),
      ).rejects.toMatchObject(CHOOSE);
    for (const role of ["owner", "admin", "", 1, undefined])
      await expect(
        files.share(ana, state, file.id, "lee", role),
        String(role),
      ).rejects.toMatchObject({
        status: 400,
        message: "Choose viewer or editor.",
      });
    expect(await records.shares(file.id)).toHaveLength(1);
  });

  it("shows the file to the person at once, changes what they can do, and takes it back", async () => {
    const file = await put(ana, content(10, 1), { name: "plan.txt" });
    await save(ana, file.id, content(20, 2));
    await files.share(ana, state, file.id, "max", "viewer");
    expect((await files.list(max, state, { scope: "shared" })).files).toMatchObject([
      { id: file.id, role: "viewer" },
    ]);
    await expect(files.bringBack(max, state, file.id, 1)).rejects.toMatchObject({ status: 403 });
    expect(await files.share(ana, state, file.id, "max", "editor")).toEqual([
      { member: { id: "max", name: "Max Example" }, role: "editor" },
    ]);
    expect(await files.bringBack(max, state, file.id, 1)).toMatchObject({
      version: 3,
      role: "editor",
    });
    expect(await files.share(ana, state, file.id, "max", null)).toEqual([]);
    await expect(files.about(max, state, file.id)).rejects.toMatchObject(NOT_HERE);
    expect((await files.list(max, state, { scope: "shared" })).files).toEqual([]);
    // Taking away what was never given is not a mistake.
    expect(await files.share(ana, state, file.id, "lee", null)).toEqual([]);
  });

  it("tells the owner who a file is shared with, and nobody else", async () => {
    const file = await put(ana, content(10), { name: "plan.txt" });
    await files.share(ana, state, file.id, "max", "editor");
    minutes(1);
    await files.share(ana, state, file.id, "lee", "viewer");
    expect((await files.about(ana, state, file.id)).shares).toEqual([
      { member: { id: "max", name: "Max Example" }, role: "editor" },
      { member: { id: "lee", name: "Lee Example" }, role: "viewer" },
    ]);
    expect(await files.about(max, state, file.id)).not.toHaveProperty("shares");
    expect(await files.about(lee, state, file.id)).not.toHaveProperty("shares");
  });

  it("does not share a deleted file until it is brought back", async () => {
    const file = await put(ana, content(10), { name: "plan.txt" });
    await files.remove(ana, file.id);
    await expect(files.share(ana, state, file.id, "max", "viewer")).rejects.toMatchObject({
      status: 409,
    });
  });

  it("lets a Slice admin open a member's file, and change nothing about it", async () => {
    const file = await put(ana, content(10, 4), { name: "private.txt" });
    await files.share(ana, state, file.id, "max", "editor");
    const admins = { ...state, members: [...state.members, ada] };
    const open = { range: null, download: false };
    const opened = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      const about = await files.about(ada, admins, file.id);
      expect(about).toMatchObject({ role: "viewer", owner: { id: "ana", name: "Ana Example" } });
      // Who else has it stays its owner's to know.
      expect(about).not.toHaveProperty("shares");
      expect(await read((await files.content(ada, file.id, open)).body)).toEqual(content(10, 4));
      expect(await files.thumb(ada, file.id)).toBeNull();
      // Each look at a file nobody shared with them is noted, by ID only.
      expect(opened.mock.calls.map((call) => JSON.parse(String(call[0])))).toEqual([
        { event: "files.admin_opened", what: "details", admin: "ada", file: file.id, owner: "ana" },
        { event: "files.admin_opened", what: "bytes", admin: "ada", file: file.id, owner: "ana" },
        {
          event: "files.admin_opened",
          what: "small picture",
          admin: "ada",
          file: file.id,
          owner: "ana",
        },
      ]);
      // The owner, and someone it was shared with, are not noted.
      await files.content(ana, file.id, open);
      await files.content(max, file.id, open);
      expect(opened).toHaveBeenCalledTimes(3);
    } finally {
      opened.mockRestore();
    }
    await expect(files.rename(ada, admins, file.id, "mine.txt")).rejects.toMatchObject(NOT_YOURS);
    await expect(files.remove(ada, file.id)).rejects.toMatchObject(NOT_YOURS);
    await expect(files.share(ada, admins, file.id, "ada", "editor")).rejects.toMatchObject(
      NOT_YOURS,
    );
    await expect(files.setThumb(ada, file.id, new ArrayBuffer(8))).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      files.start(ada, { name: "a.txt", bytes: 1, replaces: { id: file.id, version: 1 } }),
    ).rejects.toMatchObject(NOT_HERE);
    // Their own lists are still their own.
    expect((await files.list(ada, admins, {})).files).toEqual([]);
    expect((await files.list(ada, admins, { scope: "shared" })).files).toEqual([]);
    // Someone who is not an admin still has no way in.
    await expect(files.content(lee, file.id, open)).rejects.toMatchObject(NOT_HERE);
  });

  it("keeps a deleted file its owner's alone, even from a Slice admin", async () => {
    const file = await put(ana, content(10), { name: "gone.txt" });
    await files.remove(ana, file.id);
    const admins = { ...state, members: [...state.members, ada] };
    await expect(files.about(ada, admins, file.id)).rejects.toMatchObject(NOT_HERE);
    await expect(
      files.content(ada, file.id, { range: null, download: false }),
    ).rejects.toMatchObject(NOT_HERE);
  });

  it("leaves a shared file with the people it was shared with when its owner leaves", async () => {
    const file = await put(ana, content(10, 6), { name: "handover.txt" });
    await files.share(ana, state, file.id, "max", "editor");
    const suspended = {
      ...state,
      members: [{ ...ana, status: "suspended" as const }, max, lee],
    };
    expect(await files.about(max, suspended, file.id)).toMatchObject({
      role: "editor",
      owner: { id: "ana", name: "Ana Example" },
    });
    const gone = { ...state, members: [max, lee] };
    expect(await files.about(max, gone, file.id)).toMatchObject({
      role: "editor",
      owner: { id: "ana", name: "Former member" },
      changedBy: { id: "ana", name: "Former member" },
    });
    const sent = await files.content(max, file.id, { range: null, download: false });
    expect(await read(sent.body)).toEqual(content(10, 6));
    expect((await files.list(max, gone, { scope: "shared" })).files).toMatchObject([
      { id: file.id, owner: { name: "Former member" } },
    ]);
    // A newer version from the editor still counts against the owner who left.
    await save(max, file.id, content(20));
    expect(await records.used("ana")).toBe(30);
  });
});

describe("what a Slice admin is shown", () => {
  it("is how much each person stores, largest first, and nothing about what", async () => {
    await put(ana, content(100), { name: "Secret merger plan.docx" });
    const binned = await put(ana, content(50), { name: "Client list.xlsx" });
    await files.remove(ana, binned.id);
    await put(max, content(1000), { name: "Offsite photos.zip" });
    await records.create(stored("left", { owner: "former", bytes: 7 }));
    const admins = {
      ...state,
      members: [...state.members, ada, person("sam", "Sam Example", { status: "suspended" })],
    };
    await records.create(stored("sams", { owner: "sam", bytes: 3 }));
    const table = await files.storage(ada, admins);
    expect(table).toEqual([
      { person: { id: "max", name: "Max Example", active: true }, files: 1, bytes: 1000 },
      { person: { id: "ana", name: "Ana Example", active: true }, files: 2, bytes: 150 },
      { person: { id: "former", name: "Former member", active: false }, files: 1, bytes: 7 },
      { person: { id: "sam", name: "Sam Example", active: false }, files: 1, bytes: 3 },
    ]);
    expect(JSON.stringify(table)).not.toMatch(/Secret|Client|Offsite|docx|xlsx|zip|files\//);
  });

  it("lists one member's files for a Slice admin, to open and nothing more", async () => {
    const kept = await put(ana, content(100), { name: "plan.txt" });
    const binned = await put(ana, content(50), { name: "old.txt" });
    await files.remove(ana, binned.id);
    await put(max, content(10), { name: "max.txt" });
    const admins = { ...state, members: [...state.members, ada] };
    const opened = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const listed = await files.list(ada, admins, { member: "ana" });
    // Seeing a member's list is noted too, by ID only.
    const noted = opened.mock.calls.map((call) => JSON.parse(String(call[0])));
    opened.mockRestore();
    expect(noted).toEqual([{ event: "files.admin_listed", admin: "ada", member: "ana" }]);
    expect(listed.files).toMatchObject([
      { id: kept.id, role: "viewer", owner: { id: "ana", name: "Ana Example" } },
    ]);
    expect(listed.counts.document).toBe(1);
    expect(listed.used).toBe(150);
    expect(listed.admin).toBe(true);
    expect((await files.list(ada, admins, { member: "ana", search: "plan" })).files).toHaveLength(
      1,
    );
    await expect(
      files.list(ada, admins, { member: "ana", scope: "deleted" }),
    ).rejects.toMatchObject({
      status: 400,
      message: "An admin sees only a member's files in use.",
    });
  });

  it("lists another member's files for nobody else", async () => {
    await put(ana, content(10), { name: "plan.txt" });
    await expect(files.list(max, state, { member: "ana" })).rejects.toMatchObject({
      status: 403,
      message: "Only a Slice admin can see another member's files.",
    });
  });

  it("is shown to nobody else", async () => {
    await expect(files.storage(ana, state)).rejects.toMatchObject({
      status: 403,
      message: "Only a Slice admin can see how much each person stores.",
    });
  });
});

it("notes nothing when nothing went wrong", async () => {
  const file = await put(ana, content(10), { name: "a.txt" });
  await save(ana, file.id, content(20));
  await files.remove(ana, file.id);
  days(31);
  await files.list(ana, state, {});
  expect(notes()).toEqual([]);
});

describe("what a person is on a file in use, without a Slice admin's reach", () => {
  const admin = person("cy", "Cy Example", { owner: true });

  it("is their own role, with what an app is told of the file", async () => {
    const file = await put(ana, content(10), { name: "budget.csv" });
    expect(await files.inUse(ana, file.id)).toEqual({
      name: "budget.csv",
      kind: "sheet",
      bytes: 10,
      version: 1,
      role: "owner",
    });
    await share(file.id, max, "viewer");
    expect((await files.inUse(max, file.id))?.role).toBe("viewer");
    expect(await files.inUse(lee, file.id)).toBeNull();
    expect(await files.inUse(ana, "nothing-here")).toBeNull();
  });

  it("is nothing for a Slice admin it was not shared with, and nothing is noted", async () => {
    const noted = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const file = await put(ana, content(10));
    expect(await files.inUse(admin, file.id)).toBeNull();
    expect(noted).not.toHaveBeenCalled();
    noted.mockRestore();
    await share(file.id, admin, "editor");
    expect((await files.inUse(admin, file.id))?.role).toBe("editor");
  });

  it("is nothing for a deleted file, even to its owner", async () => {
    const file = await put(ana, content(10));
    await files.remove(ana, file.id);
    expect(await files.inUse(ana, file.id)).toBeNull();
  });
});

describe("which app made a file", () => {
  it("is recorded on a new file and on a copy, and left alone on a newer version", async () => {
    const made = await files.done(ana, state, await send(ana, content(10)), {
      madeBy: "sheets-example",
    });
    expect(made.madeBy).toBe("sheets-example");
    // A newer version of a file someone uploaded does not make it the app's.
    const uploaded = await put(ana, content(10));
    const newer = await files.done(
      ana,
      state,
      await send(ana, content(12), { replaces: { id: uploaded.id, version: 1 } }),
      { madeBy: "sheets-example" },
    );
    expect(newer).toMatchObject({ version: 2, madeBy: null });
    // A copy kept after someone saved first is the app's work.
    const late = await send(ana, content(14), { replaces: { id: uploaded.id, version: 1 } });
    const copy = await files.done(ana, state, late, { copy: true, madeBy: "sheets-example" });
    expect(copy).toMatchObject({ version: 1, madeBy: "sheets-example" });
    // And nothing is recorded when nothing is said, as for every upload from the Files page.
    expect((await put(ana, content(10))).madeBy).toBeNull();
  });
});
