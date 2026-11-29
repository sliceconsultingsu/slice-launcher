import type { Member } from "./contracts";

/** Presentation only. Authorization always uses the server's current effective permissions. */
export function organizationRole(
  member: Pick<Member, "owner" | "status">,
  permissions: readonly string[],
) {
  if (member.status !== "active") return "No organization access";
  // "Owner" on screen means an owner of one app. The person with every permission across Slice
  // is a Slice admin, and someone given members or levels to manage is told which kind they are.
  if (member.owner) return "Slice admin";
  if (permissions.includes("members.manage") || permissions.includes("levels.manage"))
    return "Membership admin";
  if (permissions.includes("audit.read")) return "Activity reviewer";
  return "Member";
}
