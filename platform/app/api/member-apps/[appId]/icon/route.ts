import { env } from "cloudflare:workers";
import { errorResponse } from "../../../../../src/membership/api";
import { identify } from "../../../../../src/membership/current";
import { iconRequest } from "../../../../../src/member-apps/icon-route";
import { memberAppsService } from "../../../../../src/member-apps/runtime";

// An app's own icon, for its card in Slice OS. See src/member-apps/icon-route.ts.
export async function GET(request: Request, { params }: { params: Promise<{ appId: string }> }) {
  try {
    const identity = await identify(request);
    return await iconRequest(request, identity, (await params).appId, {
      service: memberAppsService(request, env as Parameters<typeof memberAppsService>[1]),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
export const HEAD = GET;
