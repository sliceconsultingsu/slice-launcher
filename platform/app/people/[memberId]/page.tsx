import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AccountNav } from "../../../src/membership/account-nav";
import { ConnectionStatus } from "../../../src/ai-connections/connection-status";
import { BrandMark } from "../../../src/lib/brand-mark";
import { ProfileView } from "../../../src/people/profile-view";

// One page per person. The shell says nothing about anyone, not even whether the person exists:
// the name, the role and the apps come only from what the signed-in viewer is allowed to see,
// which the browser loads and the server checks on every request.
export const metadata: Metadata = { title: "Profile | Slice OS" };

export default async function PersonPage({ params }: { params: Promise<{ memberId: string }> }) {
  const { memberId } = await params;
  // A member's ID is short and has no spaces; anything else was never one.
  if (!/^[\w-]{1,80}$/.test(memberId)) notFound();
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <BrandMark />
        <ConnectionStatus />
        <AccountNav />
      </header>
      <main id="main" className="workspace-main">
        <ProfileView id={memberId} />
      </main>
    </div>
  );
}
