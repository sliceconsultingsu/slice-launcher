import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { database } from "../../../tests/database";
import { MOST, may, reading, refuse, serve, type Config, type Database, type Me } from "./index";

const ana = { id: "ana", name: "Ana Núñez" };
const max = { id: "max", name: "Max Example" };
const lead = { id: "lea", name: "Lea Example", manager: true };
const approver = { id: "pat", name: "Pat Example", powers: ["approve"] };

type Who = { id: string; name: string; manager?: boolean; powers?: string[] };
type Row = Record<string, unknown> & { id: number; can: { change: boolean; remove: boolean } };

const tasks: Config = {
  data: {
    tasks: {
      fields: {
        title: "text",
        notes: "long?",
        points: "number?",
        done: "boolean",
        due: "date?",
        owner: "member?",
        stage: ["open", "closed"],
      },
    },
    // Each person's own, which only they and the people who run the app see.
    answers: { fields: { answer: "text" }, see: "own" },
    // Kept by the people who run the app; changed by someone given a power.
    decisions: {
      fields: { decision: "text" },
      see: "managers",
      add: { power: "approve" },
      change: { power: "approve" },
      remove: "managers",
    },
  },
  tools: {
    count_tasks: async (_input, { data }) => ({ tasks: (await data.tasks.list()).rows.length }),
    echo: (input, { me }) => ({ input, me }),
    nothing: () => undefined,
    words: () => "plain",
    refuses: () => {
      throw refuse(403, "Only the lead can do that.");
    },
    breaks: () => {
      throw new Error("a secret detail");
    },
  },
  api: {
    "GET /api/summary": async ({ data, me }) => ({
      mine: (await data.tasks.list()).rows.filter((row) => row.by.id === me.id).length,
    }),
    "POST /api/tasks/:id/close": async ({ data, params, body }) => ({
      row: await data.tasks.change(Number(params.id), { stage: "closed" }),
      body,
    }),
    "GET /api/file": () => new Response("as it is", { status: 203 }),
    "DELETE /api/nothing": () => undefined,
    "GET /api/raw": async ({ db }) => ({
      lists: (await db.prepare("SELECT DISTINCT list FROM slice_entries ORDER BY list").all())
        .results,
    }),
  },
};

describe("what server.ts says, checked", () => {
  it("reads lists, their rules, tools and addresses", () => {
    const read = reading(tasks);
    expect([...read.lists.keys()]).toEqual(["tasks", "answers", "decisions"]);
    expect(read.lists.get("tasks")).toMatchObject({
      see: "everyone",
      add: "everyone",
      change: "own",
      remove: "own",
    });
    expect(read.lists.get("tasks")!.fields.get("stage")).toEqual({
      kind: "choice",
      optional: false,
      choices: ["open", "closed"],
    });
    expect(read.lists.get("tasks")!.fields.get("notes")).toMatchObject({
      kind: "long",
      optional: true,
    });
    expect(read.lists.get("decisions")!.add).toEqual({ power: "approve" });
    expect([...read.tools.keys()]).toContain("count_tasks");
    expect(read.routes.map((route) => route.method)).toContain("POST");
    expect(reading({})).toMatchObject({ routes: [] });
  });

  it("refuses what it cannot keep, saying what to write", () => {
    const refused = (config: unknown) => {
      try {
        reading(config);
      } catch (error) {
        return (error as Error).message;
      }
      return null;
    };
    const list = (kept: unknown) => refused({ data: { tasks: kept } });
    expect(refused(null)).toContain("serve({ data: { ... } })");
    expect(refused({ lists: {} })).toContain('not "lists"');
    expect(refused({ data: [] })).toContain('"data" is an object');
    expect(
      refused({
        data: Object.fromEntries(
          Array.from({ length: MOST.lists + 1 }, (_, at) => [
            `list${at}`,
            { fields: { a: "text" } },
          ]),
        ),
      }),
    ).toContain(`up to ${MOST.lists} lists`);
    expect(refused({ data: { Tasks: { fields: { a: "text" } } } })).toContain("lower-case");
    expect(list({})).toContain('a list has "fields"');
    expect(list({ fields: {} })).toContain('a list has "fields"');
    expect(
      list({
        fields: Object.fromEntries(
          Array.from({ length: MOST.fields + 1 }, (_, at) => [`f${at}`, "text"]),
        ),
      }),
    ).toContain(`up to ${MOST.fields} fields`);
    expect(list({ fields: { a: "text" }, rules: {} })).toContain('not "rules"');
    for (const name of ["id", "by", "at", "changed", "can", "Title", "1st"])
      expect(list({ fields: { [name]: "text" } })).toContain("cannot be a field's name");
    expect(list({ fields: { a: "string" } })).toContain('a field is one of "text"');
    expect(list({ fields: { a: 5 } })).toContain('a field is one of "text"');
    expect(list({ fields: { a: [] } })).toContain("a choice is a list");
    expect(list({ fields: { a: ["ok", ""] } })).toContain("a choice is a list");
    expect(list({ fields: { a: "text" }, see: "nobody" })).toContain('"tasks", "see"');
    expect(list({ fields: { a: "text" }, add: { power: "" } })).toContain('"tasks", "add"');
    expect(refused({ tools: [] })).toContain('"tools" is an object');
    expect(refused({ tools: { find: "x" } })).toContain('"find" is not a function');
    expect(refused({ api: [] })).toContain('"api" is an object');
    for (const at of [
      "GET /summary",
      "FETCH /api/x",
      "GET /api/x extra",
      "GET",
      "GET /api/data",
      "POST /api/data/tasks",
    ])
      expect(refused({ api: { [at]: () => ({}) } })).toContain("is not an address");
    expect(refused({ api: { "GET /api/x": "no" } })).toContain("is not an address");
  });

  it("says who may, under each rule", () => {
    const me = (who: Who): Me => ({ manager: false, powers: [], ...who });
    expect(may("everyone", me(ana))).toBe(true);
    expect(may("managers", me(ana))).toBe(false);
    expect(may("managers", me(lead))).toBe(true);
    expect(may("own", me(ana))).toBe(true);
    expect(may("own", me(ana), "ana")).toBe(true);
    expect(may("own", me(ana), "max")).toBe(false);
    expect(may("own", me(lead), "max")).toBe(true);
    expect(may({ power: "approve" }, me(ana))).toBe(false);
    expect(may({ power: "approve" }, me(approver))).toBe(true);
  });
});

describe("an app's server code, run against a real database", () => {
  let fixture: Awaited<ReturnType<typeof database>>;
  const worker = serve(tasks);
  beforeAll(async () => {
    fixture = await database();
  }, 30_000);
  afterAll(async () => {
    await fixture?.runtime.dispose();
  });
  const call = async (
    who: Who | null,
    path: string,
    init: { method?: string; body?: unknown; raw?: string } = {},
    served = worker,
  ) => {
    const response = await served.fetch(
      new Request(`https://tasks.slice.example${path}`, {
        method: init.method ?? "GET",
        headers: {
          ...(who
            ? {
                "X-Slice-Member-Id": who.id,
                "X-Slice-Member-Name": encodeURIComponent(who.name),
                "X-Slice-Manager": String(who.manager === true),
                "X-Slice-Powers": (who.powers ?? []).join(","),
              }
            : {}),
          "Content-Type": "application/json",
        },
        body: init.raw ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
      }),
      { DB: fixture.db as unknown as Database },
    );
    return {
      status: response.status,
      body: (await response.json().catch(() => null)) as Record<string, unknown>,
    };
  };
  const post = (who: Who, path: string, body: unknown) => call(who, path, { method: "POST", body });
  const patch = (who: Who, path: string, body: unknown) =>
    call(who, path, { method: "PATCH", body });
  const remove = (who: Who, path: string) => call(who, path, { method: "DELETE" });

  it("starts empty and says whether the person may add", async () => {
    expect(await call(ana, "/api/data/tasks")).toEqual({
      status: 200,
      body: { rows: [], more: false, can: { add: true } },
    });
    expect((await call(ana, "/api/data/decisions")).status).toBe(403);
    expect((await call(lead, "/api/data/decisions")).body).toMatchObject({ can: { add: true } });
  });

  it("keeps what people add, says who added it, and checks every field", async () => {
    const added = await post(ana, "/api/data/tasks", {
      title: "  Write the memo  ",
      notes: "",
      points: 3,
      due: "2026-12-31",
      owner: "max",
      stage: "open",
    });
    expect(added.status).toBe(201);
    expect(added.body.row).toMatchObject({
      id: 1,
      title: "Write the memo",
      notes: null,
      points: 3,
      done: false,
      due: "2026-12-31",
      owner: "max",
      stage: "open",
      by: { id: "ana", name: "Ana Núñez" },
      changed: null,
      can: { change: true, remove: true },
    });
    expect(String((added.body.row as Row).at)).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const refused = async (body: unknown) => {
      const answer = await post(ana, "/api/data/tasks", body);
      expect(answer.status).toBe(400);
      return answer.body.error;
    };
    const whole = { title: "A task", stage: "open" };
    expect(await refused(null)).toBe("Send the fields as a JSON object.");
    expect(await refused([])).toBe("Send the fields as a JSON object.");
    expect(await refused({ ...whole, color: "red" })).toContain(
      '"color" is not a field of "tasks"',
    );
    expect(await refused({ stage: "open" })).toBe('Fill in "title".');
    expect(await refused({ ...whole, title: "   " })).toBe('Fill in "title".');
    expect(await refused({ ...whole, title: 5 })).toBe('"title" is text.');
    expect(await refused({ ...whole, title: "x".repeat(MOST.text + 1) })).toBe(
      '"title" can be up to 500 characters.',
    );
    expect(await refused({ ...whole, notes: "x".repeat(MOST.long + 1) })).toBe(
      '"notes" can be up to 20,000 characters.',
    );
    expect(await refused({ ...whole, owner: "x".repeat(81) })).toBe(
      '"owner" can be up to 80 characters.',
    );
    expect(await refused({ ...whole, points: "3" })).toBe('"points" is a number.');
    expect(await refused({ ...whole, done: "yes" })).toBe('"done" is true or false.');
    expect(await refused({ ...whole, due: "next week" })).toBe(
      '"due" is a date, written as 2026-12-31.',
    );
    expect(await refused({ ...whole, due: "2026-02-30" })).toBe(
      '"due" is a date, written as 2026-12-31.',
    );
    expect(await refused({ ...whole, stage: "later" })).toBe('"stage" is one of: open, closed.');
    expect(await refused({ title: "No stage" })).toBe('Fill in "stage".');
    expect((await post(ana, "/api/data/tasks", { ...whole, notes: "   " })).body.row).toMatchObject(
      {
        notes: null,
      },
    );
  });

  it("lets the person who added an entry change and remove it, and the app's owners and editors", async () => {
    const mine = await post(max, "/api/data/tasks", { title: "Max's task", stage: "open" });
    const id = (mine.body.row as Row).id;
    // Someone else is shown it, and is told they cannot change it.
    const seen = (await call(ana, `/api/data/tasks/${id}`)).body.row as Row;
    expect(seen.can).toEqual({ change: false, remove: false });
    expect(await patch(ana, `/api/data/tasks/${id}`, { done: true })).toEqual({
      status: 403,
      body: {
        error: "Only the person who added this, or an owner or editor of the app, can change it.",
      },
    });
    expect((await remove(ana, `/api/data/tasks/${id}`)).body.error).toBe(
      "Only the person who added this, or an owner or editor of the app, can remove it.",
    );
    // A change sends only what changes. The rest stays.
    const changed = await patch(max, `/api/data/tasks/${id}`, { done: true, points: 2 });
    expect(changed.body.row).toMatchObject({ title: "Max's task", done: true, points: 2 });
    expect((changed.body.row as Row).changed).toMatch(/^\d{4}-/);
    expect((await patch(max, `/api/data/tasks/${id}`, { title: "" })).body.error).toBe(
      'Fill in "title".',
    );
    expect((await patch(max, `/api/data/tasks/${id}`, { other: 1 })).status).toBe(400);
    // Someone who runs the app may always.
    expect(
      (await patch(lead, `/api/data/tasks/${id}`, { stage: "closed" })).body.row,
    ).toMatchObject({ stage: "closed", done: true, by: { id: "max" } });
    expect(await remove(lead, `/api/data/tasks/${id}`)).toEqual({
      status: 200,
      body: { ok: true },
    });
    expect((await call(max, `/api/data/tasks/${id}`)).status).toBe(404);
    expect((await patch(max, `/api/data/tasks/${id}`, { done: false })).status).toBe(404);
    expect((await remove(max, `/api/data/tasks/${id}`)).status).toBe(404);
    expect((await call(max, "/api/data/tasks/abc")).status).toBe(404);
    expect((await call(max, "/api/data/tasks/1.5")).status).toBe(404);
  });

  it("shows a list that is each person's own to them and to the people who run the app", async () => {
    await post(ana, "/api/data/answers", { answer: "Ana's" });
    const maxs = (await post(max, "/api/data/answers", { answer: "Max's" })).body.row as Row;
    const shown = async (who: Who) =>
      ((await call(who, "/api/data/answers")).body.rows as Row[]).map((row) => row.answer);
    expect(await shown(ana)).toEqual(["Ana's"]);
    expect(await shown(max)).toEqual(["Max's"]);
    expect(await shown(lead)).toEqual(["Max's", "Ana's"]);
    // Another person's entry is, to them, not there.
    expect((await call(ana, `/api/data/answers/${maxs.id}`)).status).toBe(404);
    expect((await patch(ana, `/api/data/answers/${maxs.id}`, { answer: "x" })).status).toBe(404);
    expect((await remove(ana, `/api/data/answers/${maxs.id}`)).status).toBe(404);
  });

  it("keeps a list to the people who run the app, and to the people given a power", async () => {
    expect(await post(ana, "/api/data/decisions", { decision: "No" })).toEqual({
      status: 403,
      body: { error: 'Only someone given "approve" on this app can add to this.' },
    });
    const made = (await post(approver, "/api/data/decisions", { decision: "Go" })).body.row as Row;
    expect(made.can).toEqual({ change: true, remove: false });
    // Given the power to add and change, and still not shown the list or allowed to remove.
    expect((await call(approver, "/api/data/decisions")).body.error).toBe(
      "Only an owner or editor of the app can see this.",
    );
    expect((await call(approver, `/api/data/decisions/${made.id}`)).status).toBe(404);
    expect((await call(lead, `/api/data/decisions/${made.id}`)).body.row).toMatchObject({
      decision: "Go",
    });
    expect((await remove(lead, `/api/data/decisions/${made.id}`)).status).toBe(200);
  });

  it("gives a long list a page at a time, newest first", async () => {
    const long = serve({ data: { notes: { fields: { text: "text" } } } });
    for (let at = 1; at <= 5; at += 1)
      await call(ana, "/api/data/notes", { method: "POST", body: { text: `Note ${at}` } }, long);
    const read = (await long.fetch(
      new Request("https://tasks.slice.example/api/tools", {
        headers: { "X-Slice-Member-Id": "a" },
      }),
      { DB: fixture.db as unknown as Database },
    )) as Response;
    expect(read.status).toBe(404);
    // The list itself, two at a time, through what a tool or an address of the app's is given.
    const paged = serve({
      data: { notes: { fields: { text: "text" } } },
      api: {
        "GET /api/page/:before": async ({ data, params }) =>
          data.notes.list({ limit: 2, before: Number(params.before) || undefined }),
      },
    });
    const first = (await call(ana, "/api/page/0", {}, paged)).body as {
      rows: Row[];
      more: boolean;
    };
    expect(first.rows.map((row) => row.text)).toEqual(["Note 5", "Note 4"]);
    expect(first.more).toBe(true);
    const last = (await call(ana, `/api/page/${first.rows[1].id - 2}`, {}, paged)).body as {
      rows: Row[];
      more: boolean;
    };
    expect(last.rows.map((row) => row.text)).toEqual(["Note 1"]);
    // A limit that is no number, or is out of range, is not passed to the database as it is.
    const odd = serve({
      data: { notes: { fields: { text: "text" } } },
      api: {
        "POST /api/some": async ({ data, body }) =>
          data.notes.list({ limit: (body as { limit: number }).limit }),
      },
    });
    const some = async (limit: unknown) =>
      ((await call(ana, "/api/some", { method: "POST", body: { limit } }, odd)).body.rows as Row[])
        .length;
    expect([await some("many"), await some(0), await some(2.9), await some(9999)]).toEqual([
      5, 1, 2, 5,
    ]);
    expect(last.more).toBe(false);
    // A page asks for what is older than the last entry it has.
    const older = (await call(ana, `/api/data/notes?before=${first.rows[1].id}`, {}, long)).body;
    expect((older.rows as Row[]).map((row) => row.text)).toEqual(["Note 3", "Note 2", "Note 1"]);
    expect((await call(ana, "/api/data/notes?before=soon", {}, long)).body.rows).toHaveLength(5);
  });

  it("shows only the fields a list has now", async () => {
    const before = serve({ data: { people: { fields: { name: "text", team: "text" } } } });
    await call(
      ana,
      "/api/data/people",
      { method: "POST", body: { name: "Riley", team: "A" } },
      before,
    );
    const after = serve({ data: { people: { fields: { name: "text", city: "text?" } } } });
    const rows = (await call(ana, "/api/data/people", {}, after)).body.rows as Row[];
    expect(rows[0]).toMatchObject({ name: "Riley", city: null });
    expect(rows[0]).not.toHaveProperty("team");
    // Something in the database this code did not write is shown with its fields empty.
    await fixture.db
      .prepare(
        "INSERT INTO slice_entries (list, by_id, by_name, at, value) VALUES ('people', 'x', 'X', '2026-01-01T00:00:00.000Z', ?), ('people', 'x', 'X', '2026-01-01T00:00:00.000Z', ?)",
      )
      .bind("not json", "[1]")
      .run();
    const odd = (await call(ana, "/api/data/people", {}, after)).body.rows as Row[];
    expect(odd.slice(0, 2)).toMatchObject([
      { name: null, city: null },
      { name: null, city: null },
    ]);
  });

  it("answers the app's tools under the same rules", async () => {
    const tool = (who: Who | null, name: string, body?: unknown, method = "POST") =>
      call(who, `/__slice/tools/${name}`, { method, body });
    expect((await tool(ana, "count_tasks")).body).toEqual({ tasks: expect.any(Number) });
    expect((await tool(approver, "echo", { q: "memo" })).body).toEqual({
      input: { q: "memo" },
      me: { id: "pat", name: "Pat Example", manager: false, powers: ["approve"] },
    });
    // Input that is not an object is an empty one; an answer that is not an object is wrapped.
    expect((await tool(ana, "echo", [1])).body.input).toEqual({});
    expect((await tool(ana, "nothing")).body).toEqual({ result: null });
    expect((await tool(ana, "words")).body).toEqual({ result: "plain" });
    expect(await tool(ana, "refuses")).toEqual({
      status: 403,
      body: { error: "Only the lead can do that." },
    });
    // What went wrong inside the app's code is not passed on.
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await tool(ana, "breaks")).toEqual({
      status: 500,
      body: { error: "This app's server code failed." },
    });
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
    expect((await tool(ana, "missing")).body.error).toContain('no tool named "missing"');
    expect((await tool(ana, "echo", undefined, "GET")).status).toBe(405);
    expect(await tool(null, "echo")).toEqual({
      status: 401,
      body: { error: "Nobody is signed in." },
    });
  });

  it("answers addresses of the app's own", async () => {
    expect((await call(ana, "/api/summary")).body).toEqual({ mine: expect.any(Number) });
    const mine = (await post(ana, "/api/data/tasks", { title: "Close me", stage: "open" })).body
      .row as Row;
    const closed = await post(ana, `/api/tasks/${mine.id}/close`, { why: "done" });
    expect(closed.body).toMatchObject({ row: { stage: "closed" }, body: { why: "done" } });
    // The same rules: someone else cannot close it through the app's own address either.
    expect((await post(max, `/api/tasks/${mine.id}/close`, {})).status).toBe(403);
    expect((await post(ana, "/api/tasks/%E0%A4%A/close", {})).status).toBe(404);
    expect((await call(ana, "/api/tasks/1/close")).status).toBe(404);
    expect(await remove(ana, "/api/nothing")).toEqual({ status: 200, body: {} });
    expect((await call(ana, "/api/raw")).body.lists).toContainEqual({ list: "tasks" });
    const file = await worker.fetch(
      new Request("https://tasks.slice.example/api/file", {
        headers: { "X-Slice-Member-Id": "a" },
      }),
      { DB: fixture.db as unknown as Database },
    );
    expect([file.status, await file.text()]).toEqual([203, "as it is"]);
    expect((await call(ana, "/api/elsewhere")).status).toBe(404);
  });

  it("refuses what an address does not do, and a list the app does not keep", async () => {
    expect((await call(ana, "/api/data/tasks", { method: "DELETE" })).status).toBe(405);
    expect((await call(ana, "/api/data/tasks/1", { method: "POST", body: {} })).status).toBe(405);
    expect((await call(ana, "/api/data/constructor")).body.error).toContain(
      'keeps nothing named "constructor"',
    );
    expect((await post(ana, "/api/data/tasks", undefined)).status).toBe(400);
    expect(
      (await call(ana, "/api/data/tasks", { method: "POST", raw: "{not json" })).body.error,
    ).toBe("Send the fields as a JSON object.");
    // A name Slice OS could not have sent is no name.
    const odd = await worker.fetch(
      new Request("https://tasks.slice.example/__slice/tools/echo", {
        method: "POST",
        headers: { "X-Slice-Member-Id": "ana", "X-Slice-Member-Name": "%E0%A4%A" },
      }),
      { DB: fixture.db as unknown as Database },
    );
    expect(((await odd.json()) as { me: Me }).me).toEqual({
      id: "ana",
      name: "",
      manager: false,
      powers: [],
    });
  });

  describe("at an address open to people outside Slice", () => {
    const ran = vi.fn();
    const forms: Config = {
      data: { replies: { fields: { name: "text" }, see: "managers", add: "managers" } },
      tools: {
        x: () => {
          ran("tool");
          return { ran: true };
        },
      },
      api: {
        "POST /api/open/replies": async ({ data, body, me, outside }) => ({
          row: await data.replies.add(body),
          me,
          outside,
        }),
        "GET /api/open/forms/:id": ({ params, me, outside }) => ({ id: params.id, me, outside }),
        "GET /api/summary": async ({ data, outside }) => {
          ran("summary");
          return { replies: (await data.replies.list()).rows.length, outside };
        },
      },
    };
    const served = serve(forms);
    const nobody = { id: "outside", name: "", manager: false, powers: [] };
    /** A request as Slice OS passes one on from someone it has not identified. */
    const outsider = async (
      path: string,
      init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
    ) => {
      const response = await served.fetch(
        new Request(`https://forms.slice.example${path}`, {
          method: init.method ?? "GET",
          headers: {
            "X-Slice-Outside": "true",
            "Content-Type": "application/json",
            ...init.headers,
          },
          body: init.body === undefined ? undefined : JSON.stringify(init.body),
        }),
        { DB: fixture.db as unknown as Database },
      );
      return {
        status: response.status,
        body: (await response.json().catch(() => null)) as Record<string, unknown>,
      };
    };
    const kept = async () =>
      ((await call(lead, "/api/data/replies", {}, served)).body.rows as Row[]).map((row) => [
        row.name,
        (row.by as { id: string }).id,
      ]);

    it("runs the app's own route as nobody, and lets it keep what was sent", async () => {
      const sent = await outsider("/api/open/replies", {
        method: "POST",
        body: { name: "Sam Example" },
      });
      // The list is for the people who run the app. The route still may add to it: it acts as
      // the app, which decided to take this.
      expect(sent).toEqual({
        status: 200,
        body: {
          row: expect.objectContaining({ name: "Sam Example", by: { id: "outside", name: "" } }),
          me: nobody,
          outside: true,
        },
      });
      expect(await outsider("/api/open/forms/7")).toEqual({
        status: 200,
        body: { id: "7", me: nobody, outside: true },
      });
      expect(await kept()).toEqual([["Sam Example", "outside"]]);
      // What the list checks, it still checks.
      expect((await outsider("/api/open/replies", { method: "POST", body: {} })).status).toBe(400);
      expect((await outsider("/api/open/nowhere")).status).toBe(404);
    });

    it("answers an outsider nowhere else: not the app's lists, its tools or its other addresses", async () => {
      const members = { status: 403, body: { error: "This address is for members." } };
      expect(await outsider("/api/summary")).toEqual(members);
      expect(await outsider("/api/data/replies")).toEqual(members);
      expect(
        await outsider("/api/data/replies", { method: "POST", body: { name: "Not kept" } }),
      ).toEqual(members);
      expect(await outsider("/__slice/tools/x", { method: "POST", body: {} })).toEqual(members);
      expect(await outsider("/api/open")).toEqual(members);
      expect(await outsider("/api/openly")).toEqual(members);
      // Whatever else the request claims, it is an outsider's.
      expect(
        await outsider("/api/summary", {
          headers: { "X-Slice-Member-Id": "lea", "X-Slice-Manager": "true" },
        }),
      ).toEqual(members);
      expect(ran).not.toHaveBeenCalled();
      expect(await kept()).toEqual([["Sam Example", "outside"]]);
    });

    it("answers a member there only as an outsider, which Slice OS says and the member cannot", async () => {
      // Slice OS marks every request under /api/open/ as outside, so one that names a member
      // did not come through it as an open request.
      const refused = {
        status: 403,
        body: { error: "This address is answered for people outside Slice." },
      };
      expect(await call(ana, "/api/open/forms/7", {}, served)).toEqual(refused);
      expect(
        await call(lead, "/api/open/replies", { method: "POST", body: { name: "Lea" } }, served),
      ).toEqual(refused);
      expect(await kept()).toEqual([["Sam Example", "outside"]]);
    });

    it("answers a member everywhere else as it always did", async () => {
      expect(await call(lead, "/api/summary", {}, served)).toEqual({
        status: 200,
        body: { replies: 1, outside: false },
      });
      expect(ran).toHaveBeenCalledWith("summary");
      // What an outsider sent is kept under the list's own rules.
      expect((await call(ana, "/api/data/replies", {}, served)).status).toBe(403);
      expect(
        (await call(lead, "/__slice/tools/x", { method: "POST", body: {} }, served)).body,
      ).toEqual({ ran: true });
    });

    it("answers nobody who is neither a member nor marked as outside", async () => {
      const unsigned = { status: 401, body: { error: "Nobody is signed in." } };
      expect(await call(null, "/api/open/forms/7", {}, served)).toEqual(unsigned);
      expect(await call(null, "/api/summary", {}, served)).toEqual(unsigned);
      expect(
        await outsider("/api/open/forms/7", { headers: { "X-Slice-Outside": "yes" } }),
      ).toEqual(unsigned);
    });
  });

  it("says what is wrong with server.ts to whoever tries the app", async () => {
    const broken = serve({ data: { Tasks: { fields: { a: "text" } } } });
    const answer = await call(ana, "/api/data/tasks", {}, broken);
    expect(answer.status).toBe(500);
    expect(answer.body.error).toContain("lower-case");
    expect((await call(ana, "/api/x", {}, serve({ api: {} }))).status).toBe(404);
  });

  it("stops adding to a list that is full", async () => {
    const statement = (first: unknown) => {
      const made = {
        bind: () => made,
        first: async () => first,
        all: async () => ({ results: [] }),
        run: async () => ({}),
      };
      return made;
    };
    const full = {
      prepare: () => statement({ entries: MOST.entries }),
      batch: async () => [],
    } as unknown as Database;
    const response = await serve({ data: { notes: { fields: { text: "text" } } } }).fetch(
      new Request("https://tasks.slice.example/api/data/notes", {
        method: "POST",
        headers: { "X-Slice-Member-Id": "ana" },
        body: JSON.stringify({ text: "One more" }),
      }),
      { DB: full },
    );
    expect(response.status).toBe(409);
    expect(((await response.json()) as { error: string }).error).toContain("This list is full");
  });
});
