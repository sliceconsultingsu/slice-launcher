import { starter } from "../app-shape/starter";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { database, migrate, reset } from "../../tests/database";
import { memoryFiles } from "../../tests/member-apps/memory-files";
import { applyCommand, enroll } from "../membership/domain";
import { Repository } from "../membership/repository";
import { semesterOf } from "../membership/semester";
import { createSession, endSession } from "../membership/session";
import { APP_COOKIE, issuePass, redeemPass, STATE_COOKIE } from "./app-sessions";
import { APP_POLICY, asFile, createFrontDoor } from "./front-door";
import { memoryBytes } from "../files/bytes";
import { appFilesRequest } from "../files/for-apps";
import { OpenRecords } from "../files/open-records";
import { FileOpens } from "../files/opens";
import { FileRecords } from "../files/records";
import { Files } from "../files/service";
import { answerHistory } from "../history/history";
import { historyForServer } from "../history/for-apps";
import { memoryPhotos } from "../membership/photo";
import { photoFile } from "../membership/photo-api";
import { MemberApps } from "./service";

let fixture: Awaited<ReturnType<typeof database>>;
beforeAll(async () => {
  fixture = await database();
  await migrate(fixture.db);
}, 30_000);
beforeEach(async () => {
  await reset(fixture.db);
  await fixture.db.prepare("DELETE FROM sessions").run();
});
afterAll(async () => {
  await fixture?.runtime.dispose();
});

const launcher = "https://slice.example";
const who = (name: string) => ({
  subject: `${name}-sub`,
  email: `${name}@example.test`,
  emailManaged: true,
});
const page = "<!doctype html><title>Notes</title><script src='js/app.js'></script>";
const publishNotes = (extra: Record<string, unknown> = {}) => ({
  name: "Notes",
  description: "Shared notes.",
  guide: "# Notes",
  powers: [{ id: "edit", label: "Edit notes" }],
  files: [
    { path: "index.html", text: page },
    { path: "js/app.js", text: "console.log('notes')" },
    { path: "docs/index.html", text: "<p>docs</p>" },
    { path: "img/dot.png", base64: "iVBORw0KGgo=" },
  ],
  ...extra,
});

/**
 * Ana runs the live app "notes"; Max is on it with the power to edit; Sam is an active member
 * who is not on it; "ledger" is Sam's own live app.
 */
async function setup() {
  const repository = new Repository(fixture.db);
  const files = memoryFiles();
  const apps = new MemberApps({ repository, files, origin: launcher });
  const save = async (subject: string, command: unknown) => {
    const state = await repository.load();
    await repository.commit(
      state,
      applyCommand(state, subject, command, {
        id: crypto.randomUUID(),
        now: "2026-11-19T10:00:00Z",
      }),
    );
  };
  for (const name of ["owner", "ana", "max", "sam"]) {
    const state = await repository.load();
    const joined = enroll(state, who(name), { id: `${name}-member`, now: "2026-11-19T09:00:00Z" });
    if (joined.audit) await repository.commit(state, { ...joined, audit: joined.audit });
    if (name !== "owner")
      await save("owner-sub", {
        type: "member.update",
        id: `${name}-member`,
        status: "active",
        levelId: "member",
        allow: [],
        deny: [],
        owner: false,
      });
    await save(`${name}-sub`, {
      type: "profile.update",
      name: name[0].toUpperCase() + name.slice(1),
      title: "",
    });
  }
  await apps.create(who("ana"), { id: "notes", name: "Notes", description: "Shared notes." });
  await apps.publish(who("ana"), "notes", publishNotes());
  await save("ana-sub", {
    type: "app.update",
    id: "notes",
    visibility: "private",
    managers: ["ana-member"],
    people: [{ memberId: "max-member", powers: ["edit"] }],
  });
  await apps.create(who("sam"), { id: "ledger", name: "Ledger", description: "A ledger." });
  await apps.publish(
    who("sam"),
    "ledger",
    publishNotes({ name: "Ledger", powers: [], files: [{ path: "index.html", text: "ledger" }] }),
  );
  const door = createFrontDoor({
    db: fixture.db,
    loadState: () => repository.load(),
    version: (appId, version) => repository.version(appId, version),
    files,
    origin: launcher,
    history: (ask, reader) => answerHistory(fixture.db, ask, reader),
  });
  /** A browser signed in to the launcher as this person, then carried to one app. */
  const enter = async (name: string, appId = "notes") => {
    const session = await createSession(fixture.db, who(name), "test browser");
    const atLauncher = new Request(`${launcher}/`, { headers: { Cookie: session.split(";")[0] } });
    const pass = await issuePass(fixture.db, atLauncher, appId, STATE);
    const setCookie = await redeemPass(
      fixture.db,
      appId,
      pass ?? "",
      new Request(`https://${appId}.slice.example/`, { headers: { Cookie: stateCookie } }),
    );
    return { cookie: setCookie!.split(";")[0], atLauncher };
  };
  return { repository, files, apps, save, door, enter };
}
/** The state a browser holds after the app's address started its sign-in. */
const STATE = "s".repeat(43);
const stateCookie = `${STATE_COOKIE}=${STATE}`;
type Sent = { cookie?: string; method?: string; headers?: Record<string, string>; body?: string };
const request = (appId: string, path: string, sent: Sent = {}) =>
  new Request(`https://${appId}.slice.example${path}`, {
    method: sent.method ?? "GET",
    headers: {
      ...(sent.cookie ? { Cookie: sent.cookie } : {}),
      // What a browser sends when someone opens a page.
      ...(sent.method && sent.method !== "GET"
        ? {}
        : { Accept: "text/html", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" }),
      ...sent.headers,
    },
    body: sent.body,
  });
const where = (response: Response) => response.headers.get("Location") ?? "";

describe("serving a member app to someone who may open it", () => {
  it("serves the first screen, folders and files with their types", async () => {
    const { door, enter } = await setup();
    const { cookie } = await enter("max");
    const home = await door(request("notes", "/", { cookie }), "notes");
    expect(home.status).toBe(200);
    expect(home.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(await home.text()).toBe(page);
    expect(await (await door(request("notes", "/index.html", { cookie }), "notes")).text()).toBe(
      page,
    );
    expect(await (await door(request("notes", "/docs/", { cookie }), "notes")).text()).toBe(
      "<p>docs</p>",
    );
    const script = await door(request("notes", "/js/app.js", { cookie }), "notes");
    expect(script.headers.get("Content-Type")).toBe("text/javascript; charset=utf-8");
    const image = await door(request("notes", "/img/dot.png", { cookie }), "notes");
    expect(image.headers.get("Content-Type")).toBe("image/png");
    expect([...new Uint8Array(await image.arrayBuffer())].slice(0, 4)).toEqual([
      0x89, 0x50, 0x4e, 0x47,
    ]);
  });

  it("sets the browser rules on every file it serves", async () => {
    const { door, enter } = await setup();
    const { cookie } = await enter("max");
    for (const path of ["/", "/js/app.js", "/img/dot.png"]) {
      const response = await door(request("notes", path, { cookie }), "notes");
      const policy = response.headers.get("Content-Security-Policy") ?? "";
      for (const rule of [
        "default-src 'self'",
        "connect-src 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "base-uri 'none'",
        "object-src 'none'",
      ])
        expect(policy).toContain(rule);
      expect(policy).not.toMatch(/https?:|\*/);
      expect(response.headers.get("Cache-Control")).toBe("private, no-cache");
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(response.headers.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
      expect(response.headers.get("X-Frame-Options")).toBe("DENY");
      expect(response.headers.get("Set-Cookie")).toBeNull();
    }
  });

  it("answers HEAD without a body and refuses other methods on files", async () => {
    const { door, enter } = await setup();
    const { cookie } = await enter("max");
    const head = await door(request("notes", "/", { cookie, method: "HEAD" }), "notes");
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    const posted = await door(
      request("notes", "/index.html", {
        cookie,
        method: "POST",
        headers: { Origin: "https://notes.slice.example" },
        body: "x",
      }),
      "notes",
    );
    expect(posted.status).toBe(405);
  });

  it("tells the app's page who is using it, without their email", async () => {
    const { door, enter } = await setup();
    const max = await door(
      request("notes", "/__slice/me", { cookie: (await enter("max")).cookie }),
      "notes",
    );
    expect(max.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await max.json()).toEqual({
      id: "max-member",
      name: "Max",
      manager: false,
      preview: false,
      app: { id: "notes", name: "Notes" },
      slice: "https://slice.example",
      powers: ["edit"],
    });
    const ana = await door(
      request("notes", "/__slice/me", { cookie: (await enter("ana")).cookie }),
      "notes",
    );
    expect(await ana.json()).toEqual({
      id: "ana-member",
      name: "Ana",
      manager: true,
      preview: false,
      app: { id: "notes", name: "Notes" },
      slice: "https://slice.example",
      powers: ["edit"],
    });
  });

  it("tells the app's page the positions and teams the person is already shown, by name only", async () => {
    const { door, enter, save } = await setup();
    await save("owner-sub", {
      type: "position.assign",
      memberId: "ana-member",
      position: "board",
      office: "VP of Finance",
      semesters: ["Fall 2026"],
    });
    await save("owner-sub", {
      type: "position.assign",
      memberId: "max-member",
      position: "consultant",
      office: "",
      semesters: ["Fall 2026"],
    });
    await save("owner-sub", {
      type: "project.save",
      client: "Example Client",
      semester: "Fall 2026",
      team: [
        { memberId: "sam-member", role: "pm" },
        { memberId: "max-member", role: "consultant" },
      ],
    });
    const ask = async (name: string) =>
      door(
        request("notes", "/__slice/organization", { cookie: (await enter(name)).cookie }),
        "notes",
      );

    const answer = await ask("max");
    expect(answer.status).toBe(200);
    expect(answer.headers.get("Cache-Control")).toBe("private, no-store");
    const told = (await answer.json()) as Record<string, unknown>;
    expect(told.semester).toMatch(/^(Spring|Summer|Fall) \d{4}$/);
    expect(told.positionNames).toMatchObject({
      board: "Executive Board",
      "junior-pm": "Junior Project Manager",
    });
    expect(told.roleNames).toMatchObject({ pm: "Project manager", consultant: "Consultant" });
    // Exactly these fields: no email, phone or picture goes to an app.
    expect(told.positions).toEqual([
      {
        memberId: "ana-member",
        name: "Ana",
        semester: "Fall 2026",
        position: "board",
        office: "VP of Finance",
      },
      {
        memberId: "max-member",
        name: "Max",
        semester: "Fall 2026",
        position: "consultant",
        office: "",
      },
    ]);
    expect(told.projects).toEqual([
      {
        id: expect.any(String),
        client: "Example Client",
        semester: "Fall 2026",
        team: [
          { memberId: "sam-member", name: "Sam", role: "pm" },
          { memberId: "max-member", name: "Max", role: "consultant" },
        ],
      },
    ]);
    expect(JSON.stringify(told)).not.toContain("example.test");

    // Someone who is not shown the member directory is told their own position and teams only.
    await save("owner-sub", {
      type: "member.update",
      id: "max-member",
      status: "active",
      levelId: "member",
      allow: [],
      deny: ["members.read"],
      owner: false,
    });
    const own = (await (await ask("max")).json()) as { positions: unknown[]; projects: unknown[] };
    expect(own.positions).toEqual([
      {
        memberId: "max-member",
        name: "Max",
        semester: "Fall 2026",
        position: "consultant",
        office: "",
      },
    ]);
    expect(own.projects).toHaveLength(1);

    // The app's code is its owners' and editors'. When one of them is not shown the directory,
    // nobody's visit tells the app more than that visitor's own positions and teams.
    const access = (id: string, deny: string[]) =>
      save("owner-sub", {
        type: "member.update",
        id,
        status: "active",
        levelId: "member",
        allow: [],
        deny,
        owner: false,
      });
    await access("max-member", []);
    await access("ana-member", ["members.read"]);
    const through = (await (await ask("max")).json()) as {
      positions: { memberId: string }[];
    };
    expect(through.positions.map((held) => held.memberId)).toEqual(["max-member"]);
    await access("ana-member", []);
    const again = (await (await ask("max")).json()) as { positions: unknown[] };
    expect(again.positions).toHaveLength(2);
    // An owner who is suspended counts the same way until they are taken off the app.
    await save("owner-sub", {
      type: "member.update",
      id: "ana-member",
      status: "suspended",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    });
    const suspended = (await (await ask("max")).json()) as { positions: { memberId: string }[] };
    expect(suspended.positions.map((held) => held.memberId)).toEqual(["max-member"]);
    await access("ana-member", []);

    // It is read only.
    const posted = await door(
      request("notes", "/__slice/organization", {
        cookie: (await enter("ana")).cookie,
        method: "POST",
        headers: { Origin: "https://notes.slice.example" },
      }),
      "notes",
    );
    expect(posted.status).toBe(405);
  });

  it("tells the app's page one person's profile as a member is shown it, never a phone or an email", async () => {
    const { door, enter, save } = await setup();
    await save("max-sub", {
      type: "profile.update",
      name: "Max",
      title: "Analyst",
      details: {
        phone: "+1 (315) 555-0100",
        university: "Syracuse University",
        school: "Whitman",
        major: "Finance",
        year: "Junior",
        joinedSemester: "Fall 2025",
        graduationSemester: "Spring 2027",
        skills: ["Excel", "SQL"],
        about: "I like models.",
        linkedin: "linkedin.com/in/max-example",
        experience: [
          {
            title: "Intern",
            employer: "Example Co",
            kind: "Internship",
            startMonth: "2026-06",
            endMonth: "2026-08",
            city: "Syracuse",
            summary: "Built a model.",
            fromAi: true,
          },
        ],
      },
    });
    const ask = async (name: string, id: string, sent = {}) =>
      door(
        request("notes", `/__slice/people/${id}`, { cookie: (await enter(name)).cookie, ...sent }),
        "notes",
      );

    // Ana, who runs the app, and Max, who uses it, are both shown the member directory.
    const answer = await ask("ana", "max-member");
    expect(answer.status).toBe(200);
    expect(answer.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await answer.json()).toEqual({
      id: "max-member",
      name: "Max",
      role: "Analyst",
      // Pictures stay with apps a Slice admin has said are told people's details.
      picture: null,
      details: {
        university: "Syracuse University",
        school: "Whitman",
        major: "Finance",
        year: "Junior",
        joinedSemester: "Fall 2025",
        graduationSemester: "Spring 2027",
        skills: ["Excel", "SQL"],
        about: "I like models.",
        linkedin: "https://www.linkedin.com/in/max-example",
        experience: [
          {
            title: "Intern",
            employer: "Example Co",
            kind: "Internship",
            startMonth: "2026-06",
            endMonth: "2026-08",
            city: "Syracuse",
            summary: "Built a model.",
          },
        ],
      },
    });
    // Not even the person themself, or a Slice admin, is told a phone number or an email here:
    // the page's code is not theirs.
    for (const who of ["max", "owner"]) {
      const told = await (await ask(who, "max-member")).text();
      expect(told).not.toMatch(/555|example\.test|fromAi/);
      expect(told).toContain("I like models.");
    }
    // Someone who has said nothing has a name and no details. The position Slice assigned is
    // their role.
    await save("owner-sub", {
      type: "position.assign",
      memberId: "sam-member",
      position: "board",
      office: "VP of Finance",
      semesters: [semesterOf(new Date())],
    });
    expect(await (await ask("max", "sam-member")).json()).toEqual({
      id: "sam-member",
      name: "Sam",
      role: "VP of Finance, Executive Board",
      picture: null,
      details: null,
    });

    // Nobody by that ID, no ID at all, and someone suspended are all answered alike.
    const none = await ask("ana", "nobody");
    expect(none.status).toBe(404);
    expect(await none.json()).toEqual({ error: "This profile is not available." });
    expect((await ask("ana", "")).status).toBe(404);
    const access = (id: string, deny: string[], status = "active") =>
      save("owner-sub", {
        type: "member.update",
        id,
        status,
        levelId: "member",
        allow: [],
        deny,
        owner: false,
      });
    await access("sam-member", [], "suspended");
    expect((await ask("ana", "sam-member")).status).toBe(404);
    await access("sam-member", []);

    // Someone who is not shown the member directory is told about nobody through an app, and
    // when someone who runs the app is not shown it, nobody's visit tells the app anything.
    await access("max-member", ["members.read"]);
    expect((await ask("max", "ana-member")).status).toBe(404);
    expect((await ask("max", "max-member")).status).toBe(404);
    await access("max-member", []);
    await access("ana-member", ["members.read"]);
    expect((await ask("max", "max-member")).status).toBe(404);
    await access("ana-member", []);
    expect((await ask("max", "max-member")).status).toBe(200);

    // It is read only, and never loaded into a frame.
    const posted = await ask("ana", "max-member", {
      method: "POST",
      headers: { Origin: "https://notes.slice.example" },
    });
    expect(posted.status).toBe(405);
  });

  it("tells the app's page Slice's history, when the person and everyone who runs the app see the directory", async () => {
    const { door, enter, save, repository, files } = await setup();
    const ask = async (name: string, path = "", sent = {}) =>
      door(
        request("notes", `/__slice/history${path}`, {
          cookie: (await enter(name)).cookie,
          ...sent,
        }),
        "notes",
      );
    // Nothing has been loaded: it says so.
    const none = await ask("max");
    expect(none.status).toBe(200);
    expect(none.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await none.json()).toMatchObject({ loaded: null, people: 0 });
    expect((await ask("max", "/alumni")).status).toBe(404);

    await fixture.db
      .prepare("INSERT INTO history_loads(loaded_at, source, row_count) VALUES (?, ?, 0)")
      .bind("2026-12-01T12:00:00Z", "made-up files")
      .run();
    try {
      expect(await (await ask("max", "/notes")).json()).toEqual({ notes: [] });
      expect(await (await ask("max", "/people?q=ana")).json()).toEqual({
        page: 1,
        more: false,
        people: [],
      });
      // An app is never told what only a Slice admin is, whoever is using it.
      const admins = await ask("owner", "/tables");
      expect([admins.status, await admins.json()]).toEqual([
        403,
        { error: "Only a Slice admin can read the roster's own tables." },
      ]);
      expect((await ask("max", "/nowhere")).status).toBe(404);
      // It is read only.
      const posted = await ask("ana", "", {
        method: "POST",
        headers: { Origin: "https://notes.slice.example" },
      });
      expect(posted.status).toBe(405);

      // Someone who is not shown the member directory is told nothing, and neither is anyone
      // while one of the people who run the app is not shown it.
      const access = (id: string, deny: string[]) =>
        save("owner-sub", {
          type: "member.update",
          id,
          status: "active",
          levelId: "member",
          allow: [],
          deny,
          owner: false,
        });
      await access("max-member", ["members.read"]);
      const refused = await ask("max");
      expect([refused.status, await refused.json()]).toEqual([
        403,
        { error: "This app cannot be told Slice's history for you." },
      ]);
      await access("max-member", []);
      await access("ana-member", ["members.read"]);
      expect((await ask("max")).status).toBe(403);
      await access("ana-member", []);
      expect((await ask("max")).status).toBe(200);

      // Where Slice OS has no history to give, no app is told any.
      const without = createFrontDoor({
        db: fixture.db,
        loadState: () => repository.load(),
        version: (appId, version) => repository.version(appId, version),
        files,
        origin: launcher,
      });
      const cookie = (await enter("max")).cookie;
      expect(
        (await without(request("notes", "/__slice/history", { cookie }), "notes")).status,
      ).toBe(403);
    } finally {
      await fixture.db.prepare("DELETE FROM history_loads").run();
    }
  });

  it("serves the version that is live, and an earlier one when that is put back", async () => {
    const { door, enter, apps, save } = await setup();
    const { cookie } = await enter("max");
    await apps.publish(
      who("ana"),
      "notes",
      publishNotes({ files: [{ path: "index.html", text: "second" }] }),
    );
    expect(await (await door(request("notes", "/", { cookie }), "notes")).text()).toBe("second");
    // A file only the first version had is gone.
    expect((await door(request("notes", "/js/app.js", { cookie }), "notes")).status).toBe(404);
    await save("ana-sub", { type: "memberapp.live", id: "notes", version: 1 });
    expect(await (await door(request("notes", "/", { cookie }), "notes")).text()).toBe(page);
  });

  it.each([
    "/missing.html",
    "/js/",
    "/js",
    "/../ledger/index.html",
    "/..%2findex.html",
    "/js/..%2f..%2findex.html",
    "/.env",
    "/index.html%00.png",
    "/%E0%A4%A",
    "//index.html",
    "/api",
  ])("answers 404 for %s", async (path) => {
    const { door, enter } = await setup();
    const { cookie } = await enter("max");
    expect((await door(request("notes", path, { cookie }), "notes")).status).toBe(404);
  });

  it("stays inside the app when a path tries to climb out of it", async () => {
    const { door, enter } = await setup();
    const { cookie } = await enter("max");
    // Browsers and the Worker runtime resolve these before the request is read: they are the
    // app's own first screen, never another app's file.
    for (const path of ["/%2e%2e/index.html", "/../../index.html", "/js/../index.html"]) {
      const response = await door(request("notes", path, { cookie }), "notes");
      expect(await response.text()).toBe(page);
    }
  });

  it("serves only files the live version's record lists, whatever the store holds", async () => {
    const { door, enter, files, repository } = await setup();
    const { cookie } = await enter("max");
    const record = await repository.version("notes", 1);
    await files.put("notes", record!.store, [
      { path: "planted.html", type: "text/html", body: new TextEncoder().encode("planted") },
    ]);
    expect((await door(request("notes", "/planted.html", { cookie }), "notes")).status).toBe(404);
  });

  it("has no server code to answer addresses under /api/", async () => {
    const { door, enter } = await setup();
    const { cookie } = await enter("max");
    const response = await door(request("notes", "/api/items", { cookie }), "notes");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "This app has no server code." });
  });
});

describe("keeping everyone else out", () => {
  it("sends a browser with no session to the launcher for a pass, keeping where it was going", async () => {
    const { door } = await setup();
    const response = await door(request("notes", "/docs/?tab=2"), "notes");
    expect(response.status).toBe(302);
    // It also starts the sign-in: a state only this browser holds, which the pass must match.
    const started = response.headers.get("Set-Cookie") ?? "";
    expect(started).toMatch(
      /^__Host-slice_app_state=[\w-]{43}; Max-Age=600; HttpOnly; Secure; SameSite=Lax; Path=\/$/,
    );
    const state = started.split(";")[0].split("=")[1];
    expect(where(response)).toBe(
      `${launcher}/api/app-pass?app=notes&next=${encodeURIComponent("/docs/?tab=2")}&state=${state}`,
    );
    const again = await door(request("notes", "/docs/?tab=2"), "notes");
    expect(again.headers.get("Set-Cookie")).not.toBe(started);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("answers 401, not a redirect, to anything that is not a page being opened", async () => {
    const { door } = await setup();
    const script = await door(
      request("notes", "/js/app.js", {
        headers: { "Sec-Fetch-Mode": "no-cors", "Sec-Fetch-Dest": "script", Accept: "*/*" },
      }),
      "notes",
    );
    expect(script.status).toBe(401);
    const me = await door(
      request("notes", "/__slice/me", {
        headers: { "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty", Accept: "*/*" },
      }),
      "notes",
    );
    expect(me.status).toBe(401);
    expect(await me.json()).toEqual({ error: "Sign in to Slice." });
  });

  it("does not say whether an app exists to a browser that is not signed in", async () => {
    const { door } = await setup();
    const real = await door(request("notes", "/"), "notes");
    const none = await door(request("nowhere", "/"), "nowhere");
    expect(none.status).toBe(real.status);
    expect(where(none)).toContain(`${launcher}/api/app-pass?app=nowhere&next=%2F&state=`);
  });

  it("refuses a session from another app", async () => {
    const { door, enter } = await setup();
    const { cookie } = await enter("sam", "ledger");
    expect((await door(request("ledger", "/", { cookie }), "ledger")).status).toBe(200);
    const response = await door(request("notes", "/", { cookie }), "notes");
    expect(response.status).toBe(302);
    expect(where(response)).toContain("/api/app-pass?app=notes");
  });

  it("sends someone signed in but not on the app to its page in the launcher", async () => {
    const { door, enter, save } = await setup();
    // Max holds a session at notes, then is taken off the app.
    const { cookie } = await enter("max");
    await save("ana-sub", {
      type: "app.update",
      id: "notes",
      visibility: "private",
      managers: ["ana-member"],
      people: [],
    });
    const opened = await door(request("notes", "/", { cookie }), "notes");
    expect(opened.status).toBe(302);
    expect(where(opened)).toBe(`${launcher}/about/notes`);
    const fetched = await door(
      request("notes", "/__slice/me", {
        cookie,
        headers: { "Sec-Fetch-Mode": "cors", Accept: "*/*" },
      }),
      "notes",
    );
    expect(fetched.status).toBe(403);
    expect(await fetched.text()).not.toContain("Max");
  });

  it("stops serving a suspended member on their next request", async () => {
    const { door, enter, save, repository } = await setup();
    const { cookie } = await enter("max");
    expect((await door(request("notes", "/", { cookie }), "notes")).status).toBe(200);
    // Suspension through the launcher also ends their sessions; here only the status changes,
    // to show the check does not depend on that.
    const state = await repository.load();
    const next = structuredClone(state);
    next.members.find((m) => m.id === "max-member")!.status = "suspended";
    next.revision += 1;
    await fixture.db
      .prepare("UPDATE members SET document = ? WHERE id = 'max-member'")
      .bind(JSON.stringify(next.members.find((m) => m.id === "max-member")))
      .run();
    const response = await door(request("notes", "/", { cookie }), "notes");
    expect(response.status).toBe(302);
    expect(where(response)).toBe(`${launcher}/account`);
    void save;
  });

  it("stops serving when the person signs out of the launcher", async () => {
    const { door, enter } = await setup();
    const { cookie, atLauncher } = await enter("max");
    await endSession(atLauncher, fixture.db);
    expect((await door(request("notes", "/", { cookie }), "notes")).status).toBe(302);
  });

  it("serves nobody while the app is offline or after it is deleted", async () => {
    const { door, enter, save } = await setup();
    const { cookie } = await enter("ana");
    await save("ana-sub", { type: "memberapp.live", id: "notes", version: null });
    const offline = await door(request("notes", "/", { cookie }), "notes");
    expect(offline.status).toBe(302);
    expect(where(offline)).toBe(`${launcher}/about/notes`);
    await save("ana-sub", { type: "memberapp.delete", id: "notes" });
    expect((await door(request("notes", "/", { cookie }), "notes")).status).toBe(404);
  });
});

describe("a preview", () => {
  const next = "<!doctype html><title>Notes, next</title>";
  /** Version 2 of "notes" is a preview; version 1 is live. */
  async function previewing() {
    const context = await setup();
    await context.apps.publish(
      who("ana"),
      "notes",
      publishNotes({ files: [{ path: "index.html", text: next }] }),
      { preview: true },
    );
    return context;
  }
  const text = async (response: Response) => response.text();

  it("is served to the people who run the app, and the live version to everyone else", async () => {
    const { door, enter } = await previewing();
    const ana = await enter("ana");
    const max = await enter("max");
    const owner = await enter("owner");
    expect(await text(await door(request("notes", "/", { cookie: ana.cookie }), "notes"))).toBe(
      next,
    );
    expect(await text(await door(request("notes", "/", { cookie: owner.cookie }), "notes"))).toBe(
      next,
    );
    expect(await text(await door(request("notes", "/", { cookie: max.cookie }), "notes"))).toBe(
      page,
    );
    // A file only the live version has is not in the preview, and the other way round.
    expect(
      (await door(request("notes", "/js/app.js", { cookie: ana.cookie }), "notes")).status,
    ).toBe(404);
    expect(
      (await door(request("notes", "/js/app.js", { cookie: max.cookie }), "notes")).status,
    ).toBe(200);
  });

  it("tells the app's page whether it is being shown as a preview", async () => {
    const { door, enter } = await previewing();
    const me = async (name: string) =>
      (await (
        await door(request("notes", "/__slice/me", { cookie: (await enter(name)).cookie }), "notes")
      ).json()) as { preview: boolean };
    expect((await me("ana")).preview).toBe(true);
    expect((await me("max")).preview).toBe(false);
  });

  it("stops being shown to someone the moment they no longer run the app", async () => {
    const { door, enter, save } = await previewing();
    const { cookie } = await enter("ana");
    expect(await text(await door(request("notes", "/", { cookie }), "notes"))).toBe(next);
    // The owner takes Ana off the managers and leaves her on the app.
    await save("owner-sub", {
      type: "app.update",
      id: "notes",
      visibility: "private",
      managers: [],
      people: [
        { memberId: "ana-member", powers: [] },
        { memberId: "max-member", powers: [] },
      ],
    });
    expect(await text(await door(request("notes", "/", { cookie }), "notes"))).toBe(page);
  });

  it("is served to an editor, who is told they hold every power, until they stop being one", async () => {
    const { door, enter, save } = await previewing();
    const share = (role: "editor" | "viewer") =>
      save("ana-sub", {
        type: "app.update",
        id: "notes",
        visibility: "private",
        managers: ["ana-member"],
        editors: role === "editor" ? ["sam-member"] : [],
        people: [
          { memberId: "max-member", powers: ["edit"] },
          ...(role === "viewer" ? [{ memberId: "sam-member", powers: [] }] : []),
        ],
      });
    await share("editor");
    const { cookie } = await enter("sam");
    const inFrame = {
      "Sec-Fetch-Site": "same-site",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Dest": "iframe",
    };
    const me = async () =>
      (await door(request("notes", "/__slice/me", { cookie }), "notes")).json();
    expect(await text(await door(request("notes", "/", { cookie }), "notes"))).toBe(next);
    expect(await me()).toMatchObject({ manager: true, preview: true, powers: ["edit"] });
    // The app's page on Slice OS shows it in a frame.
    const framed = await door(request("notes", "/", { cookie, headers: inFrame }), "notes");
    expect(framed.status).toBe(200);
    expect(await framed.text()).toBe(next);
    // Made a viewer, the same browser gets what is live and no powers, in the frame too.
    await share("viewer");
    expect(await text(await door(request("notes", "/", { cookie }), "notes"))).toBe(page);
    expect(await me()).toMatchObject({ manager: false, preview: false, powers: [] });
    const asViewer = await door(request("notes", "/", { cookie, headers: inFrame }), "notes");
    expect(asViewer.status).toBe(200);
    expect(await asViewer.text()).toBe(page);
  });

  it("of an app that has never been live opens for the people who run it and nobody else", async () => {
    const { door, enter, apps, save } = await setup();
    await apps.create(who("ana"), { id: "draft", name: "Draft", description: "Not ready." });
    await apps.publish(
      who("ana"),
      "draft",
      publishNotes({ name: "Draft", powers: [], files: [{ path: "index.html", text: next }] }),
      { preview: true },
    );
    await save("ana-sub", {
      type: "app.update",
      id: "draft",
      visibility: "private",
      managers: ["ana-member"],
      people: [{ memberId: "max-member", powers: [] }],
    });
    const ana = await enter("ana", "draft").catch(() => null);
    expect(ana).not.toBeNull();
    expect(await text(await door(request("draft", "/", { cookie: ana!.cookie }), "draft"))).toBe(
      next,
    );
    // Max is on the app, but there is nothing live for him.
    const session = await createSession(fixture.db, who("max"), "test browser");
    const atLauncher = new Request(`${launcher}/`, { headers: { Cookie: session.split(";")[0] } });
    const pass = await issuePass(fixture.db, atLauncher, "draft", STATE);
    const maxCookie = (await redeemPass(
      fixture.db,
      "draft",
      pass!,
      new Request("https://draft.slice.example/", { headers: { Cookie: stateCookie } }),
    ))!.split(";")[0];
    const refused = await door(request("draft", "/", { cookie: maxCookie }), "draft");
    expect(refused.status).toBe(302);
    expect(where(refused)).toBe(`${launcher}/about/draft`);
  });

  it("is gone for everyone once it is discarded", async () => {
    const { door, enter, save } = await previewing();
    const { cookie } = await enter("ana");
    await save("ana-sub", { type: "memberapp.preview", id: "notes", version: null });
    expect(await text(await door(request("notes", "/", { cookie }), "notes"))).toBe(page);
  });
});

describe("requests from other sites and other apps", () => {
  it.each([
    [
      "a script on another app",
      { "Sec-Fetch-Site": "same-site", "Sec-Fetch-Mode": "no-cors", "Sec-Fetch-Dest": "script" },
    ],
    [
      "a fetch from another app",
      { "Sec-Fetch-Site": "same-site", "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty" },
    ],
    [
      "an image on another site",
      { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "no-cors", "Sec-Fetch-Dest": "image" },
    ],
  ])("refuses %s, even with the person's session", async (_what, headers) => {
    const { door, enter } = await setup();
    const { cookie } = await enter("max");
    for (const path of ["/", "/js/app.js", "/__slice/me"]) {
      const response = await door(request("notes", path, { cookie, headers }), "notes");
      expect(response.status).toBe(403);
      expect(await response.text()).not.toContain("Max");
    }
  });

  it("lets a link from the launcher or another site open the app", async () => {
    const { door, enter } = await setup();
    const { cookie } = await enter("max");
    for (const site of ["same-site", "cross-site", "none", "same-origin"]) {
      const response = await door(
        request("notes", "/", { cookie, headers: { "Sec-Fetch-Site": site } }),
        "notes",
      );
      expect(response.status).toBe(200);
    }
  });

  it.each([
    ["no Origin", {}],
    ["another app's Origin", { Origin: "https://ledger.slice.example" }],
    ["the launcher's Origin", { Origin: "https://slice.example" }],
    ["a null Origin", { Origin: "null" }],
  ])("refuses a change sent with %s", async (_what, headers) => {
    const { door, enter } = await setup();
    const { cookie } = await enter("max");
    const response = await door(
      request("notes", "/api/items", { cookie, method: "POST", headers, body: "{}" }),
      "notes",
    );
    expect(response.status).toBe(403);
  });
});

describe("arriving with a pass", () => {
  /** A pass for this person, issued against the state this test's browser holds. */
  async function pass(name: string, appId = "notes") {
    const session = await createSession(fixture.db, who(name), "test browser");
    const atLauncher = new Request(`${launcher}/`, { headers: { Cookie: session.split(";")[0] } });
    return (await issuePass(fixture.db, atLauncher, appId, STATE))!;
  }
  const appCookie = (response: Response) =>
    response.headers.getSetCookie().find((item) => item.startsWith(`${APP_COOKIE}=`));

  it("signs the browser in at the app and sends it on to where it was going", async () => {
    const context = await setup();
    const token = await pass("max");
    const response = await context.door(
      request(
        "notes",
        `/__slice/session?pass=${token}&next=${encodeURIComponent("/docs/?tab=2")}`,
        {
          cookie: stateCookie,
        },
      ),
      "notes",
    );
    expect(response.status).toBe(303);
    expect(where(response)).toBe("/docs/?tab=2");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    const cookie = appCookie(response)!;
    expect(cookie).toMatch(
      new RegExp(
        `^${APP_COOKIE}=[\\w-]{43}; Max-Age=86400; HttpOnly; Secure; SameSite=Lax; Path=/$`,
      ),
    );
    // The state has done its job and is cleared.
    expect(response.headers.getSetCookie()).toContain(
      `${STATE_COOKIE}=; Max-Age=0; HttpOnly; Secure; SameSite=Lax; Path=/`,
    );
    const opened = await context.door(
      request("notes", "/docs/", { cookie: cookie.split(";")[0] }),
      "notes",
    );
    expect(opened.status).toBe(200);
  });

  it("does not sign a browser in with a pass someone else obtained and sent it", async () => {
    const context = await setup();
    // Max, who may open the app, gets a pass and lures another person's browser to the link.
    const lure = `/__slice/session?pass=${await pass("max")}&next=%2F`;
    for (const cookie of [undefined, `${STATE_COOKIE}=${"v".repeat(43)}`]) {
      const response = await context.door(request("notes", lure, { cookie }), "notes");
      expect(response.status).toBe(302);
      expect(where(response)).toBe(`${launcher}/about/notes`);
      expect(appCookie(response)).toBeUndefined();
    }
  });

  it("carries on to where it was going if this browser is already signed in at the app", async () => {
    const context = await setup();
    const { cookie } = await context.enter("max");
    // A second tab's pass arrives after the first tab finished: its state is gone.
    const late = `/__slice/session?pass=${await pass("max")}&next=%2Fdocs%2F`;
    const response = await context.door(request("notes", late, { cookie }), "notes");
    expect(response.status).toBe(303);
    expect(where(response)).toBe("/docs/");
    expect(appCookie(response)).toBeUndefined();
  });

  it("sends a browser with a used, made-up or wrong-app pass to the app's page, with no cookie", async () => {
    const context = await setup();
    const token = await pass("max");
    await context.door(
      request("notes", `/__slice/session?pass=${token}`, { cookie: stateCookie }),
      "notes",
    );
    const forLedger = await pass("sam", "ledger");
    for (const value of [token, "x".repeat(43), "", forLedger]) {
      const response = await context.door(
        request("notes", `/__slice/session?pass=${value}`, { cookie: stateCookie }),
        "notes",
      );
      expect(response.status).toBe(302);
      expect(where(response)).toBe(`${launcher}/about/notes`);
      expect(appCookie(response)).toBeUndefined();
    }
  });

  it.each([
    "//evil.example/x",
    "https://evil.example/",
    "/\\evil.example",
    "/__slice/session?pass=x",
  ])("lands on the first screen when asked to continue to %s", async (next) => {
    const context = await setup();
    const token = await pass("max");
    const response = await context.door(
      request("notes", `/__slice/session?pass=${token}&next=${encodeURIComponent(next)}`, {
        cookie: stateCookie,
      }),
      "notes",
    );
    expect(where(response)).toBe("/");
  });

  it("does not accept a pass sent as anything but a page being opened", async () => {
    const context = await setup();
    const token = await pass("max");
    const posted = await context.door(
      request("notes", `/__slice/session?pass=${token}`, {
        cookie: stateCookie,
        method: "POST",
        headers: { Origin: "https://notes.slice.example" },
        body: "",
      }),
      "notes",
    );
    expect(posted.status).toBe(405);
    expect(appCookie(posted)).toBeUndefined();
  });
});

describe("an app's server code", () => {
  const code = "export default { fetch() { return new Response('hi') } }";
  /**
   * The same people and apps, with a third version of "notes" that has server code. The Worker is
   * a stand-in: it records what the launcher sent it and answers as `reply` says.
   */
  async function withServer(
    reply: () => Response | Promise<Response> = () => Response.json({ ok: true }),
  ) {
    const context = await setup();
    const publisher = new MemberApps({
      repository: context.repository,
      files: context.files,
      origin: launcher,
      cloud: { ensureDatabase: async () => "db-notes", uploadServer: async () => {} },
    });
    await publisher.publish(
      who("ana"),
      "notes",
      publishNotes({
        files: [
          { path: "index.html", text: page },
          { path: "worker.js", text: code },
        ],
      }),
    );
    const script = (await context.repository.version("notes", 2))!.server!.script;
    const seen: { script: string; request: Request; body: string }[] = [];
    const door = (server = true) =>
      createFrontDoor({
        db: fixture.db,
        loadState: () => context.repository.load(),
        version: (appId, version) => context.repository.version(appId, version),
        files: context.files,
        origin: launcher,
        ...(server
          ? {
              server: (name: string) =>
                name === script
                  ? {
                      fetch: async (request: Request) => {
                        seen.push({ script: name, request, body: await request.clone().text() });
                        return reply();
                      },
                    }
                  : null,
            }
          : {}),
      });
    return { ...context, door: door(), doorWithoutServer: door(false), seen, script };
  }
  const called = {
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Dest": "empty",
    Accept: "application/json",
  };

  it("gets requests under /api/ with who is asking, as the launcher knows them", async () => {
    const { door, enter, seen, script } = await withServer();
    const { cookie } = await enter("max");
    const response = await door(
      request("notes", "/api/items?tab=2", {
        cookie,
        headers: {
          ...called,
          Authorization: "Bearer from-the-browser",
          "x-slice-member-id": "owner-member",
          "X-SLICE-MANAGER": "true",
          "X-Slice-Anything": "made up",
          "X-Requested-With": "the app's own page",
        },
      }),
      "notes",
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(seen).toHaveLength(1);
    const sent = seen[0].request;
    expect(seen[0].script).toBe(script);
    expect(sent.url).toBe("https://notes.slice.example/api/items?tab=2");
    expect(sent.method).toBe("GET");
    expect(sent.headers.get("X-Slice-Member-Id")).toBe("max-member");
    expect(sent.headers.get("X-Slice-Member-Name")).toBe("Max");
    expect(sent.headers.get("X-Slice-Manager")).toBe("false");
    expect(sent.headers.get("X-Slice-Powers")).toBe("edit");
    expect(sent.headers.get("X-Slice-Anything")).toBeNull();
    expect(sent.headers.get("Cookie")).toBeNull();
    expect(sent.headers.get("Authorization")).toBeNull();
    expect(sent.headers.get("X-Requested-With")).toBe("the app's own page");
  });

  it("tells the code when the person runs the app, and encodes a name that is not plain text", async () => {
    const { door, enter, seen, save } = await withServer();
    await save("ana-sub", { type: "profile.update", name: "Ana Núñez, PhD", title: "" });
    const { cookie } = await enter("ana");
    await door(request("notes", "/api/items", { cookie, headers: called }), "notes");
    const sent = seen[0].request;
    expect(sent.headers.get("X-Slice-Manager")).toBe("true");
    expect(decodeURIComponent(sent.headers.get("X-Slice-Member-Name")!)).toBe("Ana Núñez, PhD");
    expect(sent.headers.get("X-Slice-Member-Name")).toMatch(/^[\x20-\x7e]+$/);
  });

  it("passes on a change from the app's own page, with its body", async () => {
    const { door, enter, seen } = await withServer(() => new Response(null, { status: 201 }));
    const { cookie } = await enter("max");
    const response = await door(
      request("notes", "/api/items", {
        cookie,
        method: "POST",
        headers: { Origin: "https://notes.slice.example", "Content-Type": "application/json" },
        body: '{"title":"Buy milk"}',
      }),
      "notes",
    );
    expect(response.status).toBe(201);
    expect(seen[0].request.method).toBe("POST");
    expect(seen[0].request.headers.get("Content-Type")).toBe("application/json");
    expect(seen[0].body).toBe('{"title":"Buy milk"}');
  });

  it("never passes a page's request to the address the app's tools are answered at", async () => {
    // A tool call comes only from the launcher, for a person it has checked for that tool. A
    // page reaching the same address would get round the owner's OK and the tool's power.
    const { door, enter, seen } = await withServer();
    const { cookie } = await enter("max");
    for (const path of ["/__slice/tools/find_entry", "/__slice/tools/", "/__slice/tools"]) {
      const read = await door(request("notes", path, { cookie, headers: called }), "notes");
      expect(read.status).toBe(404);
      const change = await door(
        request("notes", path, {
          cookie,
          method: "POST",
          headers: { Origin: "https://notes.slice.example", "Content-Type": "application/json" },
          body: "{}",
        }),
        "notes",
      );
      expect(change.status).toBe(404);
    }
    expect(seen).toEqual([]);
  });

  it("cleans the answer: no cookie can be set, and the browser rules still apply", async () => {
    const { door, enter } = await withServer(
      () =>
        new Response("<p>hi</p>", {
          status: 200,
          headers: [
            ["Content-Type", "text/html"],
            ["Set-Cookie", "__Host-slice_app=stolen; Path=/; Secure"],
            ["Set-Cookie", "other=1; Domain=slice.example"],
            ["Content-Security-Policy", "default-src *"],
            ["X-From-The-App", "kept"],
          ],
        }),
    );
    const { cookie } = await enter("max");
    const response = await door(
      request("notes", "/api/page", { cookie, headers: called }),
      "notes",
    );
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(response.headers.get("Content-Security-Policy")).toContain("connect-src 'self'");
    expect(response.headers.get("Content-Security-Policy")).not.toContain("*");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("X-From-The-App")).toBe("kept");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.text()).toBe("<p>hi</p>");
  });

  it("does not let the code set a cookie by answering with a redirect", async () => {
    const { door, enter } = await withServer(
      () =>
        new Response(null, {
          status: 302,
          headers: [
            ["Location", "/"],
            ["Set-Cookie", "__Host-slice_app=stolen; Path=/; Secure"],
          ],
        }),
    );
    const { cookie } = await enter("max");
    const response = await door(request("notes", "/api/go", { cookie, headers: called }), "notes");
    expect(response.status).toBe(302);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("never reaches the code for someone who may not open the app", async () => {
    const { door, enter, seen, save } = await withServer();
    const stranger = await enter("sam", "ledger");
    await door(
      request("notes", "/api/items", { cookie: stranger.cookie, headers: called }),
      "notes",
    );
    await door(request("notes", "/api/items", { headers: called }), "notes");
    const { cookie } = await enter("max");
    // Another app's page calling it, a change without the app's own Origin, and an offline app.
    await door(
      request("notes", "/api/items", {
        cookie,
        headers: { ...called, "Sec-Fetch-Site": "same-site" },
      }),
      "notes",
    );
    await door(
      request("notes", "/api/items", {
        cookie,
        method: "POST",
        headers: { Origin: "https://ledger.slice.example" },
        body: "{}",
      }),
      "notes",
    );
    await save("ana-sub", { type: "memberapp.live", id: "notes", version: null });
    await door(request("notes", "/api/items", { cookie, headers: called }), "notes");
    expect(seen).toEqual([]);
  });

  it("answers that there is no server code when the live version has none", async () => {
    const { door, enter, seen, save } = await withServer();
    const { cookie } = await enter("max");
    await save("ana-sub", { type: "memberapp.live", id: "notes", version: 1 });
    const response = await door(
      request("notes", "/api/items", { cookie, headers: called }),
      "notes",
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "This app has no server code." });
    expect(seen).toEqual([]);
  });

  it("says so when the code fails, without passing on what went wrong", async () => {
    const { door, enter } = await withServer(() => {
      throw new Error("D1_ERROR: no such table: secrets");
    });
    const { cookie } = await enter("max");
    const response = await door(
      request("notes", "/api/items", { cookie, headers: called }),
      "notes",
    );
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "This app's server code failed." });
  });

  it("says so while server code is switched off", async () => {
    const { doorWithoutServer, enter } = await withServer();
    const { cookie } = await enter("max");
    const response = await doorWithoutServer(
      request("notes", "/api/items", { cookie, headers: called }),
      "notes",
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "This app's server code is switched off." });
  });

  it("refuses a request body over 1 MB before the code sees it", async () => {
    const { door, enter, seen } = await withServer();
    const { cookie } = await enter("max");
    const response = await door(
      request("notes", "/api/items", {
        cookie,
        method: "POST",
        headers: { Origin: "https://notes.slice.example" },
        body: "x".repeat(1024 * 1024 + 1),
      }),
      "notes",
    );
    expect(response.status).toBe(413);
    expect(seen).toEqual([]);
  });

  it("stops reading a body that does not say how long it is once it passes 1 MB", async () => {
    const { door, enter, seen } = await withServer();
    const { cookie } = await enter("max");
    let sent = 0;
    const chunk = new Uint8Array(64 * 1024);
    // An endless body: the launcher must give up, not wait for the end.
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += chunk.byteLength;
        controller.enqueue(chunk);
      },
    });
    const response = await door(
      new Request("https://notes.slice.example/api/items", {
        method: "POST",
        headers: { Cookie: cookie, Origin: "https://notes.slice.example" },
        body: endless,
        duplex: "half",
      } as RequestInit),
      "notes",
    );
    expect(response.status).toBe(413);
    expect(seen).toEqual([]);
    expect(sent).toBeLessThan(4 * 1024 * 1024);
  });

  it("never serves the code itself as a file", async () => {
    const { door, enter } = await withServer();
    const { cookie } = await enter("max");
    for (const path of ["/worker.js", "/__server/worker.js", "/%5F%5Fserver/worker.js"])
      expect((await door(request("notes", path, { cookie }), "notes")).status).toBe(404);
  });
});

describe("shown in a frame on the launcher's Build page", () => {
  // What a browser sends when a page of this site loads the app into a frame.
  const inFrame = {
    "Sec-Fetch-Site": "same-site",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Dest": "iframe",
  };

  it("serves the people who run the app, framed by the launcher's address and nothing else", async () => {
    const { door, enter } = await setup();
    const { cookie } = await enter("ana");
    const response = await door(request("notes", "/", { cookie, headers: inFrame }), "notes");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(page);
    const policy = response.headers.get("Content-Security-Policy") ?? "";
    expect(policy).toContain("frame-ancestors https://slice.example");
    expect(policy).not.toContain("'none'; frame-ancestors");
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("connect-src 'self'");
    // The older header can only forbid every frame, so this one answer goes without it.
    expect(response.headers.has("X-Frame-Options")).toBe(false);
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("keeps the rule against every frame on anything that is not a framed page", async () => {
    const { door, enter } = await setup();
    const { cookie } = await enter("ana");
    const others: Record<string, string>[] = [
      {},
      { "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty" },
    ];
    for (const headers of others) {
      const response = await door(request("notes", "/", { cookie, headers }), "notes");
      expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
      expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    }
  });

  it("serves everyone the app is shared with the same way, and nobody it is not shared with", async () => {
    const { door, enter } = await setup();
    // Max is on the app without running it: the same page, framed only by the launcher.
    const max = await enter("max");
    const shown = await door(
      request("notes", "/", { cookie: max.cookie, headers: inFrame }),
      "notes",
    );
    expect(shown.status).toBe(200);
    expect(await shown.text()).toBe(page);
    expect(shown.headers.get("Content-Security-Policy")).toContain(
      "frame-ancestors https://slice.example",
    );
    // Sam is not on it, and learns nothing of it in a frame either.
    const sam = await enter("sam", "ledger");
    const refused = await door(
      request("notes", "/", { cookie: sam.cookie, headers: inFrame }),
      "notes",
    );
    expect(refused.status).not.toBe(200);
    expect(await refused.text()).not.toContain("Notes");
  });

  it("never loads what it answers for a page's own code into a frame", async () => {
    const { door, enter } = await setup();
    for (const name of ["ana", "max"]) {
      const { cookie } = await enter(name);
      const response = await door(
        request("notes", "/__slice/me", { cookie, headers: inFrame }),
        "notes",
      );
      expect(response.status).toBe(403);
      expect(await response.text()).not.toContain(name === "ana" ? "Ana" : "Max");
    }
  });

  it("lets only the launcher's own page show the frame, whoever built the page that asks", async () => {
    // Another app's page can ask for this one in a frame, and the request looks the same as the
    // launcher's. The answer names the launcher as the one page allowed to show it, so the
    // browser shows nothing there; the other page can never read what came back.
    const { door, enter } = await setup();
    const { cookie } = await enter("max");
    for (const path of ["/", "/js/app.js"]) {
      const response = await door(request("notes", path, { cookie, headers: inFrame }), "notes");
      const policy = response.headers.get("Content-Security-Policy") ?? "";
      expect(policy).toContain("frame-ancestors https://slice.example");
      expect(policy).not.toContain("frame-ancestors https://slice.example ");
    }
  });

  it("refuses a frame on another site, whoever is signed in", async () => {
    const { door, enter } = await setup();
    const { cookie } = await enter("ana");
    const response = await door(
      request("notes", "/", { cookie, headers: { ...inFrame, "Sec-Fetch-Site": "cross-site" } }),
      "notes",
    );
    expect(response.status).toBe(403);
    expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
  });

  it("signs a browser in inside the frame, through the launcher, like any other", async () => {
    const { door, enter } = await setup();
    const started = await door(request("notes", "/", { headers: inFrame }), "notes");
    expect(started.status).toBe(302);
    expect(where(started)).toContain(`${launcher}/api/app-pass?app=notes&next=%2F&state=`);
    expect(started.headers.get("Set-Cookie")).toContain(`${STATE_COOKIE}=`);
    const { atLauncher } = await enter("ana");
    const pass = await issuePass(fixture.db, atLauncher, "notes", STATE);
    const arrived = await door(
      request("notes", `/__slice/session?pass=${pass}&next=%2F`, {
        cookie: stateCookie,
        headers: inFrame,
      }),
      "notes",
    );
    expect(arrived.status).toBe(303);
    expect(where(arrived)).toBe("/");
    expect(arrived.headers.get("Set-Cookie")).toContain(`${APP_COOKIE}=`);
  });
});

describe("a skill's ID", () => {
  it("is answered as an app that does not exist", async () => {
    const { door, enter, save } = await setup();
    await save("ana-sub", {
      type: "memberapp.create",
      id: "slides",
      name: "Slides",
      description: "A skill.",
      kind: "skill",
    });
    await save("ana-sub", {
      type: "memberapp.publish",
      id: "slides",
      name: "Slides",
      description: "A skill.",
      powers: [],
    });
    const at = async (id: string) =>
      door(request(id, "/__slice/me", { cookie: (await enter("ana", id)).cookie }), id);
    const skill = await at("slides");
    const nothing = await at("nothing-here");
    expect(skill.status).toBe(404);
    expect(await skill.text()).toBe(await nothing.text());
  });
});

describe("counting a person's use of an app", () => {
  /** The same door, with somewhere to count: what was counted is in `opens` and `seen`. */
  async function counting() {
    const made = await setup();
    const opens: string[] = [];
    const seen: string[] = [];
    const door = createFrontDoor({
      db: fixture.db,
      loadState: () => made.repository.load(),
      version: (appId, version) => made.repository.version(appId, version),
      files: made.files,
      origin: launcher,
      usage: {
        open: async (memberId, appId) => void opens.push(`${memberId} ${appId}`),
        seen: async (memberId, appId) => void seen.push(`${memberId} ${appId}`),
      },
    });
    return { ...made, door, opens, seen };
  }
  const tag = '\n<script src="/__slice/seen.js" defer></script>\n';
  const own = { Origin: "https://notes.slice.example", "Sec-Fetch-Site": "same-origin" };

  it("counts a page the person opened, and adds the script that counts their time", async () => {
    const { door, enter, opens } = await counting();
    const { cookie } = await enter("max");
    const first = await door(request("notes", "/", { cookie }), "notes");
    const body = await first.text();
    expect(body).toBe(page + tag);
    expect(first.headers.get("Content-Length")).toBe(String(new TextEncoder().encode(body).length));
    expect(
      (await (await door(request("notes", "/docs/", { cookie }), "notes")).text()).endsWith(tag),
    ).toBe(true);
    expect(opens).toEqual(["max-member notes", "max-member notes"]);
  });

  it("leaves everything that is not an opened page as it was published, and counts none of it", async () => {
    const { door, enter, opens } = await counting();
    const { cookie } = await enter("ana");
    // A script, and a page fetched by the app's own code.
    expect(await (await door(request("notes", "/js/app.js", { cookie }), "notes")).text()).toBe(
      "console.log('notes')",
    );
    const fetched = { ...own, "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty", Accept: "*/*" };
    expect(
      await (await door(request("notes", "/", { cookie, headers: fetched }), "notes")).text(),
    ).toBe(page);
    expect(opens).toEqual([]);
  });

  it("counts a page shown under the app's bar on Slice OS, which is how apps are opened", async () => {
    const { door, enter, opens } = await counting();
    const { cookie } = await enter("max");
    const inFrame = { "Sec-Fetch-Dest": "iframe", "Sec-Fetch-Site": "same-site" };
    const shown = await door(request("notes", "/", { cookie, headers: inFrame }), "notes");
    expect(await shown.text()).toBe(page + tag);
    expect(opens).toEqual(["max-member notes"]);
  });

  it("serves the script from the launcher's part of the address, to someone who may open the app", async () => {
    const { door, enter } = await counting();
    const { cookie } = await enter("max");
    const fetched = { ...own, "Sec-Fetch-Mode": "no-cors", "Sec-Fetch-Dest": "script" };
    const script = await door(
      request("notes", "/__slice/seen.js", { cookie, headers: fetched }),
      "notes",
    );
    expect(script.status).toBe(200);
    expect(script.headers.get("Content-Type")).toContain("text/javascript");
    expect(await script.text()).toContain('fetch("/__slice/seen"');
    // Nobody who is not signed in is told it exists.
    expect(
      (await door(request("notes", "/__slice/seen.js", { headers: fetched }), "notes")).status,
    ).toBe(401);
  });

  it("counts a page's word that it is in use, only from the app's own page and its own people", async () => {
    const { door, enter, seen } = await counting();
    const { cookie } = await enter("max");
    const said = await door(
      request("notes", "/__slice/seen", { cookie, method: "POST", headers: own }),
      "notes",
    );
    expect(said.status).toBe(204);
    expect(seen).toEqual(["max-member notes"]);
    // Not by reading it, not from another app's page, and not without being signed in.
    expect((await door(request("notes", "/__slice/seen", { cookie }), "notes")).status).toBe(405);
    const elsewhere = { Origin: "https://ledger.slice.example", "Sec-Fetch-Site": "same-site" };
    expect(
      (
        await door(
          request("notes", "/__slice/seen", { cookie, method: "POST", headers: elsewhere }),
          "notes",
        )
      ).status,
    ).toBe(403);
    expect(
      (await door(request("notes", "/__slice/seen", { method: "POST", headers: own }), "notes"))
        .status,
    ).toBe(401);
    // Someone signed in at their own app cannot report use of this one.
    const sam = await enter("sam", "ledger");
    expect(
      (
        await door(
          request("notes", "/__slice/seen", { cookie: sam.cookie, method: "POST", headers: own }),
          "notes",
        )
      ).status,
    ).not.toBe(204);
    expect(seen).toEqual(["max-member notes"]);
  });
});

describe("counting what happens inside an app", () => {
  /** Ana's "notes" in the shape, counting one thing of its own, with somewhere to count. */
  async function counting() {
    const made = await setup();
    await made.apps.publish(who("ana"), "notes", {
      files: starter("Notes", "Shared notes.").map((file) =>
        file.path === "app.json"
          ? {
              path: file.path,
              text: JSON.stringify({
                ...JSON.parse(file.text!),
                events: [{ name: "note_saved", label: "Notes saved" }],
              }),
            }
          : file,
      ),
    });
    const counted: string[] = [];
    const door = createFrontDoor({
      db: fixture.db,
      loadState: () => made.repository.load(),
      version: (appId, version) => made.repository.version(appId, version),
      files: made.files,
      origin: launcher,
      usage: {
        open: async () => {},
        seen: async () => {},
        count: async (memberId, appId, kind, name) =>
          void counted.push(`${memberId} ${appId} ${kind} ${name}`),
      },
    });
    return { ...made, door, counted };
  }
  const own = { Origin: "https://notes.slice.example", "Sec-Fetch-Site": "same-origin" };
  const said = (cookie: string | undefined, what: string, headers: Record<string, string> = own) =>
    request("notes", `/__slice/count?${what}`, { cookie, method: "POST", headers });

  it("counts a screen the app has and a name its app.json lists, for the person signed in", async () => {
    const { door, enter, counted } = await counting();
    const { cookie } = await enter("ana");
    for (const what of ["screen=home", "screen=about", "event=note_saved"])
      expect((await door(said(cookie, what), "notes")).status, what).toBe(204);
    expect(counted).toEqual([
      "ana-member notes screen home",
      "ana-member notes screen about",
      "ana-member notes event note_saved",
    ]);
  });

  it("refuses a screen the app does not have and a name it does not list, and keeps nothing", async () => {
    const { door, enter, counted } = await counting();
    const { cookie } = await enter("ana");
    const unlisted = await door(said(cookie, "event=note_deleted"), "notes");
    expect(unlisted.status).toBe(400);
    expect(((await unlisted.json()) as { error: string }).error).toBe(
      'This app counts nothing named "note_deleted". List it in app.json under "events", as { "name", "label" }.',
    );
    // A screen is not a count, a count is not a screen, and a file is not a screen.
    for (const what of ["screen=nowhere", "screen=note_saved", "event=home", "screen=app.css", ""])
      expect((await door(said(cookie, what), "notes")).status, what).toBe(400);
    expect(counted).toEqual([]);
  });

  it("is told only by the app's own page, with POST, by someone who may open the app", async () => {
    const { door, enter, counted } = await counting();
    const { cookie } = await enter("ana");
    expect(
      (await door(request("notes", "/__slice/count?screen=home", { cookie }), "notes")).status,
    ).toBe(405);
    const elsewhere = { Origin: "https://ledger.slice.example", "Sec-Fetch-Site": "same-site" };
    expect((await door(said(cookie, "screen=home", elsewhere), "notes")).status).toBe(403);
    expect((await door(said(undefined, "screen=home"), "notes")).status).toBe(401);
    expect(counted).toEqual([]);
  });

  it("counts no screens for an app from before the shape, which has none", async () => {
    const made = await setup();
    const counted: string[] = [];
    const door = createFrontDoor({
      db: fixture.db,
      loadState: () => made.repository.load(),
      version: (appId, version) => made.repository.version(appId, version),
      files: made.files,
      origin: launcher,
      usage: {
        open: async () => {},
        seen: async () => {},
        count: async (...told) => void counted.push(told.join(" ")),
      },
    });
    const { cookie } = await made.enter("max");
    for (const what of ["screen=home", "screen=docs", "event=note_saved"])
      expect((await door(said(cookie, what), "notes")).status, what).toBe(400);
    expect(counted).toEqual([]);
  });
});

describe("an app in the shape, at its own address", () => {
  const kitFiles: Record<string, string> = {
    "react.js": "export const React = 1;",
    "kit.js": "export const kit = 1;",
    "kit.css": "body { margin: 0; }",
    "dm-sans-latin-wght-normal.woff2": "font",
  };
  /** Ana's "notes" published again in the shape, with the kit there to be served. */
  async function shaped() {
    const made = await setup();
    await made.apps.publish(who("ana"), "notes", {
      files: [
        ...starter("Notes", "Shared notes."),
        { path: "media/dot.png", base64: "iVBORw0KGgo=" },
      ],
    });
    const asked: string[] = [];
    const door = createFrontDoor({
      db: fixture.db,
      loadState: () => made.repository.load(),
      version: (appId, version) => made.repository.version(appId, version),
      files: made.files,
      origin: launcher,
      kit: async (name) => {
        asked.push(name);
        return name in kitFiles
          ? {
              body: new TextEncoder().encode(kitFiles[name]).buffer as ArrayBuffer,
              type: "text/x-test",
            }
          : null;
      },
    });
    return { ...made, door, asked };
  }
  const own = { Origin: "https://notes.slice.example", "Sec-Fetch-Site": "same-origin" };
  const loaded = { ...own, "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "script", Accept: "*/*" };

  it("answers the page at the first screen and at every screen's own address", async () => {
    const { door, enter } = await shaped();
    const { cookie } = await enter("max");
    const first = await door(request("notes", "/", { cookie }), "notes");
    const page = await first.text();
    expect(first.status).toBe(200);
    expect(page).toContain('<script type="module" src="/app.entry.js"></script>');
    expect(page).toContain("/__slice/kit/1/react.js");
    for (const address of ["/about", "/about/"]) {
      const screen = await door(request("notes", address, { cookie }), "notes");
      expect(screen.status).toBe(200);
      expect(screen.headers.get("Content-Type")).toContain("text/html");
      expect(await screen.text()).toBe(page);
    }
    // The browser rules are the ones every app has.
    expect(first.headers.get("Content-Security-Policy")).toBe(APP_POLICY);
  });

  it("answers 404 where there is no screen, and still serves files as files", async () => {
    const { door, enter } = await shaped();
    const { cookie } = await enter("max");
    for (const address of ["/nope", "/about/more", "/screens", "/home"])
      expect((await door(request("notes", address, { cookie }), "notes")).status, address).toBe(
        address === "/home" ? 200 : 404,
      );
    const picture = await door(
      request("notes", "/media/dot.png", { cookie, headers: loaded }),
      "notes",
    );
    expect(picture.headers.get("Content-Type")).toBe("image/png");
    // A built screen is served as JavaScript at its own path, to the page that imports it.
    const screen = await door(
      request("notes", "/screens/about.tsx", { cookie, headers: loaded }),
      "notes",
    );
    expect(screen.headers.get("Content-Type")).toContain("text/javascript");
    expect(await screen.text()).toContain("react/jsx-runtime");
    // In the frame under the app's bar, where apps are opened, a screen's address is a page too.
    const inFrame = { "Sec-Fetch-Dest": "iframe", "Sec-Fetch-Site": "same-site" };
    const framed = await door(request("notes", "/about", { cookie, headers: inFrame }), "notes");
    expect(framed.status).toBe(200);
    expect(await framed.text()).toContain('src="/app.entry.js"');
    expect(
      (await door(request("notes", "/nope", { cookie, headers: inFrame }), "notes")).status,
    ).toBe(404);
    // A screen's address is a page only when it is opened, not when something loads it.
    expect(
      (await door(request("notes", "/about", { cookie, headers: loaded }), "notes")).status,
    ).toBe(404);
  });

  it("never serves what the member wrote, only what was built from it", async () => {
    const { door, enter } = await shaped();
    const { cookie } = await enter("ana");
    for (const path of [
      "/app.json",
      "/guide.md",
      "/__source/screens/home.tsx",
      "/__source/app.json",
    ])
      expect(
        (await door(request("notes", path, { cookie, headers: loaded }), "notes")).status,
        path,
      ).toBe(404);
  });

  it("serves React, the kit and Slice's look to someone who may open the app, and nobody else", async () => {
    const { door, enter, asked } = await shaped();
    const { cookie } = await enter("max");
    const react = await door(
      request("notes", "/__slice/kit/1/react.js", { cookie, headers: loaded }),
      "notes",
    );
    expect(react.status).toBe(200);
    expect(react.headers.get("Content-Type")).toBe("text/x-test");
    expect(react.headers.get("Cache-Control")).toBe("private, max-age=300");
    expect(await react.text()).toBe(kitFiles["react.js"]);
    expect(
      (await door(request("notes", "/__slice/kit/1/kit.css", { cookie, headers: loaded }), "notes"))
        .status,
    ).toBe(200);
    // Only the kit's own files are ever asked for, whatever the address says.
    for (const path of [
      "/__slice/kit/1/other.js",
      "/__slice/kit/1/../secret",
      "/__slice/kit/2/react.js",
    ])
      expect(
        (await door(request("notes", path, { cookie, headers: loaded }), "notes")).status,
        path,
      ).toBe(404);
    // The typeface the look is set in is answered beside it, by name and no other.
    expect(
      (
        await door(
          request("notes", "/__slice/kit/1/dm-sans-latin-wght-normal.woff2", {
            cookie,
            headers: loaded,
          }),
          "notes",
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await door(
          request("notes", "/__slice/kit/1/other.woff2", { cookie, headers: loaded }),
          "notes",
        )
      ).status,
    ).toBe(404);
    expect(asked).toEqual(["react.js", "kit.css", "dm-sans-latin-wght-normal.woff2"]);
    // Not signed in, not on the app, or trying to change it: nothing.
    expect(
      (await door(request("notes", "/__slice/kit/1/react.js", { headers: loaded }), "notes"))
        .status,
    ).toBe(401);
    const sam = await enter("sam", "ledger");
    expect(
      (
        await door(
          request("notes", "/__slice/kit/1/react.js", { cookie: sam.cookie, headers: loaded }),
          "notes",
        )
      ).status,
    ).not.toBe(200);
    expect(
      (
        await door(
          request("notes", "/__slice/kit/1/react.js", { cookie, method: "POST", headers: own }),
          "notes",
        )
      ).status,
    ).toBe(405);
  });

  it("gives an app from before the shape no screen addresses and no kit unless there is one", async () => {
    const { door, enter } = await setup();
    const { cookie } = await enter("max");
    expect((await door(request("notes", "/about", { cookie }), "notes")).status).toBe(404);
    expect(
      (
        await door(
          request("notes", "/__slice/kit/1/react.js", { cookie, headers: loaded }),
          "notes",
        )
      ).status,
    ).toBe(404);
  });
});

describe("an app a Slice admin has said is told people's details", () => {
  const KEY = "a".repeat(32);
  /**
   * The same people and apps, with a made-up history: Max is in it with a LinkedIn address and a
   * phone number, and someone else with a phone number only. Max has a picture on Slice OS.
   */
  async function withHistory() {
    const context = await setup();
    const photos = memoryPhotos();
    await photos.put(KEY, new Uint8Array([137, 80, 78, 71]), "image/png");
    const state = await context.repository.load();
    const max = { ...state.members.find((item) => item.id === "max-member")!, photo: KEY };
    await fixture.db
      .prepare("UPDATE members SET document = ? WHERE id = ?")
      .bind(JSON.stringify(max), max.id)
      .run();
    await fixture.db.batch([
      fixture.db.prepare(
        "INSERT INTO history_loads(loaded_at, source, row_count) VALUES ('2026-12-01T12:00:00Z', 'made-up files', 4)",
      ),
      fixture.db.prepare(
        "INSERT INTO history_people(id, name, name_key) VALUES ('h1', 'Max', 'max'), ('h2', 'Other Person', 'other person')",
      ),
      fixture.db.prepare(
        "INSERT INTO history_details(person_id, recorded_in, activity_status, phone, linkedin, source_url) VALUES ('h1', '2026–27', 'Active', '555-0102', 'https://linkedin.example/max', 'https://drive.example/roster'), ('h2', '2026–27', NULL, '555-0103', NULL, 'https://drive.example/roster')",
      ),
    ]);
    const door = (picture = true) =>
      createFrontDoor({
        db: fixture.db,
        loadState: () => context.repository.load(),
        version: (appId, version) => context.repository.version(appId, version),
        files: context.files,
        origin: launcher,
        history: (ask, reader) => answerHistory(fixture.db, ask, reader),
        ...(picture ? { picture: (key: string) => photoFile(key, { photos }) } : {}),
      });
    const get = async (name: string, path: string, sent: Sent = {}, through = door()) =>
      through(
        request("notes", path, { cookie: (await context.enter(name)).cookie, ...sent }),
        "notes",
      );
    const grant = (details: string | null, actor = "owner") =>
      context.save(`${actor}-sub`, { type: "memberapp.history", id: "notes", details });
    const server = (member: string, path: string, search = "", app = "notes") =>
      historyForServer(
        { db: fixture.db, loadState: () => context.repository.load() },
        { app, member },
        path,
        search,
      );
    return { ...context, door, get, grant, server };
  }
  afterEach(async () => {
    await fixture.db.batch([
      fixture.db.prepare("DELETE FROM history_details"),
      fixture.db.prepare("DELETE FROM history_people"),
      fixture.db.prepare("DELETE FROM history_loads"),
    ]);
  });
  const access = (
    save: (subject: string, command: unknown) => Promise<void>,
    id: string,
    deny: string[],
  ) =>
    save("owner-sub", {
      type: "member.update",
      id,
      status: "active",
      levelId: "member",
      allow: [],
      deny,
      owner: false,
    });

  it("is told names only, and shown no picture, until a Slice admin says otherwise", async () => {
    const { get, grant, server } = await withHistory();
    const person = await (await get("ana", "/__slice/history/people/h1")).json();
    expect(person).toMatchObject({ person: { id: "h1", name: "Max", memberId: "max-member" } });
    expect(JSON.stringify(person)).not.toMatch(/details|picture|linkedin|555/);
    expect((await get("ana", "/__slice/history/details")).status).toBe(403);
    expect((await get("ana", "/__slice/pictures/max-member")).status).toBe(404);
    const asked = await server("max-member", "/people/h1");
    expect(asked.status).toBe(200);
    expect(JSON.stringify(asked.body)).not.toMatch(/details|picture|linkedin|555/);
    // The people who run the app cannot give it to themselves.
    await expect(grant("all", "ana")).rejects.toMatchObject({ status: 403 });
  });

  it("tells a page what people offered and never the rest, whatever the app was granted", async () => {
    const { get, grant } = await withHistory();
    for (const level of ["offered", "all"]) {
      await grant(level);
      const person = (await (await get("max", "/__slice/history/people/h1")).json()) as {
        person: Record<string, unknown>;
        details: Record<string, unknown>[];
      };
      expect(person.person).toMatchObject({ picture: "/__slice/pictures/max-member" });
      expect(person.details).toEqual([
        expect.objectContaining({
          recorded_in: "2026–27",
          linkedin: "https://linkedin.example/max",
        }),
      ]);
      const listed = await (await get("max", "/__slice/history/details")).json();
      expect(
        (listed as { details: { person_id: string }[] }).details.map((row) => row.person_id),
      ).toEqual(["h1"]);
      // Not even with a Slice admin using it.
      for (const who of ["max", "owner"])
        for (const path of ["/people/h1", "/details", "/people?q=max"])
          expect(await (await get(who, `/__slice/history${path}`)).text()).not.toMatch(
            /555-01|Active|activity_status|phone/,
          );
      expect((await get("owner", "/__slice/history/tables")).status).toBe(403);
    }
  });

  it("shows a member's Slice OS picture at the app's own address, by their ID", async () => {
    const { get, grant, door, save } = await withHistory();
    await grant("offered");
    const shown = await get("ana", "/__slice/pictures/max-member");
    expect(shown.status).toBe(200);
    expect(shown.headers.get("Content-Type")).toBe("image/png");
    expect(shown.headers.get("Cache-Control")).toBe("private, max-age=3600");
    expect(new Uint8Array(await shown.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
    const head = await get("ana", "/__slice/pictures/max-member", { method: "HEAD" });
    expect([head.status, (await head.arrayBuffer()).byteLength]).toEqual([200, 0]);
    const posted = await get("ana", "/__slice/pictures/max-member", {
      method: "POST",
      headers: { Origin: "https://notes.slice.example" },
    });
    expect(posted.status).toBe(405);
    // A profile read for this app says where the picture is; someone with none has none.
    expect(await (await get("ana", "/__slice/people/max-member")).json()).toMatchObject({
      id: "max-member",
      picture: "/__slice/pictures/max-member",
    });
    expect(await (await get("ana", "/__slice/people/sam-member")).json()).toMatchObject({
      picture: null,
    });
    // Nobody without a picture, nobody unknown, and never by the name a picture is stored under.
    for (const path of ["sam-member", "nobody", KEY, ""])
      expect((await get("ana", `/__slice/pictures/${path}`)).status).toBe(404);
    // Where Slice OS keeps no pictures, an app is shown none.
    expect((await get("ana", "/__slice/pictures/max-member", {}, door(false))).status).toBe(404);
    // Like the history, only while the person using the app and everyone who runs it see the
    // directory, and never the picture of someone suspended.
    await access(save, "ana-member", ["members.read"]);
    expect((await get("max", "/__slice/pictures/max-member")).status).toBe(404);
    await access(save, "ana-member", []);
    await save("owner-sub", {
      type: "member.update",
      id: "max-member",
      status: "suspended",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    });
    expect((await get("ana", "/__slice/pictures/max-member")).status).toBe(404);
    await grant(null);
    expect((await get("ana", "/__slice/pictures/max-member")).status).toBe(404);
  });

  it("tells the app's server code as much as was granted, for a member who may use the app", async () => {
    const context = await withHistory();
    const { grant, server, save } = context;
    await grant("offered");
    const some = await server("max-member", "/people/h1");
    expect(JSON.stringify(some.body)).toMatch(/linkedin\.example/);
    expect(JSON.stringify(some.body)).not.toMatch(/555-01|Active/);
    await grant("all");
    const all = (await server("max-member", "/details", "?in=2026%E2%80%9327")) as {
      status: number;
      body: { details: Record<string, unknown>[] };
    };
    expect(all.status).toBe(200);
    expect(all.body.details).toEqual([
      expect.objectContaining({ person_id: "h1", phone: "555-0102", activity_status: "Active" }),
      expect.objectContaining({ person_id: "h2", phone: "555-0103" }),
    ]);
    expect((await server("ana-member", "/people/h1")).body).toMatchObject({
      person: { picture: "/__slice/pictures/max-member" },
    });
    expect((await server("max-member", "/nowhere")).status).toBe(404);

    const refused = {
      status: 403,
      body: { error: "This app cannot be told Slice's history for you." },
    };
    // Sam is an active member who is not on the app; nobody is "nobody"; "ledger" has no grant
    // and Max is not on it; and what was passed on has to name an app and a member.
    expect(await server("sam-member", "/people/h1")).toEqual(refused);
    expect(await server("nobody", "/people/h1")).toEqual(refused);
    expect(await server("max-member", "/people/h1", "", "ledger")).toEqual(refused);
    expect(await server("max-member", "/people/h1", "", "nowhere")).toEqual(refused);
    for (const said of [null, {}, { app: "notes" }, { app: 1, member: 2 }, "notes"])
      expect(
        await historyForServer(
          { db: fixture.db, loadState: () => context.repository.load() },
          said,
          "/people/h1",
          "",
        ),
      ).toEqual(refused);
    // The same rule as a page: everyone who runs the app must be shown the directory.
    await access(save, "ana-member", ["members.read"]);
    expect(await server("max-member", "/people/h1")).toEqual(refused);
    await access(save, "ana-member", []);
    // Someone who has stopped being an active member is asked for by nobody.
    await save("owner-sub", {
      type: "member.update",
      id: "max-member",
      status: "suspended",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    });
    expect(await server("max-member", "/people/h1")).toEqual(refused);
    // An owner of the app reads through it like anyone else on it.
    expect((await server("ana-member", "/details")).status).toBe(200);
    await grant(null);
    expect((await server("ana-member", "/details")).status).toBe(403);
  });

  it("tells the app's server code which app and which member it is answering", async () => {
    const context = await withHistory();
    const publisher = new MemberApps({
      repository: context.repository,
      files: context.files,
      origin: launcher,
      cloud: { ensureDatabase: async () => "db-notes", uploadServer: async () => {} },
    });
    await publisher.publish(
      who("ana"),
      "notes",
      publishNotes({
        files: [
          { path: "index.html", text: page },
          { path: "worker.js", text: "export default { fetch() { return new Response('hi') } }" },
        ],
      }),
    );
    const asked: unknown[] = [];
    const door = createFrontDoor({
      db: fixture.db,
      loadState: () => context.repository.load(),
      version: (appId, version) => context.repository.version(appId, version),
      files: context.files,
      origin: launcher,
      server: (_script, asking) => {
        asked.push(asking);
        return { fetch: async () => Response.json({ ok: true }) };
      },
    });
    const answer = await door(
      request("notes", "/api/notes", { cookie: (await context.enter("max")).cookie }),
      "notes",
    );
    expect(answer.status).toBe(200);
    expect(asked).toEqual([{ app: "notes", member: "max-member" }]);
  });
});

describe("an app a Slice admin has opened to people outside Slice", () => {
  const home = "<!doctype html><title>Welcome</title>";
  const form = "<!doctype html><title>Sign up</title><form></form>";
  const opened = (extra: Record<string, unknown> = {}) =>
    publishNotes({
      files: [
        { path: "index.html", text: page },
        { path: "js/app.js", text: "console.log('notes')" },
        { path: "docs/index.html", text: "<p>docs</p>" },
        { path: "secret.json", text: '{"secret":true}' },
        { path: "open/index.html", text: home },
        { path: "open/form.html", text: form },
        { path: "open/img/dot.png", base64: "iVBORw0KGgo=" },
      ],
      ...extra,
    });
  const always = {
    enabled: true,
    pace: async () => true,
    today: async () => "counted" as const,
  };
  /**
   * The same people and apps, with "notes" published with a public side and opened by the Slice
   * admin. `opens` is what was counted as a member's use; an outsider is never counted.
   */
  async function open(given: Parameters<typeof createFrontDoor>[0]["open"] | null = always) {
    const context = await setup();
    await context.apps.publish(who("ana"), "notes", opened());
    await context.save("owner-sub", { type: "memberapp.open", id: "notes", allow: true });
    const opens: string[] = [];
    const door = createFrontDoor({
      db: fixture.db,
      loadState: () => context.repository.load(),
      version: (appId, version) => context.repository.version(appId, version),
      files: context.files,
      origin: launcher,
      kit: async (name) =>
        name === "kit.js"
          ? { body: new TextEncoder().encode("kit").buffer, type: "text/javascript" }
          : null,
      usage: {
        open: async (memberId, appId) => void opens.push(`${memberId} ${appId}`),
        seen: async () => {},
      },
      ...(given ? { open: given } : {}),
    });
    return { ...context, door, opens };
  }
  /** What a page's own code sends: not a page being opened. */
  const called = { "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty", Accept: "*/*" };
  const signIn = (response: Response, appId = "notes") =>
    response.status === 302 && where(response).startsWith(`${launcher}/api/app-pass?app=${appId}&`);

  it("serves its pages and files under /open/ to a browser that is not signed in", async () => {
    const { door, opens } = await open();
    for (const path of ["/open", "/open/"]) {
      const response = await door(request("notes", path), "notes");
      expect(response.status, path).toBe(200);
      // Byte for byte what was published: nothing is added to an outsider's page.
      expect(await response.text(), path).toBe(home);
    }
    const sent = await door(request("notes", "/open/form.html"), "notes");
    expect(sent.status).toBe(200);
    expect(sent.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(await sent.text()).toBe(form);
    const picture = await door(
      request("notes", "/open/img/dot.png", {
        headers: { "Sec-Fetch-Mode": "no-cors", "Sec-Fetch-Dest": "image", Accept: "*/*" },
      }),
      "notes",
    );
    expect(picture.status).toBe(200);
    expect(picture.headers.get("Content-Type")).toBe("image/png");
    expect(opens).toEqual([]);
  });

  it("asks search engines to stay away, keeps the browser rules and sets no cookie", async () => {
    const { door } = await open();
    const response = await door(request("notes", "/open/form.html"), "notes");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(response.headers.get("Content-Security-Policy")).toBe(APP_POLICY);
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("Set-Cookie")).toBeNull();
    expect(response.headers.get("Cache-Control")).toBe("private, no-cache");
  });

  it("still sends the same browser to sign in everywhere else", async () => {
    const { door } = await open();
    for (const path of ["/", "/docs/", "/secret.json", "/js/app.js"])
      expect(signIn(await door(request("notes", path), "notes")), path).toBe(true);
    for (const path of ["/secret.json", "/__slice/me", "/js/app.js", "/api/items"]) {
      const response = await door(request("notes", path, { headers: called }), "notes");
      expect(response.status, path).toBe(401);
    }
  });

  it("answers the kit's files, which are public, and no other name", async () => {
    const { door } = await open();
    const kit = await door(request("notes", "/__slice/kit/1/kit.js", { headers: called }), "notes");
    expect(kit.status).toBe(200);
    expect(await kit.text()).toBe("kit");
    expect(
      (await door(request("notes", "/__slice/kit/1/secret.js", { headers: called }), "notes"))
        .status,
    ).toBe(404);
    // At an app nobody opened, the kit is still for people who may open the app.
    expect(
      (await door(request("ledger", "/__slice/kit/1/kit.js", { headers: called }), "ledger"))
        .status,
    ).toBe(401);
  });

  it("treats a browser signed in somewhere else, or signed out, as an outsider and not as a stranger to refuse", async () => {
    const { door, enter } = await open();
    const elsewhere = await enter("sam", "ledger");
    expect(
      (await door(request("notes", "/open/form.html", { cookie: elsewhere.cookie }), "notes"))
        .status,
    ).toBe(200);
    // Sam is a member who is not on "notes": signed in at it, he is refused its member pages
    // and still gets its open ones.
    const sam = await enter("sam");
    expect(
      (await door(request("notes", "/open/form.html", { cookie: sam.cookie }), "notes")).status,
    ).toBe(200);
    expect(where(await door(request("notes", "/", { cookie: sam.cookie }), "notes"))).toBe(
      `${launcher}/about/notes`,
    );
    const max = await enter("max");
    await endSession(max.atLauncher, fixture.db);
    expect(
      (await door(request("notes", "/open/form.html", { cookie: max.cookie }), "notes")).status,
    ).toBe(200);
  });

  it("never serves a member's file at an address that looks open and climbs out", async () => {
    const { door } = await open();
    for (const path of [
      "/open/..%2Findex.html",
      "/open/..%2Fsecret.json",
      "/open/%2E%2E%2Fjs/app.js",
    ])
      expect((await door(request("notes", path), "notes")).status, path).toBe(404);
    // The browser's own reading of ".." leaves /open/ behind, so these are member addresses.
    for (const path of [
      "/open/%2e%2e/secret.json",
      "/open/../secret.json",
      "/openx/a",
      "/open-house",
    ])
      expect(signIn(await door(request("notes", path), "notes")), path).toBe(true);
    expect((await door(request("notes", "/open/nowhere.html"), "notes")).status).toBe(404);
  });

  it("closes on the next request when the allowance is taken back, the app goes offline or is deleted", async () => {
    const { door, save } = await open();
    const outside = () => door(request("notes", "/open/form.html"), "notes");
    expect((await outside()).status).toBe(200);
    await save("owner-sub", { type: "memberapp.open", id: "notes", allow: false });
    expect(signIn(await outside())).toBe(true);
    await save("owner-sub", { type: "memberapp.open", id: "notes", allow: true });
    expect((await outside()).status).toBe(200);
    await save("ana-sub", { type: "memberapp.live", id: "notes", version: null });
    expect(signIn(await outside())).toBe(true);
    await save("ana-sub", { type: "memberapp.live", id: "notes", version: 2 });
    expect((await outside()).status).toBe(200);
    await save("ana-sub", { type: "memberapp.delete", id: "notes" });
    expect(signIn(await outside())).toBe(true);
  });

  it.each([
    ["switched off", { ...always, enabled: false }],
    ["not set up", null],
  ])(
    "answers nobody from outside while open pages are %s for all of Slice OS",
    async (_, given) => {
      const { door, enter, opens } = await open(given);
      expect(signIn(await door(request("notes", "/open/form.html"), "notes"))).toBe(true);
      expect(
        (await door(request("notes", "/__slice/kit/1/kit.js", { headers: called }), "notes"))
          .status,
      ).toBe(401);
      // And a member is answered as always: the page is one use of the app, counted like any
      // other, and "/open" is no address of its own.
      const { cookie } = await enter("max");
      const shown = await door(request("notes", "/open/form.html", { cookie }), "notes");
      expect(await shown.text()).toBe(`${form}\n<script src="/__slice/seen.js" defer></script>\n`);
      expect(shown.headers.get("X-Robots-Tag")).toBeNull();
      expect(opens).toEqual(["max-member notes"]);
      expect((await door(request("notes", "/open", { cookie }), "notes")).status).toBe(404);
    },
  );

  it("leaves an app nobody opened to its members, files under open/ and all", async () => {
    const { door, apps, enter, opens } = await open();
    await apps.publish(
      who("sam"),
      "ledger",
      publishNotes({
        name: "Ledger",
        powers: [],
        files: [
          { path: "index.html", text: "ledger" },
          { path: "open/form.html", text: form },
        ],
      }),
    );
    expect(signIn(await door(request("ledger", "/open/form.html"), "ledger"), "ledger")).toBe(true);
    const sam = await enter("sam", "ledger");
    const tried = await door(
      request("ledger", "/open/form.html", { cookie: sam.cookie }),
      "ledger",
    );
    expect(tried.status).toBe(200);
    // What a member tries is what an outsider will get: the page as published, counted for nobody.
    expect(await tried.text()).toBe(form);
    expect(tried.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(opens).toEqual([]);
    // Its member pages are counted as they always were.
    await door(request("ledger", "/", { cookie: sam.cookie }), "ledger");
    expect(opens).toEqual(["sam-member ledger"]);
  });

  it("shows an outsider what is live, and a preview only to the people who run the app", async () => {
    const { door, apps, enter } = await open();
    const next = "<!doctype html><title>Sign up, next</title>";
    await apps.publish(
      who("ana"),
      "notes",
      opened({
        files: [
          { path: "index.html", text: page },
          { path: "open/form.html", text: next },
        ],
      }),
      { preview: true },
    );
    const at = async (cookie?: string) =>
      (await door(request("notes", "/open/form.html", { cookie }), "notes")).text();
    expect(await at()).toBe(form);
    expect(await at((await enter("max")).cookie)).toBe(form);
    expect(await at((await enter("ana")).cookie)).toBe(next);
  });

  it("is not open while it has never been live", async () => {
    const context = await setup();
    await context.apps.create(who("ana"), { id: "forms", name: "Forms", description: "Forms." });
    await context.apps.publish(who("ana"), "forms", opened({ name: "Forms" }), { preview: true });
    await context.save("owner-sub", { type: "memberapp.open", id: "forms", allow: true });
    const door = createFrontDoor({
      db: fixture.db,
      loadState: () => context.repository.load(),
      version: (appId, version) => context.repository.version(appId, version),
      files: context.files,
      origin: launcher,
      open: always,
    });
    expect(signIn(await door(request("forms", "/open/form.html"), "forms"), "forms")).toBe(true);
    // The person building it still tries its open page, in the preview.
    const ana = await context.enter("ana", "forms");
    expect(
      await (
        await door(request("forms", "/open/form.html", { cookie: ana.cookie }), "forms")
      ).text(),
    ).toBe(form);
  });

  it("takes no change at a page's address", async () => {
    const { door } = await open();
    const response = await door(
      request("notes", "/open/form.html", {
        method: "POST",
        headers: { Origin: "https://notes.slice.example" },
        body: "x",
      }),
      "notes",
    );
    expect(response.status).toBe(405);
  });

  describe("and its server code under /api/open/", () => {
    const own = { Origin: "https://notes.slice.example" };
    type Limits = NonNullable<Parameters<typeof createFrontDoor>[0]["open"]>;
    /**
     * "notes" with a public side and server code, opened by the Slice admin unless `allow` is
     * false. The Worker is a stand-in: it records what the launcher sent it, and who the launcher
     * said was asking.
     */
    async function serving(
      given: {
        limits?: Limits | null;
        allow?: boolean;
        server?: boolean;
        reply?: () => Response | Promise<Response>;
      } = {},
    ) {
      const context = await setup();
      const publisher = new MemberApps({
        repository: context.repository,
        files: context.files,
        origin: launcher,
        cloud: { ensureDatabase: async () => "db-notes", uploadServer: async () => {} },
      });
      const base = opened();
      await publisher.publish(who("ana"), "notes", {
        ...base,
        files: [
          ...base.files,
          { path: "worker.js", text: "export default { fetch() { return new Response('hi') } }" },
        ],
      });
      if (given.allow !== false)
        await context.save("owner-sub", { type: "memberapp.open", id: "notes", allow: true });
      const script = (await context.repository.version("notes", 2))!.server!.script;
      const seen: { request: Request; body: string; asking: unknown }[] = [];
      const reply = given.reply ?? (() => Response.json({ ok: true }));
      const limits = given.limits === undefined ? always : given.limits;
      const door = createFrontDoor({
        db: fixture.db,
        loadState: () => context.repository.load(),
        version: (appId, version) => context.repository.version(appId, version),
        files: context.files,
        origin: launcher,
        ...(given.server === false
          ? {}
          : {
              server: (name: string, asking: unknown) =>
                name === script
                  ? {
                      fetch: async (request: Request) => {
                        seen.push({ request, body: await request.clone().text(), asking });
                        return reply();
                      },
                    }
                  : null,
            }),
        ...(limits ? { open: limits } : {}),
      });
      return { ...context, door, seen };
    }
    /** Limits that write down what they were asked, and answer as told. */
    const limited = (
      refuse: "change" | "read" | null = null,
      today: "counted" | "full" | "failed" = "counted",
    ) => {
      const asked: string[] = [];
      const limits: Limits = {
        enabled: true,
        pace: async (appId, what) => {
          asked.push(`pace ${appId} ${what}`);
          return what !== refuse;
        },
        today: async (appId) => {
          asked.push(`today ${appId}`);
          return today;
        },
      };
      return { asked, limits };
    };
    const headersOf = (sent: Request) => Object.fromEntries(sent.headers);
    const answer = (cookie?: string, body = '{"name":"Rui"}') =>
      request("notes", "/api/open/answers", {
        cookie,
        method: "POST",
        headers: { ...own, "Content-Type": "application/json" },
        body,
      });

    it("gets an outsider's request with nothing about who sent it", async () => {
      const { door, seen } = await serving();
      const response = await door(
        request("notes", "/api/open/forms/7?x=1", {
          cookie: `${APP_COOKIE}=made-up`,
          headers: {
            ...called,
            Accept: "application/json",
            "Accept-Language": "en-US",
            "CF-Connecting-IP": "203.0.113.9",
            "X-Slice-Member-Id": "ana-member",
            Authorization: "Bearer made-up",
          },
        }),
        "notes",
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true });
      expect(seen).toHaveLength(1);
      expect(seen[0].request.url).toBe("https://notes.slice.example/api/open/forms/7?x=1");
      expect(headersOf(seen[0].request)).toEqual({
        accept: "application/json",
        "accept-language": "en-US",
        "x-slice-outside": "true",
      });
    });

    it("gets what an outsider sends from the app's own page, with its body", async () => {
      const { door, seen } = await serving({ reply: () => new Response(null, { status: 201 }) });
      const response = await door(answer(), "notes");
      expect(response.status).toBe(201);
      expect(seen[0].request.method).toBe("POST");
      expect(seen[0].body).toBe('{"name":"Rui"}');
      expect(headersOf(seen[0].request)).toEqual({
        "content-type": "application/json",
        "x-slice-outside": "true",
      });
    });

    it("is told that nobody is asking, so it can reach nothing a member could", async () => {
      const { door, seen, enter } = await serving();
      await door(request("notes", "/api/open/forms/7", { headers: called }), "notes");
      const { cookie } = await enter("max");
      await door(request("notes", "/api/open/forms/7", { cookie, headers: called }), "notes");
      expect(seen.map((item) => item.asking)).toEqual([
        { app: "notes", member: "" },
        { app: "notes", member: "" },
      ]);
    });

    it("is told the same about a member, whose other requests still say who they are", async () => {
      const { door, seen, enter } = await serving();
      const { cookie } = await enter("max");
      const sent = { cookie, headers: { ...called, Accept: "application/json" } };
      expect((await door(request("notes", "/api/open/forms/7", sent), "notes")).status).toBe(200);
      expect(headersOf(seen[0].request)).toEqual({
        accept: "application/json",
        "x-slice-outside": "true",
      });
      expect((await door(request("notes", "/api/items", sent), "notes")).status).toBe(200);
      expect(seen[1].request.headers.get("X-Slice-Member-Id")).toBe("max-member");
      expect(seen[1].request.headers.get("X-Slice-Outside")).toBeNull();
      expect(seen[1].asking).toEqual({ app: "notes", member: "max-member" });
    });

    it("answers the people who may open an app nobody opened as it would answer an outsider", async () => {
      // So what a member tried before a Slice admin opened the app is what an outsider gets.
      const { asked, limits } = limited();
      const { door, seen, enter } = await serving({ allow: false, limits });
      const ana = await enter("ana");
      const tried = await door(
        request("notes", "/api/open/x", { cookie: ana.cookie, headers: called }),
        "notes",
      );
      expect(tried.status).toBe(200);
      expect(tried.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
      expect(headersOf(seen[0].request)).toEqual({ accept: "*/*", "x-slice-outside": "true" });
      expect(seen[0].asking).toEqual({ app: "notes", member: "" });
      expect((await door(answer(ana.cookie), "notes")).status).toBe(200);
      expect(asked).toEqual(["pace notes read", "pace notes change", "today notes"]);
      // Nobody else is let in by it.
      const outsider = await door(request("notes", "/api/open/x", { headers: called }), "notes");
      expect(outsider.status).toBe(401);
      expect((await door(answer(), "notes")).status).toBe(401);
      const sam = await enter("sam");
      const other = await door(
        request("notes", "/api/open/x", { cookie: sam.cookie, headers: called }),
        "notes",
      );
      expect(other.status).toBe(403);
      expect(seen).toHaveLength(2);
    });

    it("answers a member as it always did while open pages are off for all of Slice OS", async () => {
      // Nothing changes for any app until the one switch is on: no limit is asked, and the code
      // is told who the member is.
      const { asked, limits } = limited();
      for (const off of [null, { ...limits, enabled: false }]) {
        await reset(fixture.db);
        await fixture.db.prepare("DELETE FROM sessions").run();
        const { door, seen, enter } = await serving({ limits: off });
        const { cookie } = await enter("ana");
        expect((await door(answer(cookie), "notes")).status).toBe(200);
        expect(seen[0].request.headers.get("X-Slice-Member-Id")).toBe("ana-member");
        expect(seen[0].request.headers.get("X-Slice-Outside")).toBeNull();
        expect(seen[0].asking).toEqual({ app: "notes", member: "ana-member" });
        expect((await door(answer(), "notes")).status).toBe(401);
      }
      expect(asked).toEqual([]);
    });

    it("keeps an outsider away from every other address of the app's code", async () => {
      const { door, seen } = await serving();
      for (const path of ["/api/items", "/api/open", "/api/opened/x", "/api", "/api/"]) {
        const response = await door(request("notes", path, { headers: called }), "notes");
        expect(response.status, path).toBe(401);
      }
      expect(seen).toEqual([]);
    });

    it("takes a change only from the app's own page", async () => {
      const { door, seen } = await serving();
      for (const origin of [undefined, "https://evil.example", "https://ledger.slice.example"]) {
        const response = await door(
          request("notes", "/api/open/answers", {
            method: "POST",
            headers: { ...(origin ? { Origin: origin } : {}), "Content-Type": "application/json" },
            body: "{}",
          }),
          "notes",
        );
        expect(response.status, String(origin)).toBe(403);
      }
      expect(seen).toEqual([]);
    });

    it("passes on a body of 64 KB and refuses one byte more before the code sees it", async () => {
      const { asked, limits } = limited();
      const { door, seen } = await serving({ limits });
      const most = 64 * 1024;
      expect((await door(answer(undefined, "x".repeat(most)), "notes")).status).toBe(200);
      expect(seen[0].body).toHaveLength(most);
      const over = await door(answer(undefined, "x".repeat(most + 1)), "notes");
      expect(over.status).toBe(413);
      const said = await door(
        new Request("https://notes.slice.example/api/open/answers", {
          method: "POST",
          headers: { ...own, "Content-Length": String(most + 1) },
          body: "x".repeat(most + 1),
        }),
        "notes",
      );
      expect(said.status).toBe(413);
      expect(seen).toHaveLength(1);
      // A body that was refused is not one of the app's changes for the minute or the day.
      expect(asked).toEqual(["pace notes change", "today notes"]);
    });

    it("stops reading a body that does not say how long it is once it passes 64 KB", async () => {
      const { door, seen } = await serving();
      let sent = 0;
      const chunk = new Uint8Array(16 * 1024);
      // An endless body: the launcher must give up, not wait for the end.
      const endless = new ReadableStream<Uint8Array>({
        pull(controller) {
          sent += chunk.byteLength;
          controller.enqueue(chunk);
        },
      });
      const response = await door(
        new Request("https://notes.slice.example/api/open/answers", {
          method: "POST",
          headers: own,
          body: endless,
          duplex: "half",
        } as RequestInit),
        "notes",
      );
      expect(response.status).toBe(413);
      expect(seen).toEqual([]);
      expect(sent).toBeLessThan(1024 * 1024);
    });

    it("refuses changes past the app's pace for the minute, and still answers reads", async () => {
      const { asked, limits } = limited("change");
      const { door, seen } = await serving({ limits });
      const refused = await door(answer(), "notes");
      expect(refused.status).toBe(429);
      expect(await refused.json()).toEqual({
        error: "This page is taking too many answers just now. Try again in a minute.",
      });
      expect(seen).toEqual([]);
      // A change the minute refused is not counted against the day.
      expect(asked).toEqual(["pace notes change"]);
      const read = await door(request("notes", "/api/open/forms/7", { headers: called }), "notes");
      expect(read.status).toBe(200);
      expect(seen).toHaveLength(1);
    });

    it("refuses reads past the app's pace for the minute", async () => {
      const { asked, limits } = limited("read");
      const { door, seen } = await serving({ limits });
      const refused = await door(
        request("notes", "/api/open/forms/7", { headers: called }),
        "notes",
      );
      expect(refused.status).toBe(429);
      expect(await refused.json()).toEqual({ error: "This page is busy. Try again in a minute." });
      expect(seen).toEqual([]);
      // Reads are never counted against the day.
      expect(asked).toEqual(["pace notes read"]);
    });

    it.each([
      ["full", 429, "This page has taken all it can for today."],
      ["failed", 503, "This page cannot take answers just now."],
    ] as const)(
      "takes no change once the day's count is %s, and still answers reads",
      async (today, status, error) => {
        const { asked, limits } = limited(null, today);
        const { door, seen } = await serving({ limits });
        const refused = await door(answer(), "notes");
        expect(refused.status).toBe(status);
        expect(await refused.json()).toEqual({ error });
        expect(seen).toEqual([]);
        const read = await door(
          request("notes", "/api/open/forms/7", { headers: called }),
          "notes",
        );
        expect(read.status).toBe(200);
        expect(asked).toEqual(["pace notes change", "today notes", "pace notes read"]);
      },
    );

    it("stops answering an outsider as soon as the Slice admin takes the allowance back", async () => {
      const { door, seen, save } = await serving();
      expect((await door(answer(), "notes")).status).toBe(200);
      await save("owner-sub", { type: "memberapp.open", id: "notes", allow: false });
      expect((await door(answer(), "notes")).status).toBe(401);
      const read = await door(request("notes", "/api/open/forms/7", { headers: called }), "notes");
      expect(read.status).toBe(401);
      expect(seen).toHaveLength(1);
    });

    it("lets the code set no cookie, and asks search engines to stay away", async () => {
      const { door } = await serving({
        reply: () =>
          new Response("ok", { headers: { "Set-Cookie": "seen=1; Path=/", "X-Form": "7" } }),
      });
      const response = await door(
        request("notes", "/api/open/forms/7", { headers: called }),
        "notes",
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("Set-Cookie")).toBeNull();
      expect(response.headers.get("X-Form")).toBe("7");
      expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
      expect(response.headers.get("Content-Security-Policy")).toBe(APP_POLICY);
    });

    it("says so when the app has no server code, or server code is switched off", async () => {
      const { door } = await open();
      const none = await door(request("notes", "/api/open/x", { headers: called }), "notes");
      expect(none.status).toBe(404);
      expect(await none.json()).toEqual({ error: "This app has no server code." });
      await reset(fixture.db);
      const { asked, limits } = limited();
      const off = await serving({ server: false, limits });
      const response = await off.door(answer(), "notes");
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: "This app's server code is switched off." });
      // Nothing was taken, so nothing is counted.
      expect(asked).toEqual([]);
    });

    it("keeps what went wrong inside the app's code to itself", async () => {
      const { door } = await serving({
        reply: () => {
          throw new Error("secret detail");
        },
      });
      const response = await door(answer(), "notes");
      expect(response.status).toBe(502);
      expect(await response.text()).not.toContain("secret detail");
    });
  });

  describe("and its screens open to people outside Slice, in the app format", () => {
    const formScreen = [
      'import { Page } from "@slice/kit";',
      "export default function Form() {",
      '  return <Page title="Sign up" />;',
      "}",
    ].join("\n");
    /** Ana's "notes" in the app format with one open screen, at a door with open pages on or off. */
    async function shaped(given: { allow?: boolean; enabled?: boolean } = {}) {
      const context = await setup();
      await context.apps.publish(who("ana"), "notes", {
        files: [...starter("Notes", "Shared notes."), { path: "open/form.tsx", text: formScreen }],
      });
      if (given.allow !== false)
        await context.save("owner-sub", { type: "memberapp.open", id: "notes", allow: true });
      const opens: string[] = [];
      const door = createFrontDoor({
        db: fixture.db,
        loadState: () => context.repository.load(),
        version: (appId, version) => context.repository.version(appId, version),
        files: context.files,
        origin: launcher,
        kit: async () => null,
        usage: {
          open: async (memberId, appId) => void opens.push(`${memberId} ${appId}`),
          seen: async () => {},
        },
        open: { ...always, enabled: given.enabled !== false },
      });
      return { ...context, door, opens };
    }
    const loaded = { "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "script", Accept: "*/*" };

    it("answers the open page at each open screen's address, to a browser that is not signed in", async () => {
      const { door, opens } = await shaped();
      const first = await door(request("notes", "/open/form"), "notes");
      expect(first.status).toBe(200);
      expect(first.headers.get("Content-Type")).toContain("text/html");
      expect(first.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
      expect(first.headers.get("Content-Security-Policy")).toBe(APP_POLICY);
      const page = await first.text();
      // The open page loads the open screens and nothing of the member side.
      expect(page).toContain('<script type="module" src="/open/app.entry.js"></script>');
      expect(page).not.toContain('src="/app.entry.js"');
      // Nothing is added to it, and nobody is counted.
      expect(page).not.toContain("/__slice/seen");
      for (const address of ["/open/form/", "/open/index.html"]) {
        const again = await door(request("notes", address), "notes");
        expect(again.status, address).toBe(200);
        expect(await again.text(), address).toBe(page);
      }
      expect(opens).toEqual([]);
    });

    it("serves the open entry and the built open screens as JavaScript", async () => {
      const { door } = await shaped();
      const entry = await door(
        request("notes", "/open/app.entry.js", { headers: loaded }),
        "notes",
      );
      expect(entry.status).toBe(200);
      expect(entry.headers.get("Content-Type")).toContain("text/javascript");
      expect(await entry.text()).toContain("startOpen(");
      const screen = await door(request("notes", "/open/form.tsx", { headers: loaded }), "notes");
      expect(screen.status).toBe(200);
      expect(screen.headers.get("Content-Type")).toContain("text/javascript");
      const built = await screen.text();
      expect(built).toContain("react/jsx-runtime");
      expect(built).not.toContain("<Page");
    });

    it("has a page only where there is an open screen, and only when a page is being opened", async () => {
      const { door } = await shaped();
      // "about" is a screen for members; there is no open screen of that name.
      for (const address of ["/open/nowhere", "/open/about", "/open/form/more"])
        expect((await door(request("notes", address), "notes")).status, address).toBe(404);
      // /open is the open page itself, a file Slice OS wrote. With no open screen named "home",
      // the kit says on it that there is no page here.
      const bare = await door(request("notes", "/open"), "notes");
      expect(bare.status).toBe(200);
      expect(await bare.text()).toContain('src="/open/app.entry.js"');
      // Loaded by a page's own code, a screen's address is not a page, as on the member side.
      const fetched = await door(request("notes", "/open/form", { headers: called }), "notes");
      expect(fetched.status).toBe(404);
    });

    it("still asks an outsider to sign in everywhere else at the app", async () => {
      const { door } = await shaped();
      for (const address of ["/", "/about", "/app.entry.js"])
        expect(signIn(await door(request("notes", address), "notes")), address).toBe(true);
      for (const address of ["/app.entry.js", "/screens/home.tsx", "/app.css"])
        expect(
          (await door(request("notes", address, { headers: loaded }), "notes")).status,
          address,
        ).toBe(401);
    });

    it("shows a member the open page, not the member page, before a Slice admin opens the app", async () => {
      const { door, enter, opens } = await shaped({ allow: false });
      expect(signIn(await door(request("notes", "/open/form"), "notes"))).toBe(true);
      const { cookie } = await enter("max");
      const response = await door(request("notes", "/open/form", { cookie }), "notes");
      expect(response.status).toBe(200);
      const page = await response.text();
      expect(page).toContain('src="/open/app.entry.js"');
      expect(page).not.toContain('src="/app.entry.js"');
      // It is the page an outsider will get, so it is not counted as a use of the app.
      expect(page).not.toContain("/__slice/seen");
      expect(opens).toEqual([]);
    });

    it("has no open screens while open pages are off for all of Slice OS", async () => {
      const { door, enter } = await shaped({ enabled: false });
      expect(signIn(await door(request("notes", "/open/form"), "notes"))).toBe(true);
      const { cookie } = await enter("max");
      expect((await door(request("notes", "/open/form", { cookie }), "notes")).status).toBe(404);
      // The member side is as it was.
      const home = await door(request("notes", "/", { cookie }), "notes");
      expect(await home.text()).toContain('src="/app.entry.js"');
    });
  });
});

describe("a file a person handed to the app (docs/files.md, Open with)", () => {
  // What a browser sends when the app's own page fetches something from its own address.
  const fetched = {
    Origin: "https://notes.slice.example",
    "Sec-Fetch-Site": "same-origin",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Dest": "empty",
    Accept: "*/*",
  };
  /** "notes" in the shape, with an app.json that says which files it opens. */
  const opening = (opens: string[]) => ({
    files: starter("Notes", "Shared notes.").map((file) =>
      file.path === "app.json"
        ? { ...file, text: JSON.stringify({ ...JSON.parse(file.text ?? "{}"), opens }) }
        : file,
    ),
  });
  type Asked = { method: string; path: string[]; member: string; app: string; opens: string[] };
  /**
   * The same people and apps, with "notes" saying it opens `opens`, and a door that passes what
   * is asked under /__slice/files to `answer`, noting each time it does.
   */
  async function handing(
    opens: string[] = ["csv"],
    answer: () => Response = () => Response.json({ file: "told" }),
  ) {
    const made = await setup();
    if (opens.length) await made.apps.publish(who("ana"), "notes", opening(opens));
    const asked: Asked[] = [];
    const door = createFrontDoor({
      db: fixture.db,
      loadState: () => made.repository.load(),
      version: (appId, version) => made.repository.version(appId, version),
      files: made.files,
      origin: launcher,
      handed: async (sent, path, asking) => {
        asked.push({
          method: sent.method,
          path: [...path],
          member: asking.me.id,
          app: asking.app.id,
          opens: [...asking.opens],
        });
        return answer();
      },
    });
    return { ...made, door, asked };
  }

  it("is not there at all while Open with is switched off", async () => {
    const made = await setup();
    await made.apps.publish(who("ana"), "notes", opening(["csv"]));
    const { cookie } = await made.enter("ana");
    for (const path of ["/__slice/files", "/__slice/files/f1", "/__slice/files/f1/content"]) {
      const response = await made.door(
        request("notes", path, { cookie, headers: fetched }),
        "notes",
      );
      expect(response.status).toBe(404);
      expect(await response.text()).toBe("Not found");
    }
  });

  it("is asked for by a member who may open the app, with what their version opens", async () => {
    const { door, enter, asked, apps } = await handing();
    const max = await enter("max");
    const told = await door(
      request("notes", "/__slice/files/f1/content", { cookie: max.cookie, headers: fetched }),
      "notes",
    );
    expect(told.status).toBe(200);
    expect(await told.json()).toEqual({ file: "told" });
    // An answer that is not a file's bytes is under the app's own rules, like everything else.
    expect(told.headers.get("Content-Security-Policy")).toBe(APP_POLICY);
    // The people who run the app are shown its preview, and it is that version's list they get.
    await apps.publish(who("ana"), "notes", opening(["csv", "md"]), {
      preview: true,
    });
    const ana = await enter("ana");
    await door(
      request("notes", "/__slice/files/uploads", {
        cookie: ana.cookie,
        method: "POST",
        headers: fetched,
        body: "{}",
      }),
      "notes",
    );
    await door(
      request("notes", "/__slice/files", { cookie: max.cookie, headers: fetched }),
      "notes",
    );
    expect(asked).toEqual([
      {
        method: "GET",
        path: ["f1", "content"],
        member: "max-member",
        app: "notes",
        opens: ["csv"],
      },
      {
        method: "POST",
        path: ["uploads"],
        member: "ana-member",
        app: "notes",
        opens: ["csv", "md"],
      },
      { method: "GET", path: [], member: "max-member", app: "notes", opens: ["csv"] },
    ]);
  });

  it("is never asked for by anyone else, or of a version that opens nothing", async () => {
    const { door, enter, asked, repository } = await handing();
    const at = "/__slice/files/f1";
    // Nobody signed in, and a member the app is not shared with.
    expect((await door(request("notes", at, { headers: fetched }), "notes")).status).toBe(401);
    const sam = await enter("sam", "ledger");
    expect(
      (await door(request("notes", at, { cookie: sam.cookie, headers: fetched }), "notes")).status,
    ).toBe(401);
    // Sam's own app opens nothing, so it has no such address.
    const own = { ...fetched, Origin: "https://ledger.slice.example" };
    const none = await door(request("ledger", at, { cookie: sam.cookie, headers: own }), "ledger");
    expect(none.status).toBe(404);
    // A member who was on the app and is no longer active. Only the status changes here, so
    // their session at the app is still there to be refused.
    const max = await enter("max");
    const suspended = structuredClone(
      (await repository.load()).members.find((member) => member.id === "max-member")!,
    );
    suspended.status = "suspended";
    await fixture.db
      .prepare("UPDATE members SET document = ? WHERE id = 'max-member'")
      .bind(JSON.stringify(suspended))
      .run();
    expect(
      (await door(request("notes", at, { cookie: max.cookie, headers: fetched }), "notes")).status,
    ).toBe(403);
    // Another app's page, another site's page, a frame, and a change from somewhere else.
    const ana = await enter("ana");
    const from = (headers: Record<string, string>, method = "GET") =>
      door(
        request("notes", `${at}/content`, {
          cookie: ana.cookie,
          method,
          headers: { ...fetched, ...headers },
          body: method === "GET" ? undefined : "{}",
        }),
        "notes",
      );
    expect((await from({ "Sec-Fetch-Site": "same-site" })).status).toBe(403);
    expect((await from({ "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
    expect(
      (
        await from({
          "Sec-Fetch-Site": "same-site",
          "Sec-Fetch-Mode": "navigate",
          "Sec-Fetch-Dest": "iframe",
        })
      ).status,
    ).toBe(403);
    expect((await from({ Origin: "https://ledger.slice.example" }, "POST")).status).toBe(403);
    expect((await from({ Origin: launcher }, "PUT")).status).toBe(403);
    expect(asked).toEqual([]);
  });

  it("keeps a file's own headers on its bytes, and still sets no cookie", async () => {
    const bytes = () =>
      asFile(
        new Response("<script>parent.x()</script>", {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Disposition": 'attachment; filename="report.html"',
            "Content-Security-Policy": "sandbox; default-src 'none'",
            "Cache-Control": "private, no-cache",
            "Set-Cookie": "taken=1",
          },
        }),
      );
    const { door, enter } = await handing(["html"], bytes);
    const { cookie } = await enter("ana");
    const response = await door(
      request("notes", "/__slice/files/f1/content", { cookie, headers: fetched }),
      "notes",
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Security-Policy")).toBe("sandbox; default-src 'none'");
    expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="report.html"');
    expect(response.headers.get("Cache-Control")).toBe("private, no-cache");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
    expect(response.headers.has("Set-Cookie")).toBe(false);
  });

  it("sends a made-up page from Files as a download in a sandbox, never as a page of the app", async () => {
    const made = await setup();
    await made.apps.publish(who("ana"), "notes", opening(["html"]));
    const stored = new Files({ records: new FileRecords(fixture.db), bytes: memoryBytes() });
    const opens = new FileOpens({ files: stored, records: new OpenRecords(fixture.db) });
    const door = createFrontDoor({
      db: fixture.db,
      loadState: () => made.repository.load(),
      version: (appId, version) => made.repository.version(appId, version),
      files: made.files,
      origin: launcher,
      handed: (sent, path, asking) => appFilesRequest(sent, path, asking, { opens }),
    });
    // Ana uploads a page to her Files and hands it to "notes", which she runs.
    const state = await made.repository.load();
    const ana = state.members.find((member) => member.id === "ana-member")!;
    const body = new TextEncoder().encode("<script>top.location='https://example.test'</script>");
    const started = await stored.start(ana, { name: "report.html", bytes: body.byteLength });
    await stored.piece(ana, started.upload, 1, body.buffer as ArrayBuffer);
    const report = await stored.done(ana, state, started.upload);
    await opens.hand(ana, state, report.id, "notes");

    const { cookie } = await made.enter("ana");
    const at = `/__slice/files/${report.id}/content`;
    const read = await door(request("notes", at, { cookie, headers: fetched }), "notes");
    expect(read.status).toBe(200);
    expect(await read.text()).toContain("<script>");
    expect(read.headers.get("Content-Security-Policy")).toBe(
      "sandbox; default-src 'none'; style-src 'unsafe-inline'",
    );
    expect(read.headers.get("Content-Security-Policy")).not.toContain("'self'");
    expect(read.headers.get("Content-Disposition")).toMatch(/^attachment; filename="report\.html"/);
    expect(read.headers.get("X-Content-Type-Options")).toBe("nosniff");
    // In a frame it is refused, on this site or any other; so is another app's fetch.
    const framed = { "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "iframe" };
    for (const site of ["same-origin", "same-site", "cross-site"]) {
      const response = await door(
        request("notes", at, { cookie, headers: { ...framed, "Sec-Fetch-Site": site } }),
        "notes",
      );
      expect([site, response.status]).toEqual([site, 403]);
      expect(await response.text()).not.toContain("<script>");
    }
    const other = await door(
      request("notes", at, { cookie, headers: { ...fetched, "Sec-Fetch-Site": "same-site" } }),
      "notes",
    );
    expect(other.status).toBe(403);
    // Max is on the app, and was handed nothing: he is answered as if there were no such file.
    const max = await made.enter("max");
    const none = await door(
      request("notes", at, { cookie: max.cookie, headers: fetched }),
      "notes",
    );
    expect(none.status).toBe(403);
    expect(await none.json()).toEqual({
      error: "A Slice admin has not said this app may open files.",
    });
  });
});
