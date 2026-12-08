// Files over HTTP for a member app's own page (docs/files.md, "Open with"): every address under
// /__slice/files at the app's address. The front door (src/member-apps/front-door.ts) has
// already worked out who is signed in, that they are an active member who may open the app, and
// that a change comes from the app's own page. This checks the address, the method and the
// person's pace, and asks src/files/opens.ts, which gives the page only a file this person
// handed to this app.
import { json } from "../membership/api";
import { MembershipError, type Member, type MemberApp, type State } from "../membership/contracts";
import { asFile, readUpTo } from "../member-apps/front-door";
import { details, refused, sent } from "./api";
import type { FileOpens } from "./opens";
import { FILE_LIMITS, FILES_PATH } from "./rules";

export { FILES_PATH };

/** Who the page is asking for, and the app it is a page of, as the front door found them. */
export type AppAsking = {
  me: Member;
  state: State;
  app: MemberApp;
  /** What the version this person is shown says it opens. */
  opens: readonly string[];
};
export type AppFilesDeps = {
  opens: FileOpens;
  /** Counts one change against this person's allowance for the minute; false once it is used up. */
  allow?: (subject: string) => Promise<boolean>;
};

type Page = ReturnType<FileOpens["forApp"]>;
type Answer = (asked: { request: Request; page: Page }) => Promise<Response>;

const nothing = () =>
  new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });

/** What each method does at an address, or null where there is no such address. */
function addressed(path: readonly string[]): Record<string, Answer> | null {
  const [first, second, third, ...more] = path;
  if (first === undefined || more.length) return null;
  if (first === "uploads") {
    if (second === undefined)
      return {
        POST: async ({ request, page }) => {
          const { name, bytes, replaces } = await details(request);
          return json(await page.start({ name, bytes, replaces }), 201);
        },
      };
    if (third === undefined)
      return {
        DELETE: async ({ page }) => {
          await page.cancel(second);
          return nothing();
        },
      };
    if (third === "done")
      return {
        POST: async ({ request, page }) => {
          const { copy } = await details(request);
          return json({ file: await page.done(second, { copy: copy === true }) }, 201);
        },
      };
    if (/^\d{1,5}$/.test(third))
      return {
        PUT: async ({ request, page }) => {
          const body = await readUpTo(request, FILE_LIMITS.pieceBytes);
          if (!body) throw new MembershipError(413, "A piece of an upload can be up to 8 MB.");
          return json(await page.piece(second, Number(third), body));
        },
      };
    return null;
  }
  if (second === undefined)
    return { GET: async ({ page }) => json({ file: await page.about(first) }) };
  if (second === "content" && third === undefined)
    return {
      // Always the newest bytes, as a download, under the headers Files gives every file: the
      // front door leaves them as they are (asFile), so a file is never a page of the app.
      GET: async ({ request, page }) =>
        asFile(sent(await page.content(first, request.headers.get("range")))),
    };
  return null;
}

/**
 * Answers one request under /__slice/files at an app's address. `path` is what follows
 * /__slice/files in the address.
 */
export async function appFilesRequest(
  request: Request,
  path: readonly string[],
  asking: AppAsking,
  deps: AppFilesDeps,
): Promise<Response> {
  try {
    const methods = addressed(path);
    if (!methods) return json({ error: "There is nothing at this address." }, 404);
    const answer = Object.hasOwn(methods, request.method) ? methods[request.method] : undefined;
    if (!answer) {
      const response = json({ error: "Method not allowed." }, 405);
      response.headers.set("Allow", Object.keys(methods).join(", "));
      return response;
    }
    // The same allowance as the Files page counts against: it is the person's, not the app's.
    const pace = asking.me.subject ?? asking.me.id;
    if (request.method !== "GET" && deps.allow && !(await deps.allow(pace)))
      throw new MembershipError(429, "Too many changes at once. Wait a minute, then try again.");
    return await answer({ request, page: deps.opens.forApp(asking) });
  } catch (error) {
    return refused(error);
  }
}
