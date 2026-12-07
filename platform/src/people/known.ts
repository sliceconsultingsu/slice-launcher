// Who a viewer is told about. The server uses it to decide whose page a viewer may ask for, and
// the page uses it to find what it already knows, so the two can never disagree.
import type { View } from "../membership/contracts";
import { ownersOf } from "./owners";

/**
 * Whether this view names the person: it is the viewer, the viewer was sent them in the member
 * list, they own an app or skill the viewer was told about, or they are named beside a position or
 * on a project team the viewer was told about.
 */
export function toldAbout(view: View, id: string): boolean {
  return (
    view.me.id === id ||
    view.members.some((member) => member.id === id) ||
    view.apps.some((app) => ownersOf(app).some((owner) => owner.id === id)) ||
    view.firm.positions.some((held) => held.memberId === id) ||
    view.firm.projects.some((project) => project.team.some((item) => item.memberId === id))
  );
}
