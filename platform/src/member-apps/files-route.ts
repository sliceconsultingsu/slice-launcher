// /api/member-apps/<id>/files, for the Build page's workspace (docs/member-apps.md). GET lists
// the files of the version the people who run an app are looking at, with the text of one of
// them; POST saves a person's own changes as a new preview. Both are only for the people who run
// the app, and both go through the same service as a member's AI.
import { errorResponse, json } from "../membership/api";
import { MembershipError } from "../membership/contracts";
import type { Identity } from "../membership/contracts";
import { readUpTo } from "./front-door";
import { LARGE } from "./publish";
import type { MemberApps } from "./service";

/** The largest save the page sends: the text of the files a person changed. */
export const MAX_EDIT_REQUEST_BYTES = 3 * 1024 * 1024;

export type FilesDeps = {
  /** Left out while member apps are switched off. */
  service?: MemberApps;
  /** Counts one change against this person's short-term allowance; false once it is used up. */
  allowWrite?: (subject: string) => Promise<boolean>;
};

export async function filesRequest(
  request: Request,
  identity: Identity,
  appId: string,
  deps: FilesDeps,
): Promise<Response> {
  try {
    if (!deps.service) throw new MembershipError(404, "App not found.");
    const url = new URL(request.url);
    if (request.method === "GET") {
      const path = url.searchParams.get("path");
      return json(
        await deps.service.files(identity, appId, {
          paths: path === null ? [] : [path],
          most: LARGE.fileBytes,
        }),
      );
    }
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    // A change is accepted only from the launcher's own pages.
    if (request.headers.get("origin") !== url.origin)
      throw new MembershipError(403, "This request must come from the Slice app.");
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
      throw new MembershipError(415, "Expected JSON.");
    const body = await readUpTo(request, MAX_EDIT_REQUEST_BYTES);
    if (body === null) throw new MembershipError(413, "That is too much to save at once.");
    if (deps.allowWrite && !(await deps.allowWrite(identity.subject)))
      throw new MembershipError(429, "Too many changes at once. Wait a minute, then try again.");
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder().decode(body));
    } catch {
      throw new MembershipError(400, "Invalid JSON.");
    }
    return json(await deps.service.edit(identity, appId, value));
  } catch (error) {
    return errorResponse(error);
  }
}
