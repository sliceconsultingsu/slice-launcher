import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import type { Member, MemberApp, SignedInIdentity, State } from "../membership/contracts";
import { filesPath, filesRequest, type FilesDeps } from "./api";
import { memoryBytes } from "./bytes";
import { OpenRecords } from "./open-records";
import { FileOpens } from "./opens";
import { FileRecords } from "./records";
import { FILE_LIMITS } from "./rules";
import { Files } from "./service";

let fixture: Awaited<ReturnType<typeof database>>;
let records: FileRecords;
let bytes: ReturnType<typeof memoryBytes>;
let state: State;
let loads: number;
let deps: FilesDeps;
let logged: ReturnType<typeof vi.spyOn>;
beforeAll(async () => {
  fixture = await database();
  await migrate(fixture.db);
}, 30_000);
beforeEach(async () => {
  await reset(fixture.db);
  records = new FileRecords(fixture.db);
  bytes = memoryBytes();
  state = { ...base, members: [ana, max, lee, ada] };
  loads = 0;
  deps = {
    load: async () => {
      loads++;
      return state;
    },
    files: new Files({ records, bytes }),
  };
  logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  logged.mockRestore();
});
afterAll(async () => {
  await fixture?.runtime.dispose();
});

// Made-up people: Ana owns the files, Max is who she shares with, Lee is nobody to them, and
// Ada is a Slice admin.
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
const ada = person("ada", "Ada Example", { owner: true });
const base: State = {
  revision: 1,
  ownerEmail: null,
  ownerClaimed: true,
  members: [],
  levels: [],
  apps: [],
  memberApps: [],
  projects: [],
};
const as = (member: Member): SignedInIdentity => ({
  subject: member.subject ?? "",
  email: member.email,
  emailManaged: true,
});

const ORIGIN = "https://slice.example";
type Sent = {
  json?: unknown;
  body?: BodyInit | Uint8Array;
  origin?: string | null;
  headers?: Record<string, string>;
};
/** Sends one request to Files as a signed-in person, the way the route does. */
function call(me: Member, method: string, address: string, sent: Sent = {}, using = deps) {
  const url = new URL(`${ORIGIN}/api/files${address}`);
  const headers = new Headers(sent.headers);
  const origin = sent.origin === undefined ? ORIGIN : sent.origin;
  if (method !== "GET" && origin !== null) headers.set("origin", origin);
  const body = (sent.json !== undefined ? JSON.stringify(sent.json) : sent.body) as
    BodyInit | undefined;
  const request = new Request(url, {
    method,
    headers,
    body,
    ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
  } as RequestInit);
  const path = url.pathname.slice("/api/files".length).split("/").filter(Boolean);
  return filesRequest(request, path, as(me), using);
}
const told = async <T = Record<string, unknown>>(response: Response | Promise<Response>) =>
  (await (await response).json()) as T;
const bytesOf = async (response: Response) => new Uint8Array(await response.arrayBuffer());
const content = (size: number, value = 1) => new Uint8Array(size).fill(value);
type FileTold = { file: { id: string; name: string; version: number; [key: string]: unknown } };

/** Uploads a whole small file through the addresses, and answers the file. */
async function upload(
  me: Member,
  name: string,
  body: Uint8Array,
  replaces?: { id: string; version: number },
) {
  const started = await call(me, "POST", "/uploads", {
    json: { name, bytes: body.byteLength, replaces },
  });
  expect(started.status).toBe(201);
  const { upload: id } = await told<{ upload: string }>(started);
  expect((await call(me, "PUT", `/uploads/${id}/1`, { body })).status).toBe(200);
  return { id, done: await call(me, "POST", `/uploads/${id}/done`, { json: {} }) };
}
const make = async (me: Member, name: string, body = content(100)) =>
  (await told<FileTold>((await upload(me, name, body)).done)).file;
const SWITCHED_OFF = { error: "Files are switched off." };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

it("reads the parts of an address that follow /api/files", () => {
  const parts = (address: string) => filesPath(new Request(`${ORIGIN}${address}`));
  expect(parts("/api/files")).toEqual([]);
  expect(parts("/api/files/")).toEqual([]);
  expect(parts("/api/files/abc/content?version=2")).toEqual(["abc", "content"]);
  expect(parts("/api/files/uploads/abc/12")).toEqual(["uploads", "abc", "12"]);
});

describe("the addresses of Files", () => {
  it("takes an upload in pieces and answers the new file", async () => {
    const started = await call(ana, "POST", "/uploads", { json: { name: "notes.txt", bytes: 5 } });
    expect(started.status).toBe(201);
    expect(started.headers.get("cache-control")).toBe("private, no-store");
    const { upload: id, ...rest } = await told<{ upload: string }>(started);
    expect(rest).toEqual({ pieces: 1, pieceBytes: FILE_LIMITS.pieceBytes });
    const piece = await call(ana, "PUT", `/uploads/${id}/1`, { body: content(5, 7) });
    expect([piece.status, await told(piece)]).toEqual([200, { piece: 1 }]);
    const done = await call(ana, "POST", `/uploads/${id}/done`, { json: {} });
    expect(done.status).toBe(201);
    expect(await told(done)).toMatchObject({
      file: { name: "notes.txt", kind: "document", bytes: 5, version: 1, role: "owner" },
    });
  });

  it("finishes an upload sent with no body at all", async () => {
    const { upload: id } = await told<{ upload: string }>(
      call(ana, "POST", "/uploads", { json: { name: "notes.txt", bytes: 5 } }),
    );
    await call(ana, "PUT", `/uploads/${id}/1`, { body: content(5) });
    expect((await call(ana, "POST", `/uploads/${id}/done`)).status).toBe(201);
  });

  it("gives an upload up", async () => {
    const { upload: id } = await told<{ upload: string }>(
      call(ana, "POST", "/uploads", { json: { name: "notes.txt", bytes: 5 } }),
    );
    const gone = await call(ana, "DELETE", `/uploads/${id}`);
    expect([gone.status, await gone.text()]).toEqual([204, ""]);
    expect(await records.upload(id)).toBeNull();
    expect((await call(ana, "DELETE", `/uploads/${id}`)).status).toBe(404);
  });

  it("lists a person's files, and narrows the list as the address asks", async () => {
    await make(ana, "notes.txt");
    const deck = await make(ana, "deck.pptx", content(50));
    const all = await call(ana, "GET", "");
    expect(all.status).toBe(200);
    expect(await told(all)).toMatchObject({
      files: [{ name: "deck.pptx" }, { name: "notes.txt" }],
      counts: { document: 1, slides: 1 },
      used: 150,
      allowance: FILE_LIMITS.personBytes,
      next: null,
      admin: false,
    });
    expect(await told(call(ana, "GET", "?kind=slides&search=DECK"))).toMatchObject({
      files: [{ id: deck.id }],
    });
    expect((await told<{ files: unknown[] }>(call(ana, "GET", "?scope=deleted"))).files).toEqual(
      [],
    );
    expect((await call(ana, "GET", "?scope=everything")).status).toBe(400);
    expect((await told<{ admin: boolean }>(call(ada, "GET", ""))).admin).toBe(true);
  });

  it("tells a person about one file, and changes it one thing at a time", async () => {
    const file = await make(ana, "notes.txt");
    expect(await told(call(ana, "GET", `/${file.id}`))).toMatchObject({
      file: { id: file.id, versions: [{ version: 1, bytes: 100 }], shares: [] },
    });
    const renamed = await call(ana, "PATCH", `/${file.id}`, { json: { name: "plan.md" } });
    expect([renamed.status, await told(renamed)]).toMatchObject([
      200,
      { file: { name: "plan.md" } },
    ]);
    const binned = await told<FileTold>(
      call(ana, "PATCH", `/${file.id}`, { json: { deleted: true } }),
    );
    expect(binned.file.deletedAt).toEqual(expect.any(String));
    const back = await told<FileTold>(
      call(ana, "PATCH", `/${file.id}`, { json: { deleted: false } }),
    );
    expect(back.file.deletedAt).toBeNull();
    const second = await upload(ana, "plan.md", content(20), { id: file.id, version: 1 });
    expect([second.done.status, await told(second.done)]).toMatchObject([
      201,
      { file: { id: file.id, version: 2, bytes: 20 } },
    ]);
    expect(await told(call(ana, "PATCH", `/${file.id}`, { json: { version: 1 } }))).toMatchObject({
      file: { version: 3, bytes: 100 },
    });
  });

  it("refuses a change that names nothing, two things, or something of the wrong sort", async () => {
    const file = await make(ana, "notes.txt");
    for (const json of [
      {},
      { name: "a.txt", deleted: true },
      { deleted: "yes" },
      { version: "1" },
      { owner: "max" },
      [],
      "name",
      null,
    ])
      expect((await call(ana, "PATCH", `/${file.id}`, { json })).status, JSON.stringify(json)).toBe(
        400,
      );
    expect((await call(ana, "PATCH", `/${file.id}`, { body: "{not json" })).status).toBe(400);
    expect((await call(ana, "POST", "/uploads", { json: ["notes.txt", 5] })).status).toBe(400);
    expect((await call(ana, "PUT", `/${file.id}/shares`, { json: 7 })).status).toBe(400);
    expect((await records.file(file.id))?.name).toBe("notes.txt");
  });

  it("sends a file's bytes, a part of them, and an earlier version", async () => {
    const body = Uint8Array.from({ length: 100 }, (_, at) => at);
    const file = await make(ana, "clip.mp4", body);
    const whole = await call(ana, "GET", `/${file.id}/content`);
    expect(whole.status).toBe(200);
    expect(await bytesOf(whole)).toEqual(body);
    expect(Object.fromEntries(whole.headers)).toMatchObject({
      "content-type": "video/mp4",
      "content-disposition": "inline; filename=\"clip.mp4\"; filename*=UTF-8''clip.mp4",
      "content-length": "100",
      "accept-ranges": "bytes",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
      "cross-origin-resource-policy": "same-origin",
      "cache-control": "private, no-cache",
      vary: "Cookie",
      etag: expect.stringMatching(/^"files\/.+"$/),
    });
    const part = await call(ana, "GET", `/${file.id}/content`, {
      headers: { range: "bytes=10-19" },
    });
    expect([part.status, part.headers.get("content-range")]).toEqual([206, "bytes 10-19/100"]);
    expect([...(await bytesOf(part))]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    const past = await call(ana, "GET", `/${file.id}/content`, {
      headers: { range: "bytes=500-" },
    });
    expect([past.status, past.headers.get("content-range"), await past.text()]).toEqual([
      416,
      "bytes */100",
      "",
    ]);
    const saved = await call(ana, "GET", `/${file.id}/content?download=1`);
    expect(saved.headers.get("content-disposition")).toMatch(/^attachment; /);
    await upload(ana, "clip.mp4", content(3, 9), { id: file.id, version: 1 });
    expect([...(await bytesOf(await call(ana, "GET", `/${file.id}/content`)))]).toEqual([9, 9, 9]);
    expect(await bytesOf(await call(ana, "GET", `/${file.id}/content?version=1`))).toEqual(body);
    for (const version of ["7", "one", "1.5", "-1", ""])
      expect(
        (await call(ana, "GET", `/${file.id}/content?version=${version}`)).status,
        version,
      ).toBe(404);
  });

  it("keeps and sends a picture's small copy", async () => {
    const file = await make(ana, "photo.jpg");
    const none = await call(ana, "GET", `/${file.id}/thumb`);
    expect([none.status, await told(none)]).toEqual([
      404,
      { error: "This file has no small picture." },
    ]);
    const kept = await call(ana, "PUT", `/${file.id}/thumb`, { body: PNG });
    expect([kept.status, await kept.text()]).toEqual([204, ""]);
    const sent = await call(ana, "GET", `/${file.id}/thumb`);
    expect(sent.status).toBe(200);
    expect(await bytesOf(sent)).toEqual(PNG);
    expect(Object.fromEntries(sent.headers)).toMatchObject({
      "content-type": "image/png",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
      "cache-control": "private, no-cache",
    });
    const large = new Uint8Array(FILE_LIMITS.thumbBytes + 1);
    large.set(PNG);
    expect((await call(ana, "PUT", `/${file.id}/thumb`, { body: large })).status).toBe(413);
    expect((await call(ana, "PUT", `/${file.id}/thumb`, { body: "<svg/>" })).status).toBe(415);
  });

  it("shares a file, and lets a Slice admin see sizes and open files", async () => {
    const file = await make(ana, "Secret plan.txt");
    const shared = await call(ana, "PUT", `/${file.id}/shares`, {
      json: { member: "max", role: "editor" },
    });
    expect([shared.status, await told(shared)]).toEqual([
      200,
      { shares: [{ member: { id: "max", name: "Max Example" }, role: "editor" }] },
    ]);
    expect(await told(call(max, "GET", "?scope=shared"))).toMatchObject({
      files: [{ id: file.id, role: "editor" }],
    });
    expect(
      await told(call(ana, "PUT", `/${file.id}/shares`, { json: { member: "max", role: null } })),
    ).toEqual({ shares: [] });
    expect((await call(lee, "GET", `/${file.id}`)).status).toBe(404);
    // A Slice admin may open it and list Ana's files; nobody else may list them.
    const opened = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      expect((await call(ada, "GET", `/${file.id}/content`)).status).toBe(200);
      expect(await told(call(ada, "GET", "?member=ana"))).toMatchObject({
        files: [{ id: file.id, role: "viewer" }],
      });
      // The opening and the listing are each noted.
      expect(opened).toHaveBeenCalledTimes(2);
    } finally {
      opened.mockRestore();
    }
    expect((await call(max, "GET", "?member=ana")).status).toBe(403);
    expect((await call(ada, "PATCH", `/${file.id}`, { json: { deleted: true } })).status).toBe(403);
    const table = await call(ada, "GET", "/storage");
    const people = await table.text();
    expect([table.status, JSON.parse(people)]).toEqual([
      200,
      {
        people: [
          { person: { id: "ana", name: "Ana Example", active: true }, files: 1, bytes: 100 },
        ],
      },
    ]);
    expect(people).not.toContain("Secret");
    expect((await call(ana, "GET", "/storage")).status).toBe(403);
  });

  it("answers a save over an unseen version with what the page needs to keep a copy", async () => {
    const file = await make(ana, "deck.pptx");
    await call(ana, "PUT", `/${file.id}/shares`, { json: { member: "max", role: "editor" } });
    const replaces = { id: file.id, version: 1 };
    const started = await told<{ upload: string }>(
      call(max, "POST", "/uploads", { json: { name: "deck.pptx", bytes: 30, replaces } }),
    );
    await call(max, "PUT", `/uploads/${started.upload}/1`, { body: content(30) });
    await upload(ana, "deck.pptx", content(20), replaces);
    const refused = await call(max, "POST", `/uploads/${started.upload}/done`, { json: {} });
    expect([refused.status, await told(refused)]).toEqual([
      409,
      {
        error: "Someone saved a newer version while you were working.",
        current: 2,
        upload: started.upload,
      },
    ]);
    const copy = await call(max, "POST", `/uploads/${started.upload}/done`, {
      json: { copy: true },
    });
    expect([copy.status, await told(copy)]).toMatchObject([
      201,
      { file: { name: "deck (copy).pptx", owner: { id: "max" }, version: 1 } },
    ]);
  });

  it("answers any other method 405 and any other address 404", async () => {
    const file = await make(ana, "notes.txt");
    const wrong: [string, string, string][] = [
      ["POST", "", "GET"],
      ["DELETE", "/storage", "GET"],
      ["GET", "/uploads", "POST"],
      ["GET", "/uploads/abc/1", "PUT"],
      ["PUT", "/uploads/abc/done", "POST"],
      ["GET", "/uploads/abc", "DELETE"],
      ["DELETE", `/${file.id}`, "GET, PATCH"],
      ["POST", `/${file.id}/content`, "GET"],
      ["DELETE", `/${file.id}/thumb`, "GET, PUT"],
      ["GET", `/${file.id}/shares`, "PUT"],
    ];
    for (const [method, address, allow] of wrong) {
      const refused = await call(ana, method, address);
      expect([refused.status, refused.headers.get("allow")], `${method} ${address}`).toEqual([
        405,
        allow,
      ]);
    }
    for (const address of [
      `/${file.id}/versions`,
      `/${file.id}/content/extra`,
      "/uploads/abc/one",
      "/uploads/abc/1/2",
      "/a/b/c/d",
    ])
      expect((await call(ana, "GET", address)).status, address).toBe(404);
    expect((await records.file(file.id))?.deletedAt).toBeNull();
  });
});

describe("who Files answers", () => {
  it("answers nothing at all while it is switched off, and asks nothing", async () => {
    const off: FilesDeps = { load: deps.load };
    const addresses: [string, string][] = [
      ["GET", ""],
      ["GET", "/storage"],
      ["POST", "/uploads"],
      ["PUT", "/uploads/abc/1"],
      ["POST", "/uploads/abc/done"],
      ["DELETE", "/uploads/abc"],
      ["GET", "/abc"],
      ["PATCH", "/abc"],
      ["GET", "/abc/content"],
      ["GET", "/abc/thumb"],
      ["PUT", "/abc/shares"],
      ["GET", "/no/such/address"],
    ];
    for (const [method, address] of addresses) {
      const refused = await call(ana, method, address, {}, off);
      expect([refused.status, await told(refused)], `${method} ${address}`).toEqual([
        503,
        SWITCHED_OFF,
      ]);
    }
    expect(loads).toBe(0);
  });

  it("refuses someone who is no longer an active member, whatever they had under way", async () => {
    const file = await make(max, "mine.txt");
    const { upload: id } = await told<{ upload: string }>(
      call(max, "POST", "/uploads", { json: { name: "next.txt", bytes: 5 } }),
    );
    state = { ...state, members: [ana, { ...max, status: "suspended" }, lee] };
    const refused = [
      await call(max, "PUT", `/uploads/${id}/1`, { body: content(5) }),
      await call(max, "POST", `/uploads/${id}/done`, { json: {} }),
      await call(max, "GET", `/${file.id}/content`),
      await call(max, "GET", ""),
    ];
    for (const response of refused)
      expect([response.status, await told(response)]).toEqual([
        403,
        { error: "An active Slice membership is required. Visit your account." },
      ]);
    expect((await records.upload(id))?.pieces).toEqual([]);
    // Someone signed in who was never a member, or whose address changed, is refused the same.
    const stranger = person("zed", "Zed Example");
    expect((await call(stranger, "GET", "")).status).toBe(403);
    expect((await call({ ...ana, email: "other@example.test" }, "GET", "")).status).toBe(403);
  });

  it("refuses a change that does not come from Slice OS's own page, and stores nothing", async () => {
    const file = await make(ana, "notes.txt");
    const changes: [string, string, Sent][] = [
      ["POST", "/uploads", { json: { name: "a.txt", bytes: 5 } }],
      ["PUT", `/${file.id}/thumb`, { body: PNG }],
      ["PATCH", `/${file.id}`, { json: { deleted: true } }],
      ["PUT", `/${file.id}/shares`, { json: { member: "max", role: "editor" } }],
      ["DELETE", "/uploads/abc", {}],
    ];
    for (const origin of [null, "https://elsewhere.example", "https://slice.example.evil.test"])
      for (const [method, address, sent] of changes) {
        const refused = await call(ana, method, address, { ...sent, origin });
        expect([refused.status, await told(refused)], `${method} ${address} ${origin}`).toEqual([
          403,
          { error: "This request must come from the Slice app." },
        ]);
      }
    expect(await records.openUploads("ana")).toBe(0);
    expect(await records.file(file.id)).toMatchObject({ deletedAt: null, thumb: null });
    expect(await records.shares(file.id)).toEqual([]);
    expect((await call(ana, "GET", `/${file.id}`)).status).toBe(200);
  });

  it("counts each change against the person's pace, and no reading", async () => {
    const counted: string[] = [];
    let allowed = true;
    const paced: FilesDeps = {
      ...deps,
      allow: async (subject) => {
        counted.push(subject);
        return allowed;
      },
    };
    const started = await call(
      ana,
      "POST",
      "/uploads",
      { json: { name: "a.txt", bytes: 5 } },
      paced,
    );
    expect(started.status).toBe(201);
    await call(ana, "GET", "", {}, paced);
    expect(counted).toEqual(["ana-sub"]);
    allowed = false;
    const refused = await call(
      ana,
      "POST",
      "/uploads",
      { json: { name: "b.txt", bytes: 5 } },
      paced,
    );
    expect([refused.status, await told(refused)]).toEqual([
      429,
      { error: "Too many changes at once. Wait a minute, then try again." },
    ]);
    expect((await call(ana, "GET", "", {}, paced)).status).toBe(200);
    expect(counted).toEqual(["ana-sub", "ana-sub"]);
    expect(await records.openUploads("ana")).toBe(1);
  });

  it("stops reading a piece that goes on past 8 MB without saying how long it is", async () => {
    const { upload: id } = await told<{ upload: string }>(
      call(ana, "POST", "/uploads", { json: { name: "clip.mp4", bytes: 9 * 1024 ** 2 } }),
    );
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1024 ** 2;
        controller.enqueue(new Uint8Array(1024 ** 2));
      },
    });
    const refused = await call(ana, "PUT", `/uploads/${id}/1`, { body: endless });
    expect([refused.status, await told(refused)]).toEqual([
      413,
      { error: "A piece of an upload can be up to 8 MB." },
    ]);
    expect(sent).toBeLessThanOrEqual(11 * 1024 ** 2);
    expect((await records.upload(id))?.pieces).toEqual([]);
    const declared = await call(ana, "PUT", `/uploads/${id}/1`, {
      body: content(10),
      headers: { "content-length": String(FILE_LIMITS.pieceBytes + 1) },
    });
    expect(declared.status).toBe(413);
  });

  it("never lets a file's name add a header, or serves a page as a page", async () => {
    // A record with such a name cannot be made through Files; this one stands for one that was.
    await bytes.put("files/odd/one", content(10).buffer);
    await records.create({
      id: "odd",
      owner: "ana",
      name: 'a"b\r\nSet-Cookie: x.html',
      kind: "other",
      version: 1,
      bytes: 10,
      store: "files/odd/one",
      thumb: null,
      madeBy: null,
      createdAt: "2026-12-07T12:00:00.000Z",
      changedAt: "2026-12-07T12:00:00.000Z",
      changedBy: "ana",
      deletedAt: null,
    });
    const sent = await call(ana, "GET", "/odd/content");
    expect(sent.status).toBe(200);
    expect(sent.headers.get("set-cookie")).toBeNull();
    expect(sent.headers.getSetCookie()).toEqual([]);
    expect(Object.fromEntries(sent.headers)).toMatchObject({
      "content-type": "application/octet-stream",
      "content-disposition": expect.stringMatching(
        /^attachment; filename="a_b__Set-Cookie_ x.html"; /,
      ),
      "content-security-policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
      "x-content-type-options": "nosniff",
    });
    for (const name of ["report.html", "logo.svg.html", "a/b.txt", "x".repeat(201)]) {
      const started = await call(ana, "POST", "/uploads", { json: { name, bytes: 5 } });
      if (started.status === 400) continue;
      const { upload: id } = await told<{ upload: string }>(started);
      await call(ana, "PUT", `/uploads/${id}/1`, { body: content(5) });
      const { file } = await told<FileTold>(call(ana, "POST", `/uploads/${id}/done`, { json: {} }));
      const page = await call(ana, "GET", `/${file.id}/content`);
      expect([page.headers.get("content-type"), page.headers.get("content-disposition")]).toEqual([
        "application/octet-stream",
        expect.stringMatching(/^attachment; /),
      ]);
    }
  });
});

describe("when Files cannot answer", () => {
  it("says it is switched off, not what the database said, while its tables are missing", async () => {
    const bare = await database();
    try {
      const unready: FilesDeps = {
        load: deps.load,
        files: new Files({ records: new FileRecords(bare.db), bytes }),
      };
      for (const [method, address, sent] of [
        ["GET", "", {}],
        ["GET", "/abc/content", {}],
        ["POST", "/uploads", { json: { name: "a.txt", bytes: 5 } }],
      ] as [string, string, Sent][]) {
        const refused = await call(ana, method, address, sent, unready);
        const text = await refused.text();
        expect([refused.status, JSON.parse(text)], `${method} ${address}`).toEqual([
          503,
          SWITCHED_OFF,
        ]);
        expect(text).not.toContain("no such table");
      }
      expect(bytes.keys()).toEqual([]);
    } finally {
      await bare.runtime.dispose();
    }
  });

  it("says only that it could not be reached when something else fails, and notes what did", async () => {
    const failing: FilesDeps = {
      ...deps,
      load: async () => {
        throw new Error("D1_ERROR: the database at 10.0.0.7 is unreachable");
      },
    };
    const refused = await call(ana, "GET", "", {}, failing);
    expect([refused.status, await told(refused)]).toEqual([
      500,
      { error: "Files could not be reached. Please try again." },
    ]);
    expect(JSON.parse(String(logged.mock.calls[0][0]))).toMatchObject({
      event: "files_request_failed",
      error: "Error",
    });
  });
});

describe("Open with, from Slice OS's own page", () => {
  // A made-up app that opens csv files, live, shared with Ana and agreed to by a Slice admin.
  const APP = "sheets-example";
  const sheets: MemberApp = {
    id: APP,
    name: "Sheets example",
    description: "Opens tables.",
    powers: [],
    createdBy: "lee",
    createdAt: "2026-12-01T09:00:00.000Z",
    live: 1,
    latest: 1,
    publicApproved: false,
    publicRequestedBy: null,
    deletedAt: null,
    database: null,
    preview: null,
    opens: ["csv"],
    filesAllowed: { opens: ["csv"], by: "ada", at: "2026-12-02T09:00:00.000Z" },
  };
  const withApp = (): State => ({
    ...base,
    members: [ana, max, lee, ada],
    memberApps: [sheets],
    apps: [
      {
        id: APP,
        visibility: "private",
        managers: ["lee"],
        people: [{ memberId: "ana", powers: [] }],
      },
    ],
  });
  let on: FilesDeps;
  beforeEach(() => {
    state = withApp();
    on = {
      ...deps,
      opens: new FileOpens({ files: deps.files!, records: new OpenRecords(fixture.db) }),
    };
    vi.spyOn(console, "info").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.mocked(console.info).mockRestore();
  });

  it("tells the list which endings this person has an app for", async () => {
    await make(ana, "budget.csv");
    expect((await told<{ openWith: string[] }>(call(ana, "GET", "", {}, on))).openWith).toEqual([
      "csv",
    ]);
    // Max cannot open the app, so no menu of his offers it.
    expect((await told<{ openWith: string[] }>(call(max, "GET", "", {}, on))).openWith).toEqual([]);
    // An admin looking at another member's files is handed nothing of theirs.
    expect(
      (await told<{ openWith: string[] }>(call(ada, "GET", "?member=ana", {}, on))).openWith,
    ).toEqual([]);
    expect((await told<{ openWith: string[] }>(call(ada, "GET", "", {}, on))).openWith).toEqual([
      "csv",
    ]);
  });

  it("lists the apps for a file, hands it to one, and takes it away again", async () => {
    const budget = await make(ana, "budget.csv");
    const apps = `/${budget.id}/apps`;
    expect(await told(call(ana, "GET", apps, {}, on))).toEqual({
      apps: [{ id: APP, name: "Sheets example", until: null, canOpen: true }],
    });
    const handed = await call(ana, "PUT", `${apps}/${APP}`, {}, on);
    expect([handed.status, await told(handed)]).toEqual([
      200,
      { open: `/build/${APP}?file=${budget.id}` },
    ]);
    expect(handed.headers.get("cache-control")).toBe("private, no-store");
    // The list of files says which of them an app has, so their menus offer the way to take it
    // back; never for another member's files.
    expect((await told<{ held: string[] }>(call(ana, "GET", "", {}, on))).held).toEqual([
      budget.id,
    ]);
    expect((await told<{ held: string[] }>(call(ada, "GET", "?member=ana", {}, on))).held).toEqual(
      [],
    );
    const listed = await told<{ apps: { until: string | null }[] }>(call(ana, "GET", apps, {}, on));
    expect(listed.apps[0].until).toMatch(/^20\d\d-/);
    const taken = await call(ana, "DELETE", `${apps}/${APP}`, {}, on);
    expect(taken.status).toBe(204);
    expect(await told(call(ana, "GET", apps, {}, on))).toEqual({
      apps: [{ id: APP, name: "Sheets example", until: null, canOpen: true }],
    });
  });

  it("refuses in Files' own words: no file, no app, the wrong kind", async () => {
    const budget = await make(ana, "budget.csv");
    const notes = await make(ana, "notes.txt");
    const refused = async (me: Member, method: string, address: string) => {
      const answer = await call(me, method, address, {}, on);
      return [answer.status, ((await answer.json()) as { error: string }).error];
    };
    expect(await refused(max, "GET", `/${budget.id}/apps`)).toEqual([
      404,
      "There is no file here.",
    ]);
    expect(await refused(ana, "PUT", `/${budget.id}/apps/nowhere`)).toEqual([
      404,
      "There is no app here.",
    ]);
    expect(await refused(ana, "PUT", `/${notes.id}/apps/${APP}`)).toEqual([
      400,
      "Sheets example does not open this kind of file.",
    ]);
    expect(await refused(ana, "POST", `/${budget.id}/apps/${APP}`)).toEqual([
      405,
      "Method not allowed.",
    ]);
    expect(await refused(ana, "GET", `/${budget.id}/apps/${APP}/more`)).toEqual([
      404,
      "There is nothing at this address.",
    ]);
  });

  it("refuses to hand over or take away from anywhere but Slice OS's own page", async () => {
    const budget = await make(ana, "budget.csv");
    for (const method of ["PUT", "DELETE"]) {
      const refused = await call(
        ana,
        method,
        `/${budget.id}/apps/${APP}`,
        { origin: "https://sheets-example.slice.example" },
        on,
      );
      expect([refused.status, await told(refused)], method).toEqual([
        403,
        { error: "This request must come from the Slice app." },
      ]);
    }
    expect(await told(call(ana, "GET", `/${budget.id}/apps`, {}, on))).toEqual({
      apps: [{ id: APP, name: "Sheets example", until: null, canOpen: true }],
    });
  });

  it("has none of it while Open with is switched off", async () => {
    const budget = await make(ana, "budget.csv");
    // `deps` has Files and no Open with, as while its switch is off.
    for (const [method, address] of [
      ["GET", `/${budget.id}/apps`],
      ["PUT", `/${budget.id}/apps/${APP}`],
      ["DELETE", `/${budget.id}/apps/${APP}`],
    ]) {
      const refused = await call(ana, method, address);
      expect([refused.status, await told(refused)], `${method} ${address}`).toEqual([
        404,
        { error: "There is nothing at this address." },
      ]);
    }
    expect((await told<{ openWith: string[] }>(call(ana, "GET", ""))).openWith).toEqual([]);
    expect((await told<{ held: string[] }>(call(ana, "GET", ""))).held).toEqual([]);
  });

  it("says Files is switched off, and still lists files, while its own tables are missing", async () => {
    const half = await database();
    try {
      await migrate(half.db);
      await half.db.batch([
        half.db.prepare("DROP TABLE file_opens"),
        half.db.prepare("DROP TABLE file_app_uploads"),
      ]);
      const files = new Files({ records: new FileRecords(half.db), bytes });
      const unready: FilesDeps = {
        load: deps.load,
        files,
        opens: new FileOpens({ files, records: new OpenRecords(half.db) }),
      };
      const started = await told<{ upload: string }>(
        call(ana, "POST", "/uploads", { json: { name: "budget.csv", bytes: 4 } }, unready),
      );
      await call(ana, "PUT", `/uploads/${started.upload}/1`, { body: content(4) }, unready);
      const { file } = await told<FileTold>(
        call(ana, "POST", `/uploads/${started.upload}/done`, {}, unready),
      );
      // The list asks no table of Open with, so it still answers, and still offers the app.
      const listed = await call(ana, "GET", "", {}, unready);
      expect(listed.status).toBe(200);
      const answer = await told<{ openWith: string[]; held: string[]; files: unknown[] }>(listed);
      expect(answer.openWith).toEqual(["csv"]);
      // Which files an app has cannot be asked without the tables: the list says none, and
      // still lists the files.
      expect(answer.held).toEqual([]);
      expect(answer.files).toHaveLength(1);
      for (const [method, address] of [
        ["GET", `/${file.id}/apps`],
        ["PUT", `/${file.id}/apps/${APP}`],
      ]) {
        const refused = await call(ana, method, address, {}, unready);
        const text = await refused.text();
        expect([refused.status, JSON.parse(text)], `${method} ${address}`).toEqual([
          503,
          SWITCHED_OFF,
        ]);
        expect(text).not.toContain("no such table");
      }
    } finally {
      await half.runtime.dispose();
    }
  }, 30_000);
});
