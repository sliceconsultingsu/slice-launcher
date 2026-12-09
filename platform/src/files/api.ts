// Files over HTTP (docs/files.md), for Slice OS's own pages: every address under /api/files.
// The route works out who is signed in; this checks, on every request, that Files is switched
// on, that a change comes from Slice OS's own page, that the person is an active member, and
// that they are within their pace, and only then asks src/files/service.ts, which decides what
// they may do with each file.
import {
  MembershipError,
  type Member,
  type SignedInIdentity,
  type State,
} from "../membership/contracts";
import { json } from "../membership/api";
import { readUpTo } from "../member-apps/front-door";
import { authorizeMember } from "../platform/access";
import type { FileOpens } from "./opens";
import { FILE_LIMITS } from "./rules";
import { SavedOver, type Files } from "./service";

export type FilesDeps = {
  load: () => Promise<State>;
  /** Left out while Files is switched off. */
  files?: Files;
  /**
   * Handing a file to a member app (src/files/opens.ts). Left out while Open with is switched
   * off: the addresses under /api/files/<id>/apps are then not there, and no menu offers it.
   */
  opens?: FileOpens;
  /** Counts one change against this person's allowance for the minute; false once it is used up. */
  allow?: (subject: string) => Promise<boolean>;
};

type Asked = {
  request: Request;
  url: URL;
  me: Member;
  state: State;
  files: Files;
  /** Set at the addresses that are only there while Open with is on. */
  opens?: FileOpens;
};
type Answer = (asked: Asked) => Promise<Response>;

const SWITCHED_OFF = "Files are switched off.";
/** The most a request that describes a change may hold. A piece of a file has its own limit. */
const DETAILS_BYTES = 16 * 1024;
const PRIVATE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const nothing = () => new Response(null, { status: 204, headers: PRIVATE });

/** The parts of a Files address after /api/files. */
export function filesPath(request: Request): string[] {
  return new URL(request.url).pathname.slice("/api/files".length).split("/").filter(Boolean);
}

/** A request's details, sent as JSON. An empty body is no details. */
export async function details(request: Request): Promise<Record<string, unknown>> {
  const body = await readUpTo(request, DETAILS_BYTES);
  if (!body) throw new MembershipError(413, "That request is too large.");
  if (!body.byteLength) return {};
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(body));
  } catch {
    value = null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new MembershipError(400, "Send the details as JSON.");
  return value as Record<string, unknown>;
}

/** A file's bytes as an answer. The headers are the service's, and are never added to here. */
export const sent = (answer: {
  status?: number;
  body: ReadableStream<Uint8Array> | null;
  headers: Record<string, string>;
}) => new Response(answer.body, { status: answer.status ?? 200, headers: answer.headers });

/**
 * What each method does at an address, or null where there is no such address. `openWith` is
 * whether a file can be handed to a member app just now; without it those addresses are not there.
 */
function addressed(path: readonly string[], openWith: boolean): Record<string, Answer> | null {
  const [first, second, third, ...more] = path;
  if (more.length) return null;
  if (first === undefined)
    return {
      GET: async ({ url, me, state, files, opens }) => {
        const asked = (name: string) => url.searchParams.get(name) ?? undefined;
        const member = asked("member");
        const listed = await files.list(me, state, {
          scope: asked("scope"),
          kind: asked("kind"),
          search: asked("search"),
          after: asked("after"),
          member,
        });
        // The endings this person has an app for, and which of these files an app already has,
        // so the page knows which menus offer Open with. None of another member's files, which
        // an admin can open but never hand on.
        const theirs = member !== undefined && member !== me.id;
        if (!opens || theirs) return json({ ...listed, openWith: [], held: [] });
        const shown = new Set(listed.files.map((file) => file.id));
        // The list of files never fails because of Open with: where its tables cannot be read,
        // it says no file is held, and the addresses that hand a file over say why.
        const held = await opens.heldFiles(me, state).catch(() => {
          console.error(JSON.stringify({ event: "files_held_unreadable" }));
          return [] as string[];
        });
        return json({
          ...listed,
          openWith: opens.endings(me, state),
          held: held.filter((id) => shown.has(id)),
        });
      },
    };
  if (first === "storage")
    return second === undefined
      ? { GET: async ({ me, state, files }) => json({ people: await files.storage(me, state) }) }
      : null;
  if (first === "uploads") {
    if (second === undefined)
      return {
        POST: async ({ request, me, files }) => {
          const { name, bytes, replaces } = await details(request);
          return json(await files.start(me, { name, bytes, replaces: replaces as never }), 201);
        },
      };
    if (third === undefined)
      return {
        DELETE: async ({ me, files }) => {
          await files.cancel(me, second);
          return nothing();
        },
      };
    if (third === "done")
      return {
        POST: async ({ request, me, state, files }) => {
          const { copy } = await details(request);
          return json({ file: await files.done(me, state, second, { copy: copy === true }) }, 201);
        },
      };
    if (/^\d{1,5}$/.test(third))
      return {
        PUT: async ({ request, me, files }) => {
          const body = await readUpTo(request, FILE_LIMITS.pieceBytes);
          if (!body) throw new MembershipError(413, "A piece of an upload can be up to 8 MB.");
          return json(await files.piece(me, second, Number(third), body));
        },
      };
    return null;
  }
  if (second === undefined)
    return {
      GET: async ({ me, state, files }) => json({ file: await files.about(me, state, first) }),
      PATCH: async ({ request, me, state, files }) => {
        const change = await details(request);
        const [what, ...others] = Object.keys(change);
        const value = change[what];
        if (others.length === 0 && what === "name")
          return json({ file: await files.rename(me, state, first, value) });
        if (others.length === 0 && what === "version" && typeof value === "number")
          return json({ file: await files.bringBack(me, state, first, value) });
        if (others.length === 0 && what === "deleted" && typeof value === "boolean") {
          if (!value) return json({ file: await files.restore(me, state, first) });
          await files.remove(me, first);
          return json({ file: await files.about(me, state, first) });
        }
        throw new MembershipError(
          400,
          "Change one thing at a time: the name, whether it is deleted, or the version.",
        );
      },
    };
  // Handing the file to a member app, and taking it back (src/files/opens.ts).
  if (second === "apps") {
    if (!openWith) return null;
    if (third === undefined)
      return {
        GET: async ({ me, state, opens }) => json({ apps: await opens!.offered(me, state, first) }),
      };
    return {
      PUT: async ({ me, state, opens }) => json(await opens!.hand(me, state, first, third)),
      DELETE: async ({ me, opens }) => {
        await opens!.take(me, first, third);
        return nothing();
      },
    };
  }
  if (third !== undefined) return null;
  if (second === "content")
    return {
      GET: async ({ request, url, me, files }) => {
        const version = url.searchParams.get("version");
        return sent(
          await files.content(me, first, {
            // Anything that is not a whole number is a version that is not kept.
            version: version === null ? undefined : /^\d+$/.test(version) ? Number(version) : NaN,
            range: request.headers.get("range"),
            download: url.searchParams.get("download") === "1",
          }),
        );
      },
    };
  if (second === "thumb")
    return {
      GET: async ({ me, files }) => {
        const small = await files.thumb(me, first);
        return small ? sent(small) : json({ error: "This file has no small picture." }, 404);
      },
      PUT: async ({ request, me, files }) => {
        const body = await readUpTo(request, FILE_LIMITS.thumbBytes);
        if (!body) throw new MembershipError(413, "A picture's small copy can be up to 200 KB.");
        await files.setThumb(me, first, body);
        return nothing();
      },
    };
  if (second === "shares")
    return {
      PUT: async ({ request, me, state, files }) => {
        const { member, role } = await details(request);
        return json({ shares: await files.share(me, state, first, member, role) });
      },
    };
  return null;
}

/** What went wrong, as an answer. Nothing the database or the bucket said reaches the person. */
export function refused(error: unknown): Response {
  if (error instanceof SavedOver)
    return json({ error: error.message, current: error.current, upload: error.upload }, 409);
  if (error instanceof MembershipError) return json({ error: error.message }, error.status);
  const message = error instanceof Error ? error.message : String(error);
  // The switch is on and the tables are not there yet: the migration has not been applied.
  const unready = /no such table: file/i.test(message);
  console.error(
    JSON.stringify({
      event: unready ? "files_tables_missing" : "files_request_failed",
      error: error instanceof Error ? error.name : "UnknownError",
      message: message.startsWith("D1_") ? message.slice(0, 300) : undefined,
    }),
  );
  return unready
    ? json({ error: SWITCHED_OFF }, 503)
    : json({ error: "Files could not be reached. Please try again." }, 500);
}

/**
 * Answers one request under /api/files for a signed-in person. `path` is what follows
 * /api/files in the address (filesPath).
 */
export async function filesRequest(
  request: Request,
  path: readonly string[],
  identity: SignedInIdentity,
  deps: FilesDeps,
): Promise<Response> {
  try {
    const files = deps.files;
    if (!files) return json({ error: SWITCHED_OFF }, 503);
    const methods = addressed(path, deps.opens !== undefined);
    if (!methods) return json({ error: "There is nothing at this address." }, 404);
    const answer = Object.hasOwn(methods, request.method) ? methods[request.method] : undefined;
    if (!answer) {
      const response = json({ error: "Method not allowed." }, 405);
      response.headers.set("Allow", Object.keys(methods).join(", "));
      return response;
    }
    const change = request.method !== "GET";
    if (change && request.headers.get("origin") !== new URL(request.url).origin)
      throw new MembershipError(403, "This request must come from the Slice app.");
    const state = await deps.load();
    const me = authorizeMember(state, identity);
    if (change && deps.allow && !(await deps.allow(identity.subject)))
      throw new MembershipError(429, "Too many changes at once. Wait a minute, then try again.");
    return await answer({
      request,
      url: new URL(request.url),
      me,
      state,
      files,
      opens: deps.opens,
    });
  } catch (error) {
    return refused(error);
  }
}
