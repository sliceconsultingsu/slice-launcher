import { env } from "cloudflare:workers";
import { errorResponse } from "../../../src/membership/api";
import { identify } from "../../../src/membership/current";
import { kvPhotos } from "../../../src/membership/photo";
import { photoChange } from "../../../src/membership/photo-api";
import { Repository } from "../../../src/membership/repository";

// A person's own picture: POST a new one, DELETE to have none. See src/membership/photo-api.ts.
export async function POST(request: Request) {
  try {
    const identity = await identify(request);
    return await photoChange(request, identity, new Repository(env.MEMBERSHIP_DB), {
      photos: kvPhotos(env.APP_FILES),
      // Per person, and the same allowance as other changes to membership.
      allowWrite: async (subject) =>
        (await env.WRITE_LIMITER.limit({ key: `membership:${subject}` })).success,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
export const DELETE = POST;
