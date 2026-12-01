import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MEMBER_ID, ProfilePage } from "../../../src/people/profile-page";

// One page per person. The shell says nothing about anyone, not even whether the person exists:
// the name, the role and the apps come only from what the signed-in viewer is allowed to see,
// which the browser loads and the server checks on every request.
export const metadata: Metadata = { title: "Profile | Slice OS" };

export default async function PersonPage({ params }: { params: Promise<{ memberId: string }> }) {
  const { memberId } = await params;
  if (!MEMBER_ID.test(memberId)) notFound();
  return <ProfilePage id={memberId} />;
}
