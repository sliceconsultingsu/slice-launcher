import { env } from "cloudflare:workers";
import { errorResponse } from "../../../../src/membership/api";
import { MembershipError } from "../../../../src/membership/contracts";
import { identify } from "../../../../src/membership/current";
import { readsHistory } from "../../../../src/membership/domain";
import { photoPath, storedPhoto } from "../../../../src/membership/photo";
import { Repository } from "../../../../src/membership/repository";
import { authorizeMember } from "../../../../src/platform/access";
import { answerHistory, askedAt, currentMembers } from "../../../../src/history/history";

/**
 * Slice's history for Slice OS's own pages (docs/history.md): /api/history for what is covered,
 * and /api/history/people, /people/<id>, /terms/<semester>, /clients, /alumni, /notes and
 * /tables under it. It is for members who can see the member directory; standing, studies and
 * contact details are told to Slice's admins only.
 */
export async function GET(request: Request) {
  try {
    const identity = await identify(request);
    const state = await new Repository(env.MEMBERSHIP_DB).load();
    const member = authorizeMember(state, identity);
    if (!readsHistory(state, member))
      throw new MembershipError(403, "Slice's history is for members who can see the directory.");
    const url = new URL(request.url);
    const told = await answerHistory(
      env.MEMBERSHIP_DB,
      () => askedAt(url.pathname.slice("/api/history".length), url.searchParams),
      {
        // A member is shown other members' pictures on Slice OS already.
        members: currentMembers(state.members, (person) => {
          const key = storedPhoto(person.photo);
          return key ? photoPath(key) : null;
        }),
        details: member.owner ? "all" : "none",
      },
    );
    return Response.json(told.body, {
      status: told.status,
      headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
