import { buildApp } from "../app-shape/build";
import { MOST as ROWS } from "../app-shape/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { database } from "../../tests/database";
import { MAX_TOOLS } from "./app-tools";
import { FILE_LIMITS } from "../files/rules";
import { builderGuide, filesGuide, openGuide } from "./guide";
import { OPEN_LIMITS } from "./open";
import { LARGE, limits, MAX_BUNDLE_BYTES, MAX_FILES, MAX_GUIDE, readBundle } from "./publish";
import { APP_LIMIT } from "./rules";

const screens = builderGuide({ server: false });
const withServer = builderGuide({ server: true });
const asBundle = (starter: { path: string; text: string }[]) => ({
  name: "Starter",
  description: "A starting point.",
  guide: "# Starter",
  files: starter,
});

describe("the builder's guide", () => {
  it("tells the AI how to work with someone who has never built an app", () => {
    for (const step of [
      "Ask what problem",
      "who will use it",
      "preview",
      "smallest",
      // What the member's one-line message leaves to the guide.
      "One question at a time",
      "do not create another",
      "ask what to call it",
      "never straight to live",
      "call slice_app_files",
      "Share",
      "a viewer opens the app",
      "an editor can also change it",
      "cannot",
    ])
      expect(screens.guide).toContain(step);
  });

  it("says where a page reads the firm's positions and teams, with or without server code", () => {
    for (const server of [false, true]) {
      const { guide } = builderGuide({ server });
      for (const fact of ['"/__slice/organization"', "positionNames", "by name only"])
        expect(guide).toContain(fact);
    }
  });

  it("says where a page reads Slice's history, and when it is refused", () => {
    for (const server of [false, true]) {
      const { guide } = builderGuide({ server });
      for (const fact of [
        '"/__slice/history"',
        "/terms/Fall%202025",
        "no contact details",
        "403",
        'fetch("https://slice.internal/history/...")',
        "a Slice admin has chosen",
        "never to a page",
        '"picture"',
      ])
        expect(guide).toContain(fact);
    }
  });

  it("states the launcher's real limits", () => {
    for (const fact of [
      `${MAX_FILES} files`,
      `${MAX_BUNDLE_BYTES / (1024 * 1024)} MB`,
      `${LARGE.files} files`,
      `${LARGE.bundleBytes / (1024 * 1024)} MB`,
      `${MAX_GUIDE.toLocaleString("en-US")} characters`,
      `${APP_LIMIT} apps`,
    ])
      expect(screens.guide).toContain(fact);
  });

  it("says there is no saved data while server code is off, and explains how to save it when it is on", () => {
    expect(screens.guide).toContain("cannot save");
    expect(screens.guide).not.toContain("env.DB");
    expect(screens.guide).not.toContain("## Saving data in the shape");
    expect(screens).not.toHaveProperty("shapeListStarter");
    // A new app saves data in the shape; worker.js is explained for the apps that have one.
    for (const fact of [
      "## Saving data in the shape",
      'import { serve } from "@slice/server";',
      `up to ${ROWS.lists}, each in lower-case`,
      `up to ${ROWS.entries.toLocaleString("en-US")} entries`,
      'useData("tasks")',
      "Never decide in a screen who may do what",
      "worker.js",
      "env.DB",
      "X-Slice-Member-Id",
      "CREATE TABLE IF NOT EXISTS",
    ])
      expect(withServer.guide).toContain(fact);
    // The older starter is screens only now, with or without server code.
    expect(withServer.starter).toEqual(screens.starter);
    expect(withServer.starter.map((file) => file.path)).not.toContain("worker.js");
  });

  it("explains tools, and that they reach people at once, only once server code can answer them", () => {
    expect(screens.guide).not.toContain("/__slice/tools/");
    expect(withServer).not.toHaveProperty("starterTools");
    expect(withServer.guide).toContain('List them in app.json under "tools"');
    for (const fact of [
      "/__slice/tools/<name>",
      `up to ${MAX_TOOLS}`,
      "<app id>__<name>",
      "They reach people at once",
      "64 KB within 10 seconds",
      "Nobody reads them first",
    ])
      expect(withServer.guide).toContain(fact);
  });

  it("includes a recipe for sending a folder to an upload address", () => {
    expect(screens.guide).toContain("slice_app_upload");
    expect(screens.guide).toContain("curl");
  });

  it("stays small enough to hand over in one tool result", () => {
    expect(JSON.stringify(withServer).length).toBeLessThan(40_000);
  });
});

describe("the app shape, as an AI is told it", () => {
  it("leads a new app to the shape, and keeps the older way for apps that exist", () => {
    for (const told of [screens, withServer]) {
      expect(told.guide).toContain("## The app shape: how a new app is written");
      expect(told.guide).toContain('Import only "react", "@slice/kit" and the app\'s own files.');
      expect(told.guide).toContain("ending included");
      expect(told.guide).toContain("## An app from before the shape");
      expect(told.guide.indexOf("## The app shape")).toBeLessThan(
        told.guide.indexOf("## An app from before the shape"),
      );
    }
    // Saving data is part of the shape, so nothing sends a new app to the older way.
    expect(withServer.guide.indexOf("## Saving data in the shape")).toBeLessThan(
      withServer.guide.indexOf("## An app from before the shape"),
    );
    for (const told of [screens, withServer]) expect(told.guide).not.toContain("the older way");
  });

  it("names everything the kit exports, so an AI uses what is there", async () => {
    const kit = await import("../app-shape/kit/index");
    for (const name of Object.keys(kit))
      // An app calls neither: Slice OS's own entries start it.
      if (name !== "start" && name !== "startOpen")
        expect(screens.guide, name).toMatch(new RegExp(`\\b${name}\\b`));
  });

  it("hands over a starter in the shape that Slice OS builds as it stands", () => {
    const built = buildApp(screens.shapeStarter, limits(false));
    expect(built.screens).toEqual(["home", "about"]);
    expect(built.built.map((file) => file.path)).toContain("icon.svg");
    expect(withServer.shapeStarter).toEqual(screens.shapeStarter);
    // It uses only what the guide says an app has.
    // (An SVG names its own format with an address; nothing is loaded from it.)
    for (const file of screens.shapeStarter.filter((item) => item.path !== "icon.svg"))
      expect(file.text).not.toMatch(/https?:\/\//);
  });
});

describe("screens for people outside Slice, as an AI is told them", () => {
  const told = openGuide({ enabled: true, server: true });

  it("points to them from the guide only where they can be built, and stays within one tool result", () => {
    const pointed = builderGuide({ server: true, open: true });
    expect(pointed.guide).toContain("## Screens for people outside Slice");
    expect(pointed.guide).toContain('{ "about": "open" }');
    expect(pointed.guide.indexOf("## Screens for people outside Slice")).toBeLessThan(
      pointed.guide.indexOf("## An app from before the shape"),
    );
    expect(JSON.stringify(pointed).length).toBeLessThan(40_000);
    for (const silent of [withServer, screens, builderGuide({ server: false, open: true })])
      expect(silent.guide).not.toContain("people outside Slice");
    expect(told.length).toBeLessThan(12_000);
  });

  it("says where open screens and their addresses go, and never has an app start them itself", () => {
    for (const fact of [
      "open/sign-up.tsx",
      "/open/sign-up",
      "open/home.tsx",
      "/api/open/",
      '"POST /api/open/sign-ups"',
      'fetch("/api/open/sign-ups"',
      "X-Slice-Outside",
      '{ id: "outside"',
      "This list is for members.",
      "open/app.css",
    ])
      expect(told, fact).toContain(fact);
    expect(told).not.toContain("startOpen");
    expect(pointedNowhere(told)).toBe(true);
  });

  it("states the limits from the code's own", () => {
    for (const fact of [
      `${OPEN_LIMITS.bodyBytes / 1024} KB`,
      `${OPEN_LIMITS.changesAMinute} changes a minute`,
      `${OPEN_LIMITS.readsAMinute} reads a minute`,
      `${OPEN_LIMITS.changesADay.toLocaleString("en-US")} changes a day`,
      "429",
    ])
      expect(told, fact).toContain(fact);
  });

  it("carries what an open page should say, and that a Slice admin has to open the app", () => {
    for (const instruction of [
      "who is collecting what and why",
      "no more than the purpose needs",
      "Never ask for a password",
      "Keep what the person typed",
      "an ID that cannot be guessed",
      "a Slice admin has to open the app",
    ])
      expect(told, instruction).toContain(instruction);
  });

  it("gives an example that Slice OS builds as it stands, with an open screen and its route", () => {
    const files = [
      ...told.matchAll(/^(open\/[a-z-]+\.tsx|server\.ts):\n\n```\n([\s\S]*?)\n```/gm),
    ].map((found) => ({ path: found[1], text: found[2] }));
    expect(files.map((file) => file.path)).toEqual(["open/sign-up.tsx", "server.ts"]);
    const built = buildApp([...screens.shapeStarter, ...files], {
      ...limits(false),
      server: true,
    });
    expect(built.openScreens).toEqual(["sign-up"]);
    expect(built.built.map((file) => file.path)).toContain("open/index.html");
  });

  it("says so, and how nothing is open, where open pages are switched off or there is no server code", () => {
    for (const off of [
      openGuide({ enabled: false, server: true }),
      openGuide({ enabled: true, server: false }),
    ]) {
      expect(off).toContain("cannot have screens for people outside Slice yet");
      expect(off).not.toContain("open/sign-up.tsx");
      expect(off.length).toBeLessThan(600);
    }
  });
});

describe("opening a person's files, as an AI is told it", () => {
  const told = filesGuide({ enabled: true });

  it("is pointed to from the kit's own list where it is on, and the guide stays within one tool result", () => {
    const pointed = builderGuide({ server: true, open: true, files: true });
    expect(pointed.guide).toContain('call slice_app_guide again with { "about": "files" }');
    expect(JSON.stringify(pointed).length).toBeLessThan(40_000);
    // Where it is off, the guide names useFile only to say it is not there to use.
    for (const silent of [screens, withServer, builderGuide({ server: true, open: true })]) {
      expect(silent.guide).toMatch(/useFile\(\):[^\n]*not switched on yet, so do not use it/);
      expect(silent.guide).not.toContain('"about": "files"');
    }
    expect(told.length).toBeLessThan(12_000);
  });

  it("says how a file reaches an app, and that an app cannot go looking for one", () => {
    for (const fact of [
      "# Opening a person's files",
      // What "opens" in app.json is.
      '"opens": ["txt", "md"]',
      `up to ${FILE_LIMITS.openEndings} endings`,
      "Open with",
      // Only a file a person chose, or one the app made; never a list.
      "only a file a person chose in Files, or one the app itself made",
      "It cannot list a person's files",
      "do not build a file picker",
      // Other members are offered it only once a Slice admin agrees.
      "only once a Slice admin agrees",
      "the member must ask a Slice admin",
      `${FILE_LIMITS.openDays} days`,
      // Opened from its own tile, an app has no file and makes one.
      "opened from its own tile has no file",
    ])
      expect(told, fact).toContain(fact);
  });

  it("says what useFile gives a screen", () => {
    for (const fact of [
      "useFile()",
      "{ file, loading, error, canSave, read(), save(body), saveCopy(name, body) }",
      "{ id, name, kind, bytes, version, role }",
      "ArrayBuffer",
      "{ saved: true, file }",
      "{ saved: false, keepCopy(), giveUp() }",
      "canSave",
      "saveCopy(name, body) makes a new file of the person's own",
      "1 GB",
      "5 GB",
    ])
      expect(told, fact).toContain(fact);
  });

  it("carries the three rules for an app that saves people's files", () => {
    for (const rule of [
      // An ordinary file that opens outside Slice.
      "an ordinary file that opens outside Slice",
      // What it did not fully understand is saved as a copy, never over the original.
      "only when the app understood everything in it",
      "with saveCopy, never over the original",
      // Saving is the person's act.
      "Saving is the person's act",
      "never on a timer",
      `one of the ${FILE_LIMITS.versions} versions Files keeps`,
    ])
      expect(told, rule).toContain(rule);
    expect(pointedNowhere(told)).toBe(true);
  });

  it("gives an example that Slice OS builds as it stands, as an app that opens what it says", () => {
    const [, screen] = /^screens\/home\.tsx:\n\n```\n([\s\S]*?)\n```/m.exec(told) ?? [];
    expect(screen).toContain("useFile()");
    const [, opens] = /"opens": (\[[^\]]*\])/.exec(told) ?? [];
    const built = buildApp(
      screens.shapeStarter.map((file) =>
        file.path === "screens/home.tsx"
          ? { ...file, text: screen }
          : file.path === "app.json"
            ? {
                ...file,
                text: JSON.stringify({ ...JSON.parse(file.text), opens: JSON.parse(opens) }),
              }
            : file,
      ),
      limits(false),
    );
    expect(built.opens).toEqual(["txt", "md"]);
    expect(built.screens).toEqual(["home", "about"]);
  });

  it("says so, and to build nothing that opens files, where Open with is switched off", () => {
    const off = filesGuide({ enabled: false });
    expect(off).toContain("An app cannot open a person's files yet");
    expect(off).not.toContain("screens/home.tsx");
    expect(off.length).toBeLessThan(600);
  });
});

/** True when the text sends an AI to nothing the app cannot load. */
const pointedNowhere = (text: string) =>
  !/https?:\/\//.test(text.replaceAll("https://<app id>.", ""));

describe("the starter app", () => {
  it("is something the launcher accepts as it stands", () => {
    const read = readBundle(asBundle(screens.starter));
    expect(read.files.map((file) => file.path)).toContain("index.html");
    expect(read.server).toBeNull();
  });

  it("loads nothing from other sites and uses no inline event handlers", () => {
    for (const file of screens.starter) {
      // An SVG picture names its kind with an address; nothing is loaded from it.
      const text = file.text.replace('xmlns="http://www.w3.org/2000/svg"', "");
      expect(text).not.toMatch(/https?:\/\//);
      expect(file.text).not.toMatch(/\son[a-z]+=/);
    }
  });
});

describe("the list starter, built by Slice OS and run against a real database", () => {
  let fixture: Awaited<ReturnType<typeof database>>;
  let worker: { fetch(request: Request, env: { DB: unknown }): Promise<Response> };
  const built = buildApp(withServer.shapeListStarter!, { ...limits(false), server: true });
  beforeAll(async () => {
    fixture = await database();
    worker = (
      await import(
        /* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(built.server!).toString("base64")}`
      )
    ).default;
  }, 30_000);
  afterAll(async () => {
    await fixture?.runtime.dispose();
  });
  const call = (
    who: { id: string; name: string; manager?: boolean },
    path: string,
    init: { method?: string; body?: unknown } = {},
  ) =>
    worker.fetch(
      new Request(`https://starter.slice.example${path}`, {
        method: init.method ?? "GET",
        headers: {
          "X-Slice-Member-Id": who.id,
          "X-Slice-Member-Name": encodeURIComponent(who.name),
          "X-Slice-Manager": String(who.manager === true),
          "X-Slice-Powers": "",
          "Content-Type": "application/json",
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      }),
      { DB: fixture.db },
    );
  const ana = { id: "ana", name: "Ana Núñez" };
  const max = { id: "max", name: "Max" };
  type Item = { id: number; title: string; done: boolean; by: { name: string } };

  it("is an app Slice OS builds as it stands, with its tools and nothing loaded from elsewhere", () => {
    expect(built.screens).toEqual(["home", "about"]);
    expect(built.tools.map((tool) => tool.name)).toEqual(["add_item", "list_items"]);
    for (const file of withServer.shapeListStarter!.filter((item) => item.path !== "icon.svg"))
      expect(file.text).not.toMatch(/https?:\/\//);
  });

  it("starts empty, keeps what people add, and says who added it", async () => {
    expect(await (await call(ana, "/api/data/items")).json()).toEqual({
      rows: [],
      more: false,
      can: { add: true },
    });
    expect(
      (await call(ana, "/api/data/items", { method: "POST", body: { title: "  Buy milk  " } }))
        .status,
    ).toBe(201);
    const listed = (await (await call(max, "/api/data/items")).json()) as { rows: Item[] };
    expect(listed.rows).toMatchObject([
      { title: "Buy milk", done: false, by: { name: "Ana Núñez" } },
    ]);
  });

  it("refuses an item with no title, in words a person is shown", async () => {
    const refused = await call(ana, "/api/data/items", { method: "POST", body: { title: " " } });
    expect([refused.status, await refused.json()]).toEqual([400, { error: 'Fill in "title".' }]);
  });

  it("lets only the person who added an item, or someone who runs the app, change or remove it", async () => {
    const added = (await (
      await call(ana, "/api/data/items", { method: "POST", body: { title: "Ana's" } })
    ).json()) as { row: Item };
    const at = `/api/data/items/${added.row.id}`;
    expect((await call(max, at, { method: "PATCH", body: { done: true } })).status).toBe(403);
    expect((await call(max, at, { method: "DELETE" })).status).toBe(403);
    expect((await call(ana, at, { method: "PATCH", body: { done: true } })).status).toBe(200);
    expect((await call({ ...max, manager: true }, at, { method: "DELETE" })).status).toBe(200);
    expect((await call(ana, at, { method: "DELETE" })).status).toBe(404);
  });

  it("answers its tools the way the launcher calls them, under the same rules", async () => {
    const tool = (who: { id: string; name: string }, name: string, input: unknown) =>
      call(who, `/__slice/tools/${name}`, { method: "POST", body: input });
    const added = await tool(max, "add_item", { title: "  From Max's AI  " });
    expect(added.status).toBe(200);
    expect(await added.json()).toMatchObject({
      added: { title: "From Max's AI", by: { id: "max", name: "Max" } },
    });
    const listed = (await (await tool(ana, "list_items", {})).json()) as { items: Item[] };
    expect(listed.items[0]).toMatchObject({ title: "From Max's AI", by: { name: "Max" } });
    // The screen sees what the tool added: one list, one set of rules.
    const page = (await (await call(ana, "/api/data/items")).json()) as { rows: Item[] };
    expect(page.rows[0].title).toBe("From Max's AI");
    // A refusal in words the AI is shown.
    const refused = await tool(max, "add_item", { title: " " });
    expect([refused.status, await refused.json()]).toEqual([400, { error: 'Fill in "title".' }]);
    // Tools are called with POST, and only the ones server.ts answers.
    expect((await call(ana, "/__slice/tools/list_items")).status).toBe(405);
    expect((await tool(ana, "drop_items", {})).status).toBe(404);
  });

  it("answers 404 for an address it does not know", async () => {
    expect((await call(ana, "/api/other")).status).toBe(404);
  });
});

describe("the guide's open sign-up example, built by Slice OS and run against a real database", () => {
  let fixture: Awaited<ReturnType<typeof database>>;
  let worker: { fetch(request: Request, env: { DB: unknown }): Promise<Response> };
  const told = openGuide({ enabled: true, server: true });
  const server = /^server\.ts:\n\n```\n([\s\S]*?)\n```/m.exec(told)![1];
  const built = buildApp([...screens.shapeStarter, { path: "server.ts", text: server }], {
    ...limits(false),
    server: true,
  });
  beforeAll(async () => {
    fixture = await database();
    worker = (
      await import(
        /* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(built.server!).toString("base64")}`
      )
    ).default;
  }, 30_000);
  afterAll(async () => {
    await fixture?.runtime.dispose();
  });
  const send = (path: string, headers: Record<string, string>, body?: unknown) =>
    worker.fetch(
      new Request(`https://info-night.slice.example${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      { DB: fixture.db },
    );
  const outside = { "X-Slice-Outside": "true" };
  const member = (manager: boolean) => ({
    "X-Slice-Member-Id": manager ? "lea" : "max",
    "X-Slice-Member-Name": manager ? "Lea%20Example" : "Max%20Example",
    "X-Slice-Manager": String(manager),
  });

  it("keeps what someone outside Slice sends, for the people who run the app and nobody else", async () => {
    const sent = await send("/api/open/sign-ups", outside, {
      name: "Sam Example",
      email: "sam@example.test",
    });
    expect([sent.status, await sent.json()]).toEqual([200, { ok: true }]);
    const read = await send("/api/data/sign_ups", member(true));
    expect(((await read.json()) as { rows: unknown[] }).rows).toEqual([
      expect.objectContaining({
        name: "Sam Example",
        email: "sam@example.test",
        by: { id: "outside", name: "" },
      }),
    ]);
    expect((await send("/api/data/sign_ups", member(false))).status).toBe(403);
    expect((await send("/api/data/sign_ups", outside)).status).toBe(403);
  });

  it("refuses what is not a sign-up, in words the page shows", async () => {
    const noEmail = await send("/api/open/sign-ups", outside, { name: "Sam Example" });
    expect([noEmail.status, await noEmail.json()]).toEqual([
      400,
      { error: "Write an email address." },
    ]);
    const noName = await send("/api/open/sign-ups", outside, { email: "sam@example.test" });
    expect(noName.status).toBe(400);
    expect(((await noName.json()) as { error: string }).error).toContain("name");
  });
});
