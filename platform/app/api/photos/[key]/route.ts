import { env } from "cloudflare:workers";
import { errorResponse } from "../../../../src/membership/api";
import { identify } from "../../../../src/membership/current";
import { kvPhotos } from "../../../../src/membership/photo";
import { photoFile } from "../../../../src/membership/photo-api";

// One person's picture, for anyone signed in who has its address. See src/membership/photo-api.ts.
export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  try {
    await identify(request);
    return await photoFile((await params).key, { photos: kvPhotos(env.APP_FILES) });
  } catch (error) {
    return errorResponse(error);
  }
}
