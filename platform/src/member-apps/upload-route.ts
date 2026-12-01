// POST /api/app-upload/<token>: an app's files, sent to a one-time upload address. The address is
// the credential, so there is no session and no same-address check; it publishes exactly what
// slice_app_publish would, as the member it was made for, after the same checks.
import { errorResponse, json } from "../membership/api";
import { MembershipError } from "../membership/contracts";
import { readUpTo } from "./front-door";
import { megabytes, takeReplaces } from "./publish";
import type { MemberApps } from "./service";
import { takeUpload } from "./uploads";
import { checkChanges } from "../skills/bundle";
import { MAX_VERSION_BYTES } from "../skills/rules";
import type { Skills } from "../skills/service";

/** The largest request an upload address reads: 5 MB of files, as JSON, with room for base64. */
export const MAX_UPLOAD_REQUEST_BYTES = 8 * 1024 * 1024;
/** The same for a skill, whose files come as form uploads: a whole version, with room for the form. */
export const MAX_SKILL_UPLOAD_BYTES = MAX_VERSION_BYTES + 1024 * 1024;

export type UploadDeps = {
  db: Pick<D1Database, "prepare" | "batch">;
  /** Left out while member apps are switched off. */
  service?: MemberApps;
  /** Skills (docs/skills.md), which share the address and its one-time tokens. */
  skills?: Skills;
};

const SEND_JSON =
  "Send JSON: the same name, description, guide and files as slice_app_publish. Ask for a new address first.";

/**
 * A skill's files from a form upload: one part per file, named by the file's path, as curl sends
 * with -F "media/title.png=@title.png". A field named "remove" lists paths to remove, one a line,
 * and "replaces" is the version the sender read before building on it.
 */
async function readForm(body: ArrayBuffer, contentType: string) {
  let data: FormData;
  try {
    data = await new Response(body, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw new MembershipError(
      400,
      'The form upload could not be read. Send one part per file, named by its path: curl -F "SKILL.md=@SKILL.md".',
    );
  }
  const files: { path: string; body: Uint8Array }[] = [];
  const remove: string[] = [];
  let replaces: number | undefined;
  for (const [name, value] of data.entries()) {
    if (typeof value !== "string") {
      files.push({ path: name, body: new Uint8Array(await value.arrayBuffer()) });
    } else if (name === "remove") {
      remove.push(
        ...value
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
      );
    } else if (name === "replaces") {
      if (!/^[1-9]\d{0,8}$/.test(value.trim()))
        throw new MembershipError(400, '"replaces" is a version number, such as 3.');
      replaces = Number(value.trim());
    } else files.push({ path: name, body: new TextEncoder().encode(value) });
  }
  return { changes: checkChanges(files, remove, MAX_VERSION_BYTES), replaces };
}

export async function uploadRequest(
  request: Request,
  token: string,
  deps: UploadDeps,
): Promise<Response> {
  try {
    if (!deps.service) throw new MembershipError(404, "Not found.");
    if (request.method !== "POST") return json({ error: "Send the files with POST." }, 405);
    const contentType = request.headers.get("content-type") ?? "";
    const asForm = contentType.toLowerCase().startsWith("multipart/form-data");
    // Read first, and only up to the limit, so an oversized request does not use the address up.
    const most = asForm ? MAX_SKILL_UPLOAD_BYTES : MAX_UPLOAD_REQUEST_BYTES;
    const body = await readUpTo(request, most);
    if (body === null)
      throw new MembershipError(413, `That is more than ${megabytes(most)} in one request.`);
    const claim = await takeUpload(deps.db, token);
    if (!claim)
      throw new MembershipError(
        404,
        `This upload address has been used or has expired. Ask for a new one with ${asForm ? "slice_skill_upload" : "slice_app_upload"}.`,
      );
    // The address is the same for an app and a skill; what it takes is not.
    if ((await deps.skills?.isSkill(claim.appId)) === true) {
      if (!asForm)
        throw new MembershipError(
          415,
          "Send a skill's files as form uploads, one part per file, named by its path.",
        );
      const { changes, replaces } = await readForm(body, contentType);
      return json(
        await deps.skills!.publishRead(claim.identity, claim.appId, changes, {
          preview: claim.preview,
          replaces,
        }),
      );
    }
    let bundle: unknown;
    try {
      if (asForm) throw new Error("An app's files come as JSON.");
      bundle = JSON.parse(new TextDecoder().decode(body));
    } catch {
      throw new MembershipError(400, SEND_JSON);
    }
    // "replaces" travels with the files: the version the sender read before building on it.
    const { value, replaces } = takeReplaces(bundle);
    return json(
      await deps.service.publish(claim.identity, claim.appId, value, {
        preview: claim.preview,
        large: true,
        replaces,
      }),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
