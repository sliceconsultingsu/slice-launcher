import { env } from "cloudflare:workers";
import { errorResponse } from "../../../../../src/membership/api";
import { identify } from "../../../../../src/membership/current";
import { filesRequest } from "../../../../../src/member-apps/files-route";
import { memberAppsService } from "../../../../../src/member-apps/runtime";

// An app's files for the Build page's workspace, and saving a person's own changes to them as a
// new preview. See src/member-apps/files-route.ts.
export async function GET(request: Request, { params }: { params: Promise<{ appId: string }> }) {
  try {
    const identity = await identify(request);
    return await filesRequest(request, identity, (await params).appId, {
      service: memberAppsService(request, env as Parameters<typeof memberAppsService>[1]),
      // Per person, the same allowance as every other change they make in the launcher.
      allowWrite: async (subject) =>
        (await env.WRITE_LIMITER.limit({ key: `membership:${subject}` })).success,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
export const POST = GET;
