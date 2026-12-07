// The server side of the kit: what an app's server.ts imports as "@slice/server"
// (docs/member-apps.md, "Saving data in the shape"). An app says what it keeps and who may
// change it; this answers the app's pages, and its tools for a member's AI, under those rules.
// So the checks are in one place, written once, and an app's own code cannot forget them.
//
// It is built into one piece of text (scripts/build-kit.mjs) and put in front of every app's
// server code when the app is built, so it imports nothing and names no address.

type Kind = "text" | "long" | "number" | "boolean" | "date" | "member";
/** What one field holds. A "?" after the kind makes it optional; a list of words is a choice. */
export type Field = Kind | `${Kind}?` | readonly string[];
/**
 * Who may do something. "everyone" is everyone who can open the app. "own" is the person who
 * added the entry. "managers" is the app's owners and editors, who may always do everything.
 * A power is one of the app's own, from its app.json.
 */
export type Who = "everyone" | "own" | "managers" | { power: string };
/** One list the app keeps: its fields, and who may see, add to, change and remove from it. */
export interface Kept {
  fields: Record<string, Field>;
  see?: Who;
  add?: Who;
  change?: Who;
  remove?: Who;
}
/** Who is asking, as Slice OS says. Never an email address. */
export interface Me {
  id: string;
  name: string;
  manager: boolean;
  powers: string[];
}
/** One entry, as a page or a tool is given it: its own fields, and what Slice OS adds. */
export type Entry = Record<string, unknown> & {
  id: number;
  by: { id: string; name: string };
  at: string;
  changed: string | null;
  can: { change: boolean; remove: boolean };
};
/** One of the app's lists, for the person asking: every call follows the list's rules. */
export interface List {
  list(options?: { before?: number; limit?: number }): Promise<{ rows: Entry[]; more: boolean }>;
  get(id: number): Promise<Entry>;
  add(values: unknown): Promise<Entry>;
  change(id: number, values: unknown): Promise<Entry>;
  remove(id: number): Promise<void>;
}
interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
/** The app's own database, as its server code is handed it. */
export interface Database {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown>;
}
/** What a tool or an address of the app's own is given. */
export interface Asked {
  /** Who is asking. For someone outside Slice: `{ id: "outside", name: "", manager: false, powers: [] }`. */
  me: Me;
  /**
   * True at an address under /api/open/, which Slice OS answers for people outside Slice
   * without knowing who they are, a member included. There the app's lists do what the route
   * asks of them, whatever their rules say: the route is the app deciding what an outsider may do.
   */
  outside: boolean;
  data: Record<string, List>;
  db: Database;
  request: Request;
  url: URL;
}
type Tool = (input: Record<string, unknown>, asked: Asked) => unknown;
type Route = (asked: Asked & { params: Record<string, string>; body: unknown }) => unknown;
export interface Config {
  data?: Record<string, Kept>;
  tools?: Record<string, Tool>;
  api?: Record<string, Route>;
}

/** The limits on what one app keeps. The guide a member's AI reads states them from here. */
export const MOST = {
  lists: 12,
  fields: 30,
  entries: 20_000,
  page: 200,
  text: 500,
  long: 20_000,
  choices: 50,
};

class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
/** A refusal in words the person is shown: `throw refuse(403, "Only the lead can close a task.")`. */
export const refuse = (status: number, message: string): Error => new Refusal(status, message);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

const NAME = /^[a-z][a-z0-9_]{0,29}$/;
const KINDS: readonly string[] = ["text", "long", "number", "boolean", "date", "member"];
// What Slice OS adds to every entry, so no field can be called these.
const ADDED = ["id", "by", "at", "changed", "can"];
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

type ReadField = { kind: Kind | "choice"; optional: boolean; choices: readonly string[] };
type ReadList = {
  name: string;
  fields: Map<string, ReadField>;
  see: Who;
  add: Who;
  change: Who;
  remove: Who;
};
type ReadRoute = { method: string; parts: string[]; run: Route };
type Read = { lists: Map<string, ReadList>; tools: Map<string, Tool>; routes: ReadRoute[] };

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

function readWho(value: unknown, otherwise: Who, where: string): Who {
  if (value === undefined) return otherwise;
  if (value === "everyone" || value === "own" || value === "managers") return value;
  if (isObject(value) && typeof value.power === "string" && value.power)
    return { power: value.power };
  throw new Error(
    `server.ts, ${where}: say who as "everyone", "own", "managers" or { power: "..." }.`,
  );
}

function readField(value: unknown, where: string): ReadField {
  if (Array.isArray(value)) {
    if (
      value.length < 1 ||
      value.length > MOST.choices ||
      !value.every((choice) => typeof choice === "string" && choice.length > 0)
    )
      throw new Error(
        `server.ts, ${where}: a choice is a list of 1 to ${MOST.choices} words, such as ["open", "done"].`,
      );
    return { kind: "choice", optional: false, choices: value as string[] };
  }
  const said = typeof value === "string" ? value : "";
  const optional = said.endsWith("?");
  const kind = optional ? said.slice(0, -1) : said;
  if (!KINDS.includes(kind))
    throw new Error(
      `server.ts, ${where}: a field is one of ${KINDS.map((item) => `"${item}"`).join(", ")}, with "?" after it if it can be left empty, or a list of choices.`,
    );
  return { kind: kind as Kind, optional, choices: [] };
}

/** What server.ts said, checked. Throws a sentence that says what to change. */
export function reading(config: unknown): Read {
  if (!isObject(config))
    throw new Error("server.ts: give serve() what the app keeps: serve({ data: { ... } }).");
  for (const key of Object.keys(config))
    if (!["data", "tools", "api"].includes(key))
      throw new Error(`server.ts: serve() takes "data", "tools" and "api", not "${key}".`);
  const lists = new Map<string, ReadList>();
  const kept = config.data ?? {};
  if (!isObject(kept)) throw new Error('server.ts: "data" is an object of lists, by name.');
  if (Object.keys(kept).length > MOST.lists)
    throw new Error(`server.ts: an app keeps up to ${MOST.lists} lists.`);
  for (const [name, said] of Object.entries(kept)) {
    if (!NAME.test(name))
      throw new Error(
        `server.ts, "${name.slice(0, 40)}": name a list in lower-case letters, digits and underscores, such as "tasks".`,
      );
    if (!isObject(said) || !isObject(said.fields) || Object.keys(said.fields).length === 0)
      throw new Error(`server.ts, "${name}": a list has "fields", such as { title: "text" }.`);
    if (Object.keys(said.fields).length > MOST.fields)
      throw new Error(`server.ts, "${name}": a list has up to ${MOST.fields} fields.`);
    for (const key of Object.keys(said))
      if (!["fields", "see", "add", "change", "remove"].includes(key))
        throw new Error(
          `server.ts, "${name}": a list has "fields", "see", "add", "change" and "remove", not "${key}".`,
        );
    const fields = new Map<string, ReadField>();
    for (const [field, kind] of Object.entries(said.fields)) {
      if (!/^[a-z][A-Za-z0-9_]{0,39}$/.test(field) || ADDED.includes(field))
        throw new Error(
          `server.ts, "${name}": "${field.slice(0, 40)}" cannot be a field's name. Start it with a lower-case letter, and do not use ${ADDED.join(", ")}: Slice OS adds those to every entry.`,
        );
      fields.set(field, readField(kind, `"${name}", "${field}"`));
    }
    lists.set(name, {
      name,
      fields,
      see: readWho(said.see, "everyone", `"${name}", "see"`),
      add: readWho(said.add, "everyone", `"${name}", "add"`),
      change: readWho(said.change, "own", `"${name}", "change"`),
      remove: readWho(said.remove, "own", `"${name}", "remove"`),
    });
  }
  const tools = new Map<string, Tool>();
  const offered = config.tools ?? {};
  if (!isObject(offered)) throw new Error('server.ts: "tools" is an object of functions, by name.');
  for (const [name, run] of Object.entries(offered)) {
    if (typeof run !== "function")
      throw new Error(`server.ts, "tools": "${name.slice(0, 40)}" is not a function.`);
    tools.set(name, run as Tool);
  }
  const routes: ReadRoute[] = [];
  const own = config.api ?? {};
  if (!isObject(own)) throw new Error('server.ts: "api" is an object of functions, by address.');
  for (const [at, run] of Object.entries(own)) {
    const [method, path, ...rest] = at.split(" ");
    if (
      rest.length ||
      !METHODS.includes(method) ||
      !path?.startsWith("/api/") ||
      path.startsWith("/api/data/") ||
      path === "/api/data" ||
      typeof run !== "function"
    )
      throw new Error(
        `server.ts, "api": "${at.slice(0, 60)}" is not an address the app can answer. Write a method and an address under /api/, such as "GET /api/summary" or "POST /api/tasks/:id/close". /api/data is Slice OS's own.`,
      );
    routes.push({ method, parts: path.split("/"), run: run as Route });
  }
  return { lists, tools, routes };
}

/** Whether this person may, under a rule. `by` is who added the entry, when there is one. */
export function may(who: Who, me: Me, by?: string): boolean {
  if (me.manager || who === "everyone") return true;
  if (who === "managers") return false;
  if (who === "own") return by === undefined || by === me.id;
  return me.powers.includes(who.power);
}

const only = (who: Who) =>
  who === "own"
    ? "Only the person who added this, or an owner or editor of the app, can"
    : who === "managers" || who === "everyone"
      ? "Only an owner or editor of the app can"
      : `Only someone given "${who.power}" on this app can`;

const isDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const read = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(read.getTime()) && read.toISOString().slice(0, 10) === value;
};

function one(name: string, field: ReadField, value: unknown): unknown {
  const empty = value === null || value === undefined || value === "";
  if (empty) {
    if (field.optional) return null;
    if (field.kind === "boolean") return false;
    throw refuse(400, `Fill in "${name}".`);
  }
  switch (field.kind) {
    case "text":
    case "long":
    case "member": {
      const most = field.kind === "long" ? MOST.long : field.kind === "text" ? MOST.text : 80;
      if (typeof value !== "string") throw refuse(400, `"${name}" is text.`);
      const text = value.trim();
      if (!text && !field.optional) throw refuse(400, `Fill in "${name}".`);
      if (text.length > most)
        throw refuse(400, `"${name}" can be up to ${most.toLocaleString("en-US")} characters.`);
      return text || null;
    }
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value))
        throw refuse(400, `"${name}" is a number.`);
      return value;
    case "boolean":
      if (typeof value !== "boolean") throw refuse(400, `"${name}" is true or false.`);
      return value;
    case "date":
      if (typeof value !== "string" || !isDate(value))
        throw refuse(400, `"${name}" is a date, written as 2026-12-31.`);
      return value;
    case "choice":
      if (typeof value !== "string" || !field.choices.includes(value))
        throw refuse(400, `"${name}" is one of: ${field.choices.join(", ")}.`);
      return value;
  }
}

/** The fields that were sent, checked. With `whole`, every field of the list is given a value. */
function clean(list: ReadList, sent: unknown, whole: boolean): Record<string, unknown> {
  if (!isObject(sent)) throw refuse(400, "Send the fields as a JSON object.");
  for (const key of Object.keys(sent))
    if (!list.fields.has(key))
      throw refuse(
        400,
        `"${key.slice(0, 40)}" is not a field of "${list.name}". Its fields are: ${[...list.fields.keys()].join(", ")}.`,
      );
  const values: Record<string, unknown> = {};
  for (const [name, field] of list.fields)
    if (whole || name in sent) values[name] = one(name, field, sent[name]);
  return values;
}

type Stored = {
  id: number;
  by_id: string;
  by_name: string;
  at: string;
  changed: string | null;
  value: string;
};
const COLUMNS = "id, by_id, by_name, at, changed, value";

function shown(list: ReadList, row: Stored, me: Me): Entry {
  let kept: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(row.value);
    if (isObject(parsed)) kept = parsed;
  } catch {
    // Not something this code wrote. Its fields are shown empty.
  }
  // Only the fields the list has now: one added since is empty, one taken out is not shown.
  const fields: Record<string, unknown> = {};
  for (const name of list.fields.keys()) fields[name] = kept[name] ?? null;
  return {
    ...fields,
    id: row.id,
    by: { id: row.by_id, name: row.by_name },
    at: row.at,
    changed: row.changed,
    can: { change: may(list.change, me, row.by_id), remove: may(list.remove, me, row.by_id) },
  };
}

function listFor(db: Database, list: ReadList, me: Me): List {
  const found = async (id: number) => {
    const row = Number.isInteger(id)
      ? await db
          .prepare(`SELECT ${COLUMNS} FROM slice_entries WHERE list = ? AND id = ?`)
          .bind(list.name, id)
          .first<Stored>()
      : null;
    // Someone who may not see an entry is told the same as for one that is not there.
    if (!row || !may(list.see, me, row.by_id)) throw refuse(404, "That entry is gone.");
    return row;
  };
  return {
    async list(options = {}) {
      if (!may(list.see, me)) throw refuse(403, `${only(list.see)} see this.`);
      const own = list.see === "own" && !me.manager;
      const before = Number.isInteger(options.before) ? options.before! : null;
      // A limit that is no number, such as one a tool passed on unread, is the usual page.
      const asked = Math.floor(Number(options.limit ?? MOST.page));
      const page = Number.isFinite(asked) ? Math.min(Math.max(1, asked), MOST.page) : MOST.page;
      const { results } = await db
        .prepare(
          `SELECT ${COLUMNS} FROM slice_entries WHERE list = ?${own ? " AND by_id = ?" : ""}${
            before === null ? "" : " AND id < ?"
          } ORDER BY id DESC LIMIT ?`,
        )
        .bind(list.name, ...(own ? [me.id] : []), ...(before === null ? [] : [before]), page + 1)
        .all<Stored>();
      return {
        rows: results.slice(0, page).map((row) => shown(list, row, me)),
        more: results.length > page,
      };
    },
    async get(id) {
      return shown(list, await found(id), me);
    },
    async add(values) {
      if (!may(list.add, me)) throw refuse(403, `${only(list.add)} add to this.`);
      const value = JSON.stringify(clean(list, values, true));
      const counted = await db
        .prepare("SELECT COUNT(*) AS entries FROM slice_entries WHERE list = ?")
        .bind(list.name)
        .first<{ entries: number }>();
      if ((counted?.entries ?? 0) >= MOST.entries)
        throw refuse(
          409,
          `This list is full: it holds ${MOST.entries.toLocaleString("en-US")} entries. Remove some first.`,
        );
      const at = new Date().toISOString();
      const made = await db
        .prepare(
          "INSERT INTO slice_entries (list, by_id, by_name, at, value) VALUES (?, ?, ?, ?, ?) RETURNING id",
        )
        .bind(list.name, me.id, me.name, at, value)
        .first<{ id: number }>();
      return shown(
        list,
        { id: made!.id, by_id: me.id, by_name: me.name, at, changed: null, value },
        me,
      );
    },
    async change(id, values) {
      const row = await found(id);
      if (!may(list.change, me, row.by_id)) throw refuse(403, `${only(list.change)} change it.`);
      const before = shown(list, row, me);
      const merged: Record<string, unknown> = {};
      const sent = clean(list, values, false);
      for (const name of list.fields.keys())
        merged[name] = name in sent ? sent[name] : before[name];
      const value = JSON.stringify(merged);
      const changed = new Date().toISOString();
      await db
        .prepare("UPDATE slice_entries SET value = ?, changed = ? WHERE list = ? AND id = ?")
        .bind(value, changed, list.name, row.id)
        .run();
      return shown(list, { ...row, value, changed }, me);
    },
    async remove(id) {
      const row = await found(id);
      if (!may(list.remove, me, row.by_id)) throw refuse(403, `${only(list.remove)} remove it.`);
      await db
        .prepare("DELETE FROM slice_entries WHERE list = ? AND id = ?")
        .bind(list.name, row.id)
        .run();
    },
  };
}

// One table holds every list's entries, each as JSON, so a list gains or loses a field without
// the database being changed. It is made the first time the code runs.
const made = new WeakSet<object>();
async function ready(db: Database) {
  if (made.has(db)) return;
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS slice_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, list TEXT NOT NULL, by_id TEXT NOT NULL, by_name TEXT NOT NULL, at TEXT NOT NULL, changed TEXT, value TEXT NOT NULL)",
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS slice_entries_list ON slice_entries (list, id)"),
  ]);
  made.add(db);
}

function asking(headers: Headers): Me {
  let name = "";
  try {
    name = decodeURIComponent(headers.get("X-Slice-Member-Name") ?? "");
  } catch {
    // Slice OS always encodes it. A name that cannot be read is shown as no name.
  }
  return {
    id: headers.get("X-Slice-Member-Id") ?? "",
    name,
    manager: headers.get("X-Slice-Manager") === "true",
    powers: (headers.get("X-Slice-Powers") ?? "").split(",").filter(Boolean),
  };
}

/** The values in an address that fit a pattern's ":name" parts, or null when it does not fit. */
function fits(parts: readonly string[], path: string): Record<string, string> | null {
  const given = path.split("/");
  if (given.length !== parts.length) return null;
  const params: Record<string, string> = {};
  for (const [at, part] of parts.entries()) {
    if (part.startsWith(":")) {
      try {
        params[part.slice(1)] = decodeURIComponent(given[at]);
      } catch {
        return null;
      }
    } else if (part !== given[at]) return null;
  }
  return params;
}

/** Who an address under /api/open/ is answered for: nobody Slice OS has identified. */
const OUTSIDE: Me = { id: "outside", name: "", manager: false, powers: [] };

async function answer(read: Read, request: Request, env: { DB: Database }): Promise<Response> {
  const url = new URL(request.url);
  // Slice OS says who is asking on every request it passes on: a member, or that nobody is
  // identified, which it says at every address under /api/open/ and nowhere else. Read first,
  // it is what the request is, whatever else the request claims.
  const outside = request.headers.get("X-Slice-Outside") === "true";
  const me = outside ? OUTSIDE : asking(request.headers);
  if (!me.id) return json(401, { error: "Nobody is signed in." });
  const open = url.pathname.startsWith("/api/open/");
  // An outsider reaches the routes the app wrote for them: not its lists, its tools or any
  // other address. And those routes are answered for outsiders only.
  if (outside && !open) return json(403, { error: "This address is for members." });
  if (!outside && open)
    return json(403, { error: "This address is answered for people outside Slice." });
  if (read.lists.size) await ready(env.DB);
  const data: Record<string, List> = {};
  // For an outsider the lists act as the app: what the route adds is added, and by "outside".
  const acting = outside ? { ...OUTSIDE, manager: true } : me;
  for (const [name, list] of read.lists) data[name] = listFor(env.DB, list, acting);
  const asked: Asked = { me, outside, data, db: env.DB, request, url };
  const sent = () => request.json().catch(() => null) as Promise<unknown>;

  // A tool for a member's AI. No page can reach these addresses: Slice OS answers them itself.
  const tool = /^\/__slice\/tools\/([a-z][a-z0-9_]*)$/.exec(url.pathname);
  if (tool) {
    if (request.method !== "POST") return json(405, { error: "A tool is called with POST." });
    const run = read.tools.get(tool[1]);
    if (!run)
      return json(404, {
        error: `This app's server.ts has no tool named "${tool[1]}". Add it to "tools" there, under the same name as in app.json.`,
      });
    const input = await sent();
    const result = await run(isObject(input) ? input : {}, asked);
    return json(200, isObject(result) ? result : { result: result ?? null });
  }

  const kept = /^\/api\/data\/([^/]+)(?:\/([^/]+))?$/.exec(url.pathname);
  if (kept) {
    const list = data[kept[1]];
    if (!list || !read.lists.has(kept[1]))
      return json(404, {
        error: `This app keeps nothing named "${kept[1].slice(0, 40)}". Its lists are named in server.ts.`,
      });
    const id = kept[2] === undefined ? null : /^\d{1,15}$/.test(kept[2]) ? Number(kept[2]) : NaN;
    if (id === null) {
      if (request.method === "GET") {
        const before = Number(url.searchParams.get("before"));
        return json(200, {
          ...(await list.list(Number.isInteger(before) && before > 0 ? { before } : {})),
          can: { add: may(read.lists.get(kept[1])!.add, me) },
        });
      }
      if (request.method === "POST") return json(201, { row: await list.add(await sent()) });
      return json(405, { error: "Read a list with GET and add to it with POST." });
    }
    if (request.method === "GET") return json(200, { row: await list.get(id) });
    if (request.method === "PATCH") return json(200, { row: await list.change(id, await sent()) });
    if (request.method === "DELETE") {
      await list.remove(id);
      return json(200, { ok: true });
    }
    return json(405, { error: "Change an entry with PATCH and remove it with DELETE." });
  }

  for (const route of read.routes) {
    if (route.method !== request.method) continue;
    const params = fits(route.parts, url.pathname);
    if (!params) continue;
    const body = request.method === "GET" ? null : await sent();
    const result = await route.run({ ...asked, params, body });
    return result instanceof Response ? result : json(200, result ?? {});
  }
  return json(404, { error: "Not found." });
}

/**
 * The app's server code: `export default serve({ data, tools, api })`. It answers the kit's
 * useData under /api/data/, the app's tools for a member's AI, and any address of the app's own.
 * An address under /api/open/ is answered for people outside Slice, and only for them.
 */
export function serve(config: Config) {
  let read: Read | Error;
  try {
    read = reading(config);
  } catch (error) {
    read = error instanceof Error ? error : new Error("server.ts could not be read.");
  }
  return {
    async fetch(request: Request, env: { DB: Database }): Promise<Response> {
      // What is wrong with server.ts is said to whoever tries the app, in the preview, where
      // the person building it sees it.
      if (read instanceof Error) return json(500, { error: read.message });
      try {
        return await answer(read, request, env);
      } catch (error) {
        if (error instanceof Refusal) return json(error.status, { error: error.message });
        console.error(error);
        return json(500, { error: "This app's server code failed." });
      }
    },
  };
}
