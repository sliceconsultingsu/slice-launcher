import { buildApp } from "../app-shape/build";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { database } from "../../tests/database";
import { MAX_TOOLS } from "./app-tools";
import { builderGuide } from "./guide";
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

  it("says there is no saved data while server code is off, and explains worker.js when it is on", () => {
    expect(screens.guide).toContain("cannot save");
    expect(screens.guide).not.toContain("env.DB");
    expect(screens.starter.map((file) => file.path)).not.toContain("worker.js");
    for (const fact of ["worker.js", "env.DB", "X-Slice-Member-Id", "CREATE TABLE IF NOT EXISTS"])
      expect(withServer.guide).toContain(fact);
    expect(withServer.starter.map((file) => file.path)).toContain("worker.js");
  });

  it("explains tools, and the owner's OK, only once server code can answer them", () => {
    expect(screens.guide).not.toContain("/__slice/tools/");
    expect(screens).not.toHaveProperty("starterTools");
    for (const fact of [
      "/__slice/tools/<name>",
      `up to ${MAX_TOOLS}`,
      "<app id>__<name>",
      "A Slice admin has to agree first",
      "64 KB within 10 seconds",
      "You cannot approve tools for them",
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
    // While an app in the shape cannot save data, an AI is sent the older way for one that must.
    expect(withServer.guide).toContain("build it the older way, below");
    expect(screens.guide).not.toContain("build it the older way");
  });

  it("names everything the kit exports, so an AI uses what is there", async () => {
    const kit = await import("../app-shape/kit/index");
    for (const name of Object.keys(kit))
      if (name !== "start") expect(screens.guide, name).toMatch(new RegExp(`\\b${name}\\b`));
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

describe("the starter app", () => {
  it("is something the launcher accepts as it stands, with and without server code", () => {
    expect(readBundle(asBundle(screens.starter)).files.map((file) => file.path)).toContain(
      "index.html",
    );
    const read = readBundle(asBundle(withServer.starter), { server: true });
    expect(read.server).toContain("export default");
    expect(read.files.map((file) => file.path)).not.toContain("worker.js");
    // Its tools are accepted as they stand too, and each one is answered by its worker.js.
    const tools = readBundle(
      { ...asBundle(withServer.starter), tools: withServer.starterTools },
      { server: true },
    ).tools;
    expect(tools.map((tool) => tool.name)).toEqual(["add_item", "list_items"]);
    for (const tool of tools) expect(read.server).toContain(`"/__slice/tools/${tool.name}"`);
  });

  it("loads nothing from other sites and uses no inline event handlers", () => {
    for (const file of withServer.starter) {
      // An SVG picture names its kind with an address; nothing is loaded from it.
      const text = file.text.replace('xmlns="http://www.w3.org/2000/svg"', "");
      expect(text).not.toMatch(/https?:\/\//);
      expect(file.text).not.toMatch(/\son[a-z]+=/);
    }
  });
});

describe("the starter's server code, run against a real database", () => {
  let fixture: Awaited<ReturnType<typeof database>>;
  let worker: { fetch(request: Request, env: { DB: unknown }): Promise<Response> };
  beforeAll(async () => {
    fixture = await database();
    const source = withServer.starter.find((file) => file.path === "worker.js")!.text;
    worker = (
      await import(
        /* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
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

  it("starts empty, keeps what people add, and says who added it", async () => {
    expect(await (await call(ana, "/api/items")).json()).toMatchObject({ items: [] });
    expect(
      (await call(ana, "/api/items", { method: "POST", body: { title: "  Buy milk  " } })).status,
    ).toBe(201);
    const listed = (await (await call(max, "/api/items")).json()) as {
      items: { id: number; title: string; added_by_name: string }[];
    };
    expect(listed.items).toMatchObject([{ title: "Buy milk", added_by_name: "Ana Núñez" }]);
  });

  it("refuses an item with no title", async () => {
    expect((await call(ana, "/api/items", { method: "POST", body: { title: " " } })).status).toBe(
      400,
    );
    expect((await call(ana, "/api/items", { method: "POST", body: "nonsense" })).status).toBe(400);
  });

  it("lets only the person who added an item, or someone who runs the app, remove it", async () => {
    await call(ana, "/api/items", { method: "POST", body: { title: "Ana's" } });
    const { items } = (await (await call(ana, "/api/items")).json()) as {
      items: { id: number; title: string }[];
    };
    const id = items.find((item) => item.title === "Ana's")!.id;
    expect((await call(max, `/api/items/${id}`, { method: "DELETE" })).status).toBe(403);
    expect(
      (await call({ ...max, manager: true }, `/api/items/${id}`, { method: "DELETE" })).status,
    ).toBe(200);
    expect((await call(ana, `/api/items/${id}`, { method: "DELETE" })).status).toBe(404);
  });

  it("answers its tools the way the launcher calls them", async () => {
    const tool = (who: { id: string; name: string }, name: string, input: unknown) =>
      call(who, `/__slice/tools/${name}`, { method: "POST", body: input });
    const added = await tool(max, "add_item", { title: "  From Max's AI  " });
    expect(added.status).toBe(200);
    expect(await added.json()).toEqual({ added: "From Max's AI" });
    const listed = (await (await tool(ana, "list_items", {})).json()) as {
      items: { title: string; added_by_name: string }[];
    };
    expect(listed.items[0]).toMatchObject({ title: "From Max's AI", added_by_name: "Max" });
    // The page sees what the tool added: one list, one set of rules.
    const page = (await (await call(ana, "/api/items")).json()) as { items: { title: string }[] };
    expect(page.items[0].title).toBe("From Max's AI");
    // A refusal in words the AI is shown.
    const refused = await tool(max, "add_item", { title: " " });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: "Give the item a title." });
    // Tools are called with POST; anything else is not a tool call.
    expect((await call(ana, "/__slice/tools/list_items")).status).toBe(404);
    expect((await tool(ana, "drop_items", {})).status).toBe(404);
  });

  it("answers 404 for an address it does not know", async () => {
    expect((await call(ana, "/api/other")).status).toBe(404);
  });
});
