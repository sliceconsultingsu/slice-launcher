import { env } from "cloudflare:workers";
import { errorResponse } from "../../../../../src/membership/api";
import { identify } from "../../../../../src/membership/current";
import { skillsService } from "../../../../../src/member-apps/runtime";
import { saveRequest } from "../../../../../src/skills/routes";

// Saving a person's own change to a skill's text files as a new preview. See src/skills/routes.ts.
export async function POST(request: Request, { params }: { params: Promise<{ skillId: string }> }) {
  try {
    const identity = await identify(request);
    return await saveRequest(request, identity, (await params).skillId, {
      skills: skillsService(request, env as Parameters<typeof skillsService>[1]),
      // Per person, the same allowance as every other change they make in Slice OS.
      allowWrite: async (subject) =>
        (await env.WRITE_LIMITER.limit({ key: `membership:${subject}` })).success,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
export const GET = POST;
