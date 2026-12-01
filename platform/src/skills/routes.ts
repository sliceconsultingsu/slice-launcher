// The skill page's API (docs/skills.md): what the skill holds, one of its files, saving a
// person's own change, and a copy to take away. Everything is worked out by the same service a
// member's AI uses, from current membership, on every request. A skill someone is not on is
// answered exactly like one that does not exist.
//
// A skill's files were written by a member and are answered from Slice OS's own address, so they
// are answered as data: a fixed type, never sniffed, sandboxed, and as a download unless they are
// a picture. Text is answered as plain characters whatever its type, so Markdown that holds HTML
// is shown as what it is. The page renders Markdown itself, with raw HTML left out.
import { readUpTo } from "../member-apps/front-door";
import { megabytes } from "../member-apps/publish";
import { errorResponse, json } from "../membership/api";
import { MembershipError } from "../membership/contracts";
import type { Identity } from "../membership/contracts";
import { readSkillForm } from "./form";
import { MAX_VERSION_BYTES } from "./rules";
import type { Skills } from "./service";
import { zip } from "./zip";

/** The largest save the page sends: the text of the files a person changed. */
export const MAX_SKILL_EDIT_BYTES = 3 * 1024 * 1024;
/** The same for files added from a person's computer: a whole version, with room for the form. */
export const MAX_SKILL_FORM_BYTES = MAX_VERSION_BYTES + 1024 * 1024;

export type SkillRouteDeps = {
  /** Left out while member apps are switched off. */
  skills?: Skills;
  /** Counts one change against this person's short-term allowance; false once it is used up. */
  allowWrite?: (subject: string) => Promise<boolean>;
};

const service = (deps: SkillRouteDeps) =>
  deps.skills ??
  (() => {
    throw new MembershipError(404, "There is no skill with that ID.");
  })();

/** Headers for something a member wrote: never cached for others, never sniffed, never run. */
const AS_DATA = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "sandbox; default-src 'none'",
  "Cross-Origin-Resource-Policy": "same-origin",
};

/** GET /api/skills/<id>: the skill as its page shows it. */
export async function infoRequest(
  identity: Identity,
  id: string,
  deps: SkillRouteDeps,
): Promise<Response> {
  try {
    return json(await service(deps).open(identity, id));
  } catch (error) {
    return errorResponse(error);
  }
}

/** GET /api/skills/<id>/file?path=…: one file's bytes. */
export async function fileRequest(
  request: Request,
  identity: Identity,
  id: string,
  deps: SkillRouteDeps,
): Promise<Response> {
  try {
    const skills = service(deps);
    const path = new URL(request.url).searchParams.get("path");
    if (!path) throw new MembershipError(400, "Say which file, with ?path=.");
    const file = await skills.file(identity, id, path);
    const picture = file.kind === "picture";
    // A path holds only letters, digits, dots, hyphens and underscores, so its last part is a
    // safe file name as it is.
    const name = path.slice(path.lastIndexOf("/") + 1);
    return new Response(file.body, {
      headers: {
        ...AS_DATA,
        // A picture and a document keep their own type; text is sent as plain characters.
        "Content-Type": file.kind === "text" ? "text/plain; charset=utf-8" : file.type,
        "Content-Disposition": `${picture ? "inline" : "attachment"}; filename="${name}"`,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** POST /api/skills/<id>/files: a person's own change to text files, saved as a new preview. */
export async function saveRequest(
  request: Request,
  identity: Identity,
  id: string,
  deps: SkillRouteDeps,
): Promise<Response> {
  try {
    const skills = service(deps);
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    // A change is accepted only from Slice OS's own pages.
    if (request.headers.get("origin") !== new URL(request.url).origin)
      throw new MembershipError(403, "This request must come from the Slice app.");
    // A change to text comes as JSON; files added from the person's computer come as a form.
    const contentType = request.headers.get("content-type") ?? "";
    const asForm = contentType.toLowerCase().startsWith("multipart/form-data");
    if (!asForm && !contentType.toLowerCase().startsWith("application/json"))
      throw new MembershipError(415, "Expected JSON, or a form with files.");
    const most = asForm ? MAX_SKILL_FORM_BYTES : MAX_SKILL_EDIT_BYTES;
    const body = await readUpTo(request, most);
    if (body === null)
      throw new MembershipError(
        413,
        asForm
          ? `That is more than ${megabytes(most)} at once. Add fewer files at a time.`
          : "That is too much to save at once.",
      );
    if (deps.allowWrite && !(await deps.allowWrite(identity.subject)))
      throw new MembershipError(429, "Too many changes at once. Wait a minute, then try again.");
    if (asForm) {
      const { changes, base } = await readSkillForm(body, contentType);
      if (base === undefined) throw new MembershipError(400, "Say which version you started from.");
      return json(await skills.change(identity, id, { base, ...changes }));
    }
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder().decode(body));
    } catch {
      throw new MembershipError(400, "Invalid JSON.");
    }
    return json(await skills.edit(identity, id, value));
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * GET /api/skill-download/<token>: the file a one-time download address stands for. The address
 * is the credential, so there is no session; who it was made for is checked again when it is used.
 */
export async function ticketRequest(token: string, deps: SkillRouteDeps): Promise<Response> {
  try {
    const file = await service(deps).download(token);
    return new Response(file.body, {
      headers: {
        ...AS_DATA,
        "Content-Type": file.kind === "text" ? "text/plain; charset=utf-8" : file.type,
        "Content-Disposition": `attachment; filename="${file.name}"`,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** GET /api/skills/<id>/download: the live version as one zip file. */
export async function downloadRequest(
  identity: Identity,
  id: string,
  deps: SkillRouteDeps,
): Promise<Response> {
  try {
    const { name, files } = await service(deps).archive(identity, id);
    return new Response(zip(files).buffer as ArrayBuffer, {
      headers: {
        ...AS_DATA,
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${name}.zip"`,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
