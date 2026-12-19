import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import { FileRecords, type FileRow, type UploadRow } from "./records";

let fixture: Awaited<ReturnType<typeof database>>;
let records: FileRecords;
beforeAll(async () => {
  fixture = await database();
  await migrate(fixture.db);
  records = new FileRecords(fixture.db);
}, 30_000);
beforeEach(async () => {
  await reset(fixture.db);
});
afterAll(async () => {
  await fixture?.runtime.dispose();
});

const at = (minute: number) => new Date(Date.UTC(2026, 11, 7, 12, minute)).toISOString();
const file = (id: string, over: Partial<FileRow> = {}): FileRow => ({
  id,
  owner: "ana",
  name: `${id}.txt`,
  kind: "document",
  version: 1,
  bytes: 100,
  store: `files/${id}/v1`,
  thumb: null,
  madeBy: null,
  createdAt: at(0),
  changedAt: at(0),
  changedBy: "ana",
  deletedAt: null,
  ...over,
});
const upload = (id: string, over: Partial<UploadRow> = {}): UploadRow => ({
  id,
  owner: "ana",
  by: "ana",
  fileId: null,
  base: null,
  name: "new.txt",
  bytes: 1000,
  store: `files/x/${id}`,
  upload: `bucket-${id}`,
  pieces: [],
  expiresAt: at(60),
  ...over,
});
const count = async (table: string) =>
  (await fixture.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
const ids = (listed: { rows: { id: string }[] }) => listed.rows.map((row) => row.id);

describe("the list of files", () => {
  it("keeps a new file together with its first version", async () => {
    await records.create(file("a", { madeBy: null, thumb: null }));
    expect(await records.file("a")).toEqual(file("a"));
    expect(await records.versions("a")).toEqual([
      { fileId: "a", version: 1, store: "files/a/v1", bytes: 100, at: at(0), by: "ana" },
    ]);
    expect(await records.file("missing")).toBeNull();
  });

  it("lists what is yours, what is shared with you, and what you deleted, each apart", async () => {
    await records.create(file("mine"));
    await records.create(file("binned", { deletedAt: at(5) }));
    await records.create(file("theirs", { owner: "max", changedBy: "max" }));
    await records.create(file("theirs-binned", { owner: "max", deletedAt: at(5) }));
    await records.create(file("private", { owner: "max" }));
    for (const id of ["theirs", "theirs-binned"])
      await records.share({ fileId: id, member: "ana", role: "editor", by: "max", at: at(1) });
    const list = (scope: "yours" | "shared" | "deleted", member = "ana") =>
      records.list({ member, scope, limit: 50 });
    expect(ids(await list("yours"))).toEqual(["mine"]);
    expect((await list("yours")).rows[0].role).toBeNull();
    expect(await list("shared")).toMatchObject({ rows: [{ id: "theirs", role: "editor" }] });
    expect(ids(await list("deleted"))).toEqual(["binned"]);
    expect(ids(await list("deleted", "max"))).toEqual(["theirs-binned"]);
    expect(ids(await list("shared", "lee"))).toEqual([]);
  });

  it("finds accented names across casing and combining marks, including after rename", async () => {
    await records.create(file("a", { name: "Équipe.pdf", kind: "pdf" }));
    await records.create(file("b", { name: "Equipe.pdf", kind: "pdf" }));
    const find = async (search: string) =>
      ids(await records.list({ member: "ana", scope: "yours", search, limit: 50 }));
    for (const text of ["ÉQUIPE", "équipe", "e\u0301quipe"])
      expect(await find(text)).toEqual(["a"]);
    expect(await find("equipe")).toEqual(["b"]);
    await records.rename("a", "CAFE\u0301_100%.pdf", "pdf", "ana", at(1));
    expect(await find("équipe")).toEqual([]);
    expect(await find("café_100%")).toEqual(["a"]);
    expect(await find("café%")).toEqual([]);
  });

  it("continues past pages of unmatched names without repeating or skipping visible matches", async () => {
    for (const id of ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m"]) {
      const match = ["a", "b", "d", "f"].includes(id);
      await records.create(file(id, { name: match ? "Équipe.txt" : "Résumé.txt" }));
    }
    await records.create(file("z", { owner: "max", name: "Équipe.txt" }));
    const found: string[] = [];
    const cursors = new Set<string>();
    let after: string | undefined;
    do {
      const page = await records.list({
        member: "ana",
        scope: "yours",
        search: "équipe",
        limit: 2,
        after,
      });
      expect(page.rows.length).toBeLessThanOrEqual(2);
      if (!after) {
        expect(page.rows).toEqual([]);
        expect(page.next).not.toBeNull();
      }
      found.push(...ids(page));
      if (!page.next) break;
      expect(cursors.has(page.next)).toBe(false);
      cursors.add(page.next);
      after = page.next;
    } while (after);
    expect(found).toEqual(["f", "d", "b", "a"]);
  });

  it("narrows by kind and by a search that takes every character as itself", async () => {
    await records.create(file("a", { name: "100% plan.txt" }));
    await records.create(file("b", { name: "100 plans.txt" }));
    await records.create(file("c", { name: "Q3_review.pptx", kind: "slides" }));
    await records.create(file("d", { name: "Q3 review.pptx", kind: "slides" }));
    const found = async (q: { kind?: FileRow["kind"]; search?: string }) =>
      ids(await records.list({ member: "ana", scope: "yours", limit: 50, ...q })).sort();
    expect(await found({ kind: "slides" })).toEqual(["c", "d"]);
    expect(await found({ search: "100%" })).toEqual(["a"]);
    expect(await found({ search: "q3_" })).toEqual(["c"]);
    expect(await found({ search: "REVIEW" })).toEqual(["c", "d"]);
    expect(await found({ search: "review", kind: "document" })).toEqual([]);
    expect(await found({ search: "x".repeat(200) })).toEqual([]);
  });

  it("pages through, newest change first, with no file twice", async () => {
    for (const [id, minute] of [
      ["a", 1],
      ["b", 3],
      ["c", 3],
      ["d", 2],
      ["e", 5],
    ] as const)
      await records.create(file(id, { changedAt: at(minute) }));
    const seen: string[] = [];
    let after: string | undefined;
    for (let page = 0; page < 5; page++) {
      const listed = await records.list({ member: "ana", scope: "yours", limit: 2, after });
      expect(listed.rows.length).toBeLessThanOrEqual(2);
      seen.push(...ids(listed));
      if (!listed.next) break;
      after = listed.next;
    }
    expect(seen).toEqual(["e", "c", "b", "d", "a"]);
  });

  it("says no page follows the last one, also when it is full", async () => {
    await records.create(file("a"));
    await records.create(file("b"));
    expect((await records.list({ member: "ana", scope: "yours", limit: 2 })).next).toBeNull();
  });

  it("counts each kind as the list would show it", async () => {
    await records.create(file("a"));
    await records.create(file("b", { kind: "slides" }));
    await records.create(file("c", { kind: "slides" }));
    await records.create(file("gone", { kind: "pdf", deletedAt: at(1) }));
    await records.create(file("theirs", { owner: "max", kind: "video" }));
    await records.share({ fileId: "theirs", member: "ana", role: "viewer", by: "max", at: at(1) });
    const none = {
      document: 0,
      sheet: 0,
      slides: 0,
      picture: 0,
      vector: 0,
      video: 0,
      sound: 0,
      pdf: 0,
      other: 0,
    };
    expect(await records.counts("ana", "yours")).toEqual({ ...none, document: 1, slides: 2 });
    expect(await records.counts("ana", "shared")).toEqual({ ...none, video: 1 });
    expect(await records.counts("ana", "deleted")).toEqual({ ...none, pdf: 1 });
    expect(await records.counts("lee", "yours")).toEqual(none);
  });

  it("renames, marks deleted and brought back, and keeps a small picture's name", async () => {
    await records.create(file("a"));
    await records.rename("a", "deck.pptx", "slides", "max", at(9));
    await records.setDeleted("a", at(10));
    await records.setThumb("a", "thumbs/a/1");
    expect(await records.file("a")).toMatchObject({
      name: "deck.pptx",
      kind: "slides",
      changedBy: "max",
      changedAt: at(9),
      deletedAt: at(10),
      thumb: "thumbs/a/1",
      version: 1,
    });
    await records.setDeleted("a", null);
    await records.setThumb("a", null);
    expect(await records.file("a")).toMatchObject({ deletedAt: null, thumb: null });
  });
});

describe("a file's versions", () => {
  const next = (version: number, store = `files/a/v${version}`) => ({
    fileId: "a",
    version,
    store,
    bytes: 250,
    at: at(version),
    by: "max",
  });

  it("makes a newer version the newest for one saver only", async () => {
    await records.create(file("a"));
    const [first, second] = await Promise.all([
      records.advance("a", 1, next(2, "files/a/first")),
      records.advance("a", 1, next(2, "files/a/second")),
    ]);
    expect([first, second].sort()).toEqual([false, true]);
    const versions = await records.versions("a");
    expect(versions.map((version) => version.version)).toEqual([2, 1]);
    const kept = first ? "files/a/first" : "files/a/second";
    expect(versions[0]).toEqual({ ...next(2, kept) });
    expect(await records.file("a")).toMatchObject({
      version: 2,
      bytes: 250,
      store: kept,
      changedAt: at(2),
      changedBy: "max",
    });
    expect(await records.advance("a", 1, next(2, "files/a/late"))).toBe(false);
    expect(await records.versions("a")).toHaveLength(2);
  });

  it("does not add a version to a deleted file, or to one that is not there", async () => {
    await records.create(file("a", { deletedAt: at(1) }));
    expect(await records.advance("a", 1, next(2))).toBe(false);
    expect(await records.advance("missing", 1, { ...next(2), fileId: "missing" })).toBe(false);
    expect(await count("file_versions")).toBe(1);
  });

  it("drops the versions it is told to, and knows whether bytes are still needed", async () => {
    await records.create(file("a"));
    await records.advance("a", 1, next(2));
    await records.advance("a", 2, next(3, "files/a/v1"));
    expect(await records.storeInUse("files/a/v1")).toBe(true);
    await records.dropVersions("a", [1]);
    await records.dropVersions("a", []);
    expect((await records.versions("a")).map((version) => version.version)).toEqual([3, 2]);
    expect(await records.storeInUse("files/a/v1")).toBe(true);
    expect(await records.storeInUse("files/a/v2")).toBe(true);
    await records.dropVersions("a", [2]);
    expect(await records.storeInUse("files/a/v2")).toBe(false);
  });
});

describe("what a person is using", () => {
  it("adds every kept version, deleted files and what unfinished uploads declared", async () => {
    await records.create(file("a"));
    await records.advance("a", 1, {
      fileId: "a",
      version: 2,
      store: "files/a/v2",
      bytes: 250,
      at: at(2),
      by: "max",
    });
    await records.create(file("binned", { bytes: 40, deletedAt: at(1) }));
    await records.create(file("theirs", { owner: "max", bytes: 7000 }));
    await records.startUpload(upload("u1", { bytes: 1000 }));
    await records.startUpload(upload("u2", { owner: "ana", by: "max", bytes: 5 }));
    await records.startUpload(upload("u3", { owner: "max", by: "max", bytes: 9000 }));
    expect(await records.used("ana")).toBe(100 + 250 + 40 + 1000 + 5);
    expect(await records.used("lee")).toBe(0);
  });

  it("counts bytes that two versions share once", async () => {
    await records.create(file("a"));
    await records.advance("a", 1, {
      fileId: "a",
      version: 2,
      store: "files/a/v1",
      bytes: 100,
      at: at(2),
      by: "ana",
    });
    expect(await records.used("ana")).toBe(100);
  });

  it("adds up each person's files for a Slice admin, largest first", async () => {
    await records.create(file("a", { bytes: 10 }));
    await records.create(file("b", { bytes: 20, deletedAt: at(1) }));
    await records.create(file("c", { owner: "max", bytes: 500 }));
    expect(await records.totals()).toEqual([
      { owner: "max", files: 1, bytes: 500 },
      { owner: "ana", files: 2, bytes: 30 },
    ]);
  });
});

describe("who a file is shared with", () => {
  it("adds a person, changes what they are, and takes them away", async () => {
    await records.create(file("a"));
    await records.share({ fileId: "a", member: "max", role: "viewer", by: "ana", at: at(1) });
    expect(await records.roleOf("a", "max")).toBe("viewer");
    await records.share({ fileId: "a", member: "max", role: "editor", by: "ana", at: at(2) });
    expect(await records.shares("a")).toEqual([
      { fileId: "a", member: "max", role: "editor", by: "ana", at: at(2) },
    ]);
    expect(await records.roleOf("a", "lee")).toBeNull();
    await records.unshare("a", "max");
    await records.unshare("a", "max");
    expect(await records.roleOf("a", "max")).toBeNull();
  });
});

describe("uploads that are under way", () => {
  it("keeps an upload and gives it back as it was", async () => {
    const row = upload("u1", { fileId: "a", base: 3 });
    await records.startUpload(row);
    expect(await records.upload("u1")).toEqual(row);
    expect(await records.upload("missing")).toBeNull();
  });

  it("keeps each piece once, however often and in whatever order it arrives", async () => {
    await records.startUpload(upload("u1"));
    await Promise.all([
      records.keepPiece("u1", { n: 2, etag: "two", bytes: 5 }),
      records.keepPiece("u1", { n: 1, etag: "one", bytes: 8 }),
      records.keepPiece("u1", { n: 3, etag: "three", bytes: 2 }),
    ]);
    await records.keepPiece("u1", { n: 2, etag: "two-again", bytes: 6 });
    expect((await records.upload("u1"))?.pieces).toEqual([
      { n: 1, etag: "one", bytes: 8 },
      { n: 2, etag: "two-again", bytes: 6 },
      { n: 3, etag: "three", bytes: 2 },
    ]);
  });

  it("starts an upload only while it fits the limits it is given, checked as it is written", async () => {
    await records.create(file("a", { bytes: 600 }));
    const most = { uploads: 2, bytes: 1000 };
    expect(await records.startUpload(upload("u1", { bytes: 401 }), most)).toBe(false);
    expect(await records.startUpload(upload("u1", { bytes: 300 }), most)).toBe(true);
    expect(await records.startUpload(upload("u2", { bytes: 101 }), most)).toBe(false);
    expect(await records.startUpload(upload("u2", { bytes: 100 }), most)).toBe(true);
    expect(await records.startUpload(upload("u3", { bytes: 0 }), most)).toBe(false);
    // The count is the uploader's; the bytes are the owner's.
    expect(await records.startUpload(upload("u4", { by: "max", bytes: 1 }), most)).toBe(false);
    expect(
      await records.startUpload(upload("u5", { owner: "max", by: "max", bytes: 1000 }), most),
    ).toBe(true);
    expect(await records.openUploads("ana")).toBe(2);
  });

  it("notes that an upload's pieces were joined", async () => {
    await records.startUpload(upload("u1"));
    await records.joinedUpload("u1");
    expect(await records.upload("u1")).toMatchObject({ upload: "", store: "files/x/u1" });
  });

  it("counts the uploads one person has under way, and forgets a finished one", async () => {
    await records.startUpload(upload("u1"));
    await records.startUpload(upload("u2"));
    await records.startUpload(upload("u3", { by: "max" }));
    expect(await records.openUploads("ana")).toBe(2);
    await records.endUpload("u1");
    await records.endUpload("u1");
    expect(await records.openUploads("ana")).toBe(1);
    expect(await records.upload("u1")).toBeNull();
  });
});

describe("finishing an upload", () => {
  it("makes its file only while the upload is under way, and forgets the upload with it", async () => {
    await records.startUpload(upload("u1", { store: "files/a/v1" }));
    expect(await records.create(file("a"), "u1")).toBe(true);
    expect(await records.upload("u1")).toBeNull();
    expect(await records.versions("a")).toHaveLength(1);
    // Asked again, the upload is gone: nothing is made, under this name or another.
    expect(await records.create(file("b", { store: "files/a/v1" }), "u1")).toBe(false);
    expect(await records.file("b")).toBeNull();
    expect(await count("files")).toBe(1);
    expect(await count("file_versions")).toBe(1);
  });

  it("makes a file only while it fits the allowance it is given, not counting its own upload", async () => {
    await records.create(file("a", { bytes: 600 }));
    await records.startUpload(upload("u1", { bytes: 300, store: "files/b/v1" }));
    await records.startUpload(upload("u2", { bytes: 100, store: "files/x/u2" }));
    // 600 kept and 100 under way elsewhere: 300 more fits in 1000, 301 does not.
    expect(await records.create(file("b", { bytes: 301, store: "files/b/v1" }), "u1", 1000)).toBe(
      false,
    );
    expect(await records.upload("u1")).not.toBeNull();
    expect(await records.create(file("b", { bytes: 300, store: "files/b/v1" }), "u1", 1000)).toBe(
      true,
    );
    expect(await records.upload("u1")).toBeNull();
  });

  it("forgets the upload a newer version came from only if that version was saved", async () => {
    await records.create(file("a"));
    const next = (store: string) => ({
      fileId: "a",
      version: 2,
      store,
      bytes: 50,
      at: at(1),
      by: "ana",
    });
    await records.startUpload(upload("won", { fileId: "a", base: 1, store: "files/a/won" }));
    await records.startUpload(upload("lost", { fileId: "a", base: 1, store: "files/a/lost" }));
    expect(await records.advance("a", 1, next("files/a/won"), "won")).toBe(true);
    expect(await records.upload("won")).toBeNull();
    expect(await records.advance("a", 1, next("files/a/lost"), "lost")).toBe(false);
    expect(await records.upload("lost")).not.toBeNull();
  });
});

describe("clearing up", () => {
  it("finds only what is past its time, oldest first, and no more than it is asked for", async () => {
    for (const [id, minute] of [
      ["old-1", 1],
      ["old-2", 2],
      ["old-3", 3],
      ["recent", 30],
    ] as const)
      await records.create(file(id, { deletedAt: at(minute) }));
    await records.create(file("kept"));
    await records.startUpload(upload("stale-1", { expiresAt: at(1) }));
    await records.startUpload(upload("stale-2", { expiresAt: at(2) }));
    await records.startUpload(upload("fresh", { expiresAt: at(50) }));
    const due = await records.due(at(20), at(10), 2);
    expect(due.files.map((row) => row.id)).toEqual(["old-1", "old-2"]);
    expect(due.uploads.map((row) => row.id)).toEqual(["stale-1", "stale-2"]);
    const all = await records.due(at(20), at(10), 50);
    expect(all.files.map((row) => row.id)).toEqual(["old-1", "old-2", "old-3"]);
    expect(all.uploads.map((row) => row.id)).toEqual(["stale-1", "stale-2"]);
  });

  it("forgets a file with its versions and its shares, and nothing else", async () => {
    await records.create(file("a"));
    await records.create(file("b"));
    await records.advance("a", 1, {
      fileId: "a",
      version: 2,
      store: "files/a/v2",
      bytes: 1,
      at: at(1),
      by: "ana",
    });
    await records.share({ fileId: "a", member: "max", role: "viewer", by: "ana", at: at(1) });
    await records.share({ fileId: "b", member: "max", role: "viewer", by: "ana", at: at(1) });
    await records.forget("a");
    expect(await records.file("a")).toBeNull();
    expect([
      await count("files"),
      await count("file_versions"),
      await count("file_shares"),
    ]).toEqual([1, 1, 1]);
  });
});
