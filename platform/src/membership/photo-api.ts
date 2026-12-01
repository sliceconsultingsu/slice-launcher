// People's pictures over HTTP: answering one, and a person choosing or taking off their own.
//
// A picture is answered to anyone signed in who has its address. The address ends in the
// picture's name, 32 characters chosen at random, and the server tells it only to the people it
// tells the person's name (src/membership/domain.ts), so the name is what keeps a picture among
// them. A picture was chosen by a member, so it is answered as data: a fixed type, never sniffed,
// sandboxed.
import { readUpTo } from "../member-apps/front-door";
import { errorResponse, json } from "./api";
import { MembershipError, type SignedInIdentity } from "./contracts";
import { choosePhoto } from "./domain";
import {
  discardPhoto,
  imageType,
  MAX_PHOTO_BYTES,
  newPhotoKey,
  PHOTO_KEY,
  photoPath,
  storedPhoto,
  type PhotoStore,
} from "./photo";
import type { Repository } from "./repository";

/** Changes of picture one person may make in a day. Each one adds an entry to access history. */
export const PHOTO_CHANGES_PER_DAY = 10;
const DAY_MS = 86400_000;

export type PhotoDeps = {
  /** Left out where there is nowhere to keep pictures. */
  photos?: PhotoStore;
  /** Counts one change against this person's short-term allowance; false once it is used up. */
  allowWrite?: (subject: string) => Promise<boolean>;
};

const store = (deps: PhotoDeps) =>
  deps.photos ??
  (() => {
    throw new MembershipError(503, "Pictures are switched off.");
  })();

/** GET /api/photos/<name>: one picture. The caller has already checked that someone is signed in. */
export async function photoFile(key: string, deps: PhotoDeps): Promise<Response> {
  try {
    const found = PHOTO_KEY.test(key) ? await store(deps).get(key) : null;
    if (!found) throw new MembershipError(404, "There is no picture here.");
    return new Response(found.body, {
      headers: {
        "Content-Type": found.type,
        // A changed picture has another name, so this one never changes.
        "Cache-Control": "private, max-age=31536000, immutable",
        Vary: "Cookie",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * POST /api/photos with a picture as the body: the signed-in person's new picture.
 * DELETE /api/photos: they have none, and sign-in will not put Google's back.
 */
export async function photoChange(
  request: Request,
  identity: SignedInIdentity,
  repository: Repository,
  deps: PhotoDeps,
): Promise<Response> {
  try {
    if (request.method !== "POST" && request.method !== "DELETE")
      return json({ error: "Method not allowed." }, 405);
    if (request.headers.get("origin") !== new URL(request.url).origin)
      throw new MembershipError(403, "This request must come from the Slice app.");
    const photos = store(deps);
    if (deps.allowWrite && !(await deps.allowWrite(identity.subject)))
      throw new MembershipError(429, "Too many changes at once. Wait a minute, then try again.");
    let picture: { bytes: Uint8Array; type: NonNullable<ReturnType<typeof imageType>> } | null =
      null;
    if (request.method === "POST") {
      const body = await readUpTo(request, MAX_PHOTO_BYTES);
      if (!body) throw new MembershipError(413, "That picture is too large.");
      const bytes = new Uint8Array(body);
      const type = imageType(bytes);
      if (!type) throw new MembershipError(415, "Choose a JPEG, PNG or WebP picture.");
      picture = { bytes, type };
    }
    const state = await repository.load();
    const member = state.members.find((m) => m.subject === identity.subject);
    if (!member || member.email !== identity.email)
      throw new MembershipError(403, "Complete sign-in before making changes.");
    const since = new Date(Date.now() - DAY_MS).toISOString();
    if ((await repository.actionsSince(member.id, "profile.photo", since)) >= PHOTO_CHANGES_PER_DAY)
      throw new MembershipError(
        429,
        "You have changed your picture many times today. Try again tomorrow.",
      );
    const before = storedPhoto(member.photo);
    const key = picture ? newPhotoKey() : null;
    const meta = { id: crypto.randomUUID(), now: new Date().toISOString() };
    // Checked before anything is stored: a suspended person's picture is not theirs to change.
    const change = choosePhoto(state, identity.subject, key, meta);
    if (picture && key) await photos.put(key, picture.bytes, picture.type);
    try {
      await repository.commit(state, change);
    } catch (error) {
      // A picture that did not reach the record is not left behind.
      await discardPhoto(photos, key);
      throw error;
    }
    await discardPhoto(photos, before);
    return json({ photo: key ? photoPath(key) : null });
  } catch (error) {
    return errorResponse(error);
  }
}
