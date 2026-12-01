import { env } from "cloudflare:workers";
import { z } from "zod";
import { errorResponse } from "../../../src/membership/api";
import { readCommand } from "../../../src/membership/auth";
import { MembershipError } from "../../../src/membership/contracts";
import { identify } from "../../../src/membership/current";
import { Repository } from "../../../src/membership/repository";
import { apps } from "../../../src/lib/apps";
import { authorizeApp } from "../../../src/platform/access";
import { recordSeen } from "../../../src/usage/usage";

const body = z.strictObject({ app: z.string().min(1).max(80) });

/**
 * A built-in app's page saying the person is still using it (src/usage/seen-ping.tsx). It counts
 * only for someone who may open that app now, and only as much time as has really passed.
 */
export async function POST(request: Request) {
  try {
    const identity = await identify(request);
    const said = body.safeParse(await readCommand(request));
    const app = said.success ? apps.find((item) => item.id === said.data.app) : undefined;
    if (!app) throw new MembershipError(400, "Unknown app.");
    const context = authorizeApp(await new Repository(env.MEMBERSHIP_DB).load(), identity, app);
    await recordSeen(env.MEMBERSHIP_DB, context.member.id, app.id);
    return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
