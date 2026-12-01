// /api/member-apps/<id>/icon?v=<version>: an app's own icon, as Slice OS shows it on the app's
// card (docs/member-apps.md). It is the only file of a member's app the launcher serves from its
// own address, so the answer says, in its headers, that nothing in it may run or reach anything:
// opened directly it is a picture and nothing more. On a page it is only ever an <img>.
import { errorResponse } from "../membership/api";
import { MembershipError } from "../membership/contracts";
import type { Identity } from "../membership/contracts";
import type { MemberApps } from "./service";

/** What the browser is told about an icon, whatever is in the file. */
export const ICON_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

export async function iconRequest(
  request: Request,
  identity: Identity,
  appId: string,
  deps: { service?: MemberApps },
): Promise<Response> {
  try {
    if (!deps.service) throw new MembershipError(404, "There is no such icon.");
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    const version = Number(new URL(request.url).searchParams.get("v"));
    if (!Number.isInteger(version) || version < 1)
      throw new MembershipError(404, "There is no such icon.");
    const icon = await deps.service.icon(identity, appId, version);
    return new Response(request.method === "HEAD" ? null : icon.body, {
      status: 200,
      headers: {
        "Content-Type": icon.type,
        "Content-Length": String(icon.body.byteLength),
        "Content-Security-Policy": ICON_POLICY,
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
        // A version's files never change, and the version is in the address.
        "Cache-Control": "private, max-age=86400, immutable",
        Vary: "Cookie",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
