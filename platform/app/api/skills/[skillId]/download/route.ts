import { env } from "cloudflare:workers";
import { errorResponse } from "../../../../../src/membership/api";
import { identify } from "../../../../../src/membership/current";
import { skillsService } from "../../../../../src/member-apps/runtime";
import { downloadRequest } from "../../../../../src/skills/routes";

// A skill's live version as one zip file. See src/skills/routes.ts.
export async function GET(request: Request, { params }: { params: Promise<{ skillId: string }> }) {
  try {
    const identity = await identify(request);
    return await downloadRequest(identity, (await params).skillId, {
      skills: skillsService(request, env as Parameters<typeof skillsService>[1]),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
