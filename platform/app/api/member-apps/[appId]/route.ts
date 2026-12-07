import { env } from "cloudflare:workers";
import { errorResponse, json } from "../../../../src/membership/api";
import { MembershipError } from "../../../../src/membership/contracts";
import { identify } from "../../../../src/membership/current";
import { Repository } from "../../../../src/membership/repository";
import { appInfo } from "../../../../src/member-apps/info";
import { memberAppsEnabled, openPagesEnabled } from "../../../../src/member-apps/runtime";
import { appUsage } from "../../../../src/usage/usage";

// The guide for a member app's page in the launcher and, for its owners and editors, its
// versions, who it is shared with and how it is used. See src/member-apps/info.ts.
export async function GET(request: Request, { params }: { params: Promise<{ appId: string }> }) {
  try {
    const identity = await identify(request);
    if (!memberAppsEnabled()) throw new MembershipError(404, "App not found.");
    return json(
      await appInfo(identity, new Repository(env.MEMBERSHIP_DB), (await params).appId, {
        // For the app's owners and editors only; appInfo decides who is told.
        usage: (appId) => appUsage(env.MEMBERSHIP_DB, appId),
        // The one switch for all of Slice OS; a Slice admin opens each app besides.
        openPages: openPagesEnabled(),
      }),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
